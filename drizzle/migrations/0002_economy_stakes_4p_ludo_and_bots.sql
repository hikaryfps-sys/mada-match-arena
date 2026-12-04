-- 1. Enrich games table with stake and player-count metadata
ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS min_stake integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_players integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS win_reward_label text NOT NULL DEFAULT '';

UPDATE public.games
SET min_stake = 500,
    max_players = 4,
    win_reward_label = '1 500 Ar (1er arrivé)',
    description = 'Course 4 joueurs · Mise min. 500 Ar · 1 500 Ar au 1er arrivé.'
WHERE slug = 'ludo';

UPDATE public.games
SET min_stake = 500,
    max_players = 2,
    win_reward_label = '1 000 Ar',
    description = 'Duel 1v1 · Mise min. 500 Ar · 1 000 Ar au vainqueur.'
WHERE slug = 'chess';

UPDATE public.games
SET min_stake = 200,
    max_players = 2,
    win_reward_label = '+2 Ar / pièce',
    description = 'Collecte d''épice · Mise min. 200 Ar · +2 Ar par pièce récupérée.'
WHERE slug = 'dune-rush';

-- 2. Enrich rooms table for multi-player (up to 4) and stake escrow
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS stake integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_players integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS player_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  ADD COLUMN IF NOT EXISTS player_seen_at jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS payout_settled boolean NOT NULL DEFAULT false;

UPDATE public.rooms
SET player_ids = CASE
      WHEN joueur2 IS NOT NULL THEN ARRAY[joueur1, joueur2]
      ELSE ARRAY[joueur1]
    END
WHERE cardinality(player_ids) = 0;

-- Update RLS policies on rooms and moves so players 3 and 4 can read their own matches
DROP POLICY IF EXISTS "Authenticated view waiting rooms or own rooms" ON public.rooms;
CREATE POLICY "Authenticated view waiting rooms or own rooms"
ON public.rooms
FOR SELECT
TO authenticated
USING (
  statut = 'attente'
  OR joueur1 = auth.uid()
  OR joueur2 = auth.uid()
  OR auth.uid() = ANY(player_ids)
  OR public.has_role(auth.uid(), 'admin'::public.app_role)
);

DROP POLICY IF EXISTS "Room participants read moves" ON public.moves;
CREATE POLICY "Room participants read moves"
ON public.moves
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.rooms r
    WHERE r.id = moves.room_id
      AND (r.joueur1 = auth.uid() OR r.joueur2 = auth.uid() OR auth.uid() = ANY(r.player_ids))
  )
  OR public.has_role(auth.uid(), 'admin'::public.app_role)
);

-- 3. Create public.leaderboard_bots table (with explicit GRANTs + RLS)
CREATE TABLE IF NOT EXISTS public.leaderboard_bots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id uuid NOT NULL,
  username text NOT NULL,
  avatar_url text,
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  points integer NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  matches_count integer NOT NULL DEFAULT 1,
  activity_tier text NOT NULL DEFAULT 'all' CHECK (activity_tier IN ('day', 'week', 'all')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.leaderboard_bots TO anon, authenticated;
GRANT ALL ON public.leaderboard_bots TO service_role;

ALTER TABLE public.leaderboard_bots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view active leaderboard bots" ON public.leaderboard_bots;
CREATE POLICY "Anyone can view active leaderboard bots"
ON public.leaderboard_bots
FOR SELECT
TO anon, authenticated
USING (is_active = true);

CREATE INDEX IF NOT EXISTS idx_leaderboard_bots_game_tier ON public.leaderboard_bots (game_id, activity_tier) WHERE is_active = true;

-- 4. Seed the 30 Malagasy bots across all games & periods
DO $$
DECLARE
  g_ludo uuid;
  g_chess uuid;
  g_dune uuid;
  g_maths uuid;
  g_chou uuid;
  bot_names text[] := ARRAY[
    'Tojo Rakoto', 'Hery Randria', 'Mamy Nirina', 'Fetra Ravelo', 'Lova Raharison',
    'Tiana Rajaona', 'Naina Andriamanana', 'Sitraka Rasolofo', 'Tahina Andrianarivo', 'Rivo Randrianarison',
    'Zo Ratsimba', 'Tsiry Rakotomavo', 'Hasina Ranaivo', 'Aina Rakotonirina', 'Koloina Andriamihaja',
    'Miora Rakoto', 'Fanja Rabe', 'Vololona Razafindrabe', 'Onja Rakotomalala', 'Hanta Rajaonarivelo',
    'Nirina Randrianasolo', 'Soa Rabemananjara', 'Lalaina Andriamanantsoa', 'Nomena Rakotondrazaka', 'Mirana Ratsimbazafy',
    'Harisoa Rakotonirina', 'Malala Andrianarison', 'Fara Randriamihaja', 'Domoina Rakotomanga', 'Tantely Rasoamanana'
  ];
  games_arr uuid[];
  i integer;
  b_uuid uuid;
  g_primary uuid;
  g_secondary uuid;
  tier_primary text;
  pts_primary integer;
  wins_primary integer;
  matches_primary integer;
BEGIN
  SELECT id INTO g_ludo FROM public.games WHERE slug = 'ludo' LIMIT 1;
  SELECT id INTO g_chess FROM public.games WHERE slug = 'chess' LIMIT 1;
  SELECT id INTO g_dune FROM public.games WHERE slug = 'dune-rush' LIMIT 1;
  SELECT id INTO g_maths FROM public.games WHERE slug = 'maths' LIMIT 1;
  SELECT id INTO g_chou FROM public.games WHERE slug = 'chou-reny' LIMIT 1;

  games_arr := ARRAY[g_ludo, g_chess, g_dune, g_maths, g_chou];

  IF NOT EXISTS (SELECT 1 FROM public.leaderboard_bots LIMIT 1) AND g_ludo IS NOT NULL THEN
    FOR i IN 1..array_length(bot_names, 1) LOOP
      b_uuid := gen_random_uuid();
      g_primary := games_arr[((i - 1) % 5) + 1];
      g_secondary := games_arr[((i + 1) % 5) + 1];

      tier_primary := CASE
        WHEN i % 3 = 1 THEN 'day'
        WHEN i % 3 = 2 THEN 'week'
        ELSE 'all'
      END;

      pts_primary := 2400 - (i * 55) + ((i * 37) % 190);
      wins_primary := GREATEST(3, 24 - (i / 2));
      matches_primary := wins_primary + 5 + (i % 9);

      IF g_primary IS NOT NULL THEN
        INSERT INTO public.leaderboard_bots (bot_id, username, game_id, points, wins, matches_count, activity_tier)
        VALUES (b_uuid, bot_names[i], g_primary, pts_primary, wins_primary, matches_primary, tier_primary);
      END IF;

      -- Secondary game entry so every game has 12+ active bots across day/week/all
      IF g_secondary IS NOT NULL THEN
        INSERT INTO public.leaderboard_bots (bot_id, username, game_id, points, wins, matches_count, activity_tier)
        VALUES (
          b_uuid,
          bot_names[i],
          g_secondary,
          GREATEST(220, (pts_primary / 2) + ((i * 23) % 140)),
          GREATEST(1, wins_primary / 2),
          GREATEST(3, matches_primary / 2),
          CASE WHEN i % 2 = 0 THEN 'day' ELSE 'week' END
        );
      END IF;
    END LOOP;
  END IF;
END $$;

-- 5. Update get_leaderboard to combine real players and active Malagasy bots
CREATE OR REPLACE FUNCTION public.get_leaderboard(p_game_id uuid DEFAULT NULL, p_period text DEFAULT 'all')
RETURNS TABLE (
  rank bigint,
  user_id uuid,
  username text,
  avatar_url text,
  total_points bigint,
  total_wins bigint,
  total_matches bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH combined AS (
    SELECT
      l.user_id,
      p.username,
      p.avatar_url,
      l.points::bigint AS pts,
      l.wins::bigint AS w,
      l.matches_count::bigint AS m
    FROM public.leaderboard l
    JOIN public.profiles p ON p.id = l.user_id
    WHERE (p_game_id IS NULL OR l.game_id = p_game_id)
      AND (
        p_period = 'all'
        OR (p_period = 'day' AND l.recorded_at >= date_trunc('day', now()))
        OR (p_period = 'week' AND l.recorded_at >= now() - interval '7 days')
      )
    UNION ALL
    SELECT
      b.bot_id AS user_id,
      b.username,
      b.avatar_url,
      b.points::bigint AS pts,
      b.wins::bigint AS w,
      b.matches_count::bigint AS m
    FROM public.leaderboard_bots b
    WHERE b.is_active = true
      AND (p_game_id IS NULL OR b.game_id = p_game_id)
      AND (
        p_period = 'all'
        OR (p_period = 'day' AND b.activity_tier = 'day')
        OR (p_period = 'week' AND b.activity_tier IN ('day', 'week'))
      )
  ),
  aggregated AS (
    SELECT
      user_id,
      username,
      avatar_url,
      SUM(pts)::bigint AS total_points,
      SUM(w)::bigint AS total_wins,
      SUM(m)::bigint AS total_matches
    FROM combined
    GROUP BY user_id, username, avatar_url
  )
  SELECT
    ROW_NUMBER() OVER (ORDER BY total_points DESC, total_wins DESC, username ASC) AS rank,
    user_id,
    username,
    avatar_url,
    total_points,
    total_wins,
    total_matches
  FROM aggregated
  ORDER BY rank ASC
  LIMIT 50;
$$;

GRANT EXECUTE ON FUNCTION public.get_leaderboard(uuid, text) TO anon, authenticated, service_role;