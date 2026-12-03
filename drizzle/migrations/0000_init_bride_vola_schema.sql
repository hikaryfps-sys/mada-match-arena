-- 1. Roles enum and table
CREATE TYPE public.app_role AS ENUM ('admin', 'user');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE POLICY "Users can read own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 2. Profiles table
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL DEFAULT 'Joueur',
  phone text,
  avatar_url text,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
  games_played integer NOT NULL DEFAULT 0 CHECK (games_played >= 0),
  wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
  sound_enabled boolean NOT NULL DEFAULT true,
  haptics_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own profile or admin reads all"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'authenticated' AND NOT public.has_role(auth.uid(), 'admin') THEN
    NEW.balance := OLD.balance;
    NEW.games_played := OLD.games_played;
    NEW.wins := OLD.wins;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_sensitive_columns();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username text;
  v_phone text;
BEGIN
  v_username := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'username'), ''),
    NULLIF(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1), ''),
    'Joueur_' || SUBSTR(NEW.id::text, 1, 6)
  );
  v_phone := COALESCE(
    NULLIF(TRIM(NEW.phone), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '')
  );

  INSERT INTO public.profiles (id, username, phone)
  VALUES (NEW.id, v_username, v_phone)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Games table
CREATE TABLE public.games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  nom text NOT NULL,
  icone text NOT NULL DEFAULT '🎮',
  url_html text NOT NULL,
  description text NOT NULL DEFAULT '',
  mode text NOT NULL DEFAULT 'solo' CHECK (mode IN ('solo', 'multiplayer')),
  accent_color text NOT NULL DEFAULT '#007AFF',
  actif boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.games TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.games TO authenticated;
GRANT ALL ON public.games TO service_role;

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view active games"
  ON public.games FOR SELECT TO anon, authenticated
  USING (actif = true);

CREATE POLICY "Admins can view all games"
  ON public.games FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins manage games"
  ON public.games FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.games (slug, nom, icone, url_html, description, mode, accent_color, actif, sort_order) VALUES
  ('ludo', 'Ludo', '🎲', '/games/ludo.html', 'Duel 1v1 classique : dé tiré côté serveur, captures, cases sûres et 4 pions à l''arrivée.', 'multiplayer', '#FF3B30', true, 1),
  ('chess', 'Échecs', '♟️', '/games/chess.html', 'Partie 1v1 chronométrée validée côté serveur par chess.js.', 'multiplayer', '#1D1D1F', true, 2),
  ('dune-rush', 'Dune Rush', '🏜️', '/games/dune-rush.html', 'Course tactique 1v1 aux cristaux d''épice sur grille 7×7.', 'multiplayer', '#FF9500', true, 3),
  ('maths', 'Maths Sprint', '🧮', '/games/maths.html', 'Défi de calcul rapide chronométré avec score vérifié par le serveur.', 'solo', '#007AFF', true, 4),
  ('chou-reny', 'Machine Chou Reny', '🎰', '/games/chou-reny.html', 'Jeu solo de chance malagasy avec tirage cryptographique côté serveur.', 'solo', '#34C759', true, 5);

-- 4. Rooms (1v1 Multiplayer)
CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  invite_code text UNIQUE NOT NULL,
  is_public boolean NOT NULL DEFAULT true,
  statut text NOT NULL DEFAULT 'attente' CHECK (statut IN ('attente', 'en_cours', 'terminee')),
  joueur1 uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joueur2 uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  tour_actuel uuid,
  etat_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  winner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  end_reason text CHECK (end_reason IS NULL OR end_reason IN ('victoire', 'abandon', 'deconnexion', 'temps_ecoule', 'egalite')),
  turn_seconds integer NOT NULL DEFAULT 30 CHECK (turn_seconds BETWEEN 10 AND 120),
  turn_deadline timestamptz,
  player1_seen_at timestamptz NOT NULL DEFAULT now(),
  player2_seen_at timestamptz,
  draw_offered_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rooms_distinct_players CHECK (joueur2 IS NULL OR joueur1 <> joueur2)
);

CREATE INDEX idx_rooms_statut_game ON public.rooms (statut, game_id);
CREATE INDEX idx_rooms_players ON public.rooms (joueur1, joueur2);

GRANT SELECT ON public.rooms TO authenticated;
GRANT ALL ON public.rooms TO service_role;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated view waiting rooms or own rooms"
  ON public.rooms FOR SELECT TO authenticated
  USING (
    statut = 'attente'
    OR joueur1 = auth.uid()
    OR joueur2 = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
  );

-- 5. Moves table
CREATE TABLE public.moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  joueur uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  coup_json jsonb NOT NULL,
  numero integer NOT NULL CHECK (numero > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, numero)
);

CREATE INDEX idx_moves_room ON public.moves (room_id, numero);

GRANT SELECT ON public.moves TO authenticated;
GRANT ALL ON public.moves TO service_role;

ALTER TABLE public.moves ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Room participants read moves"
  ON public.moves FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = room_id
        AND (r.joueur1 = auth.uid() OR r.joueur2 = auth.uid())
    )
    OR public.has_role(auth.uid(), 'admin')
  );

-- 6. Matches table
CREATE TABLE public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  room_id uuid REFERENCES public.rooms(id) ON DELETE SET NULL,
  player1_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player2_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  winner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  score_p1 integer NOT NULL DEFAULT 0,
  score_p2 integer NOT NULL DEFAULT 0,
  result text NOT NULL CHECK (result IN ('win', 'loss', 'draw', 'solo')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_matches_players ON public.matches (player1_id, player2_id, created_at DESC);

GRANT SELECT ON public.matches TO authenticated;
GRANT ALL ON public.matches TO service_role;

ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Players read own matches"
  ON public.matches FOR SELECT TO authenticated
  USING (
    player1_id = auth.uid()
    OR player2_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
  );

-- 7. Leaderboard table
CREATE TABLE public.leaderboard (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  points integer NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  matches_count integer NOT NULL DEFAULT 1,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_leaderboard_game_time ON public.leaderboard (game_id, recorded_at DESC);
CREATE INDEX idx_leaderboard_user ON public.leaderboard (user_id, recorded_at DESC);

GRANT SELECT ON public.leaderboard TO anon, authenticated;
GRANT ALL ON public.leaderboard TO service_role;

ALTER TABLE public.leaderboard ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view leaderboard entries"
  ON public.leaderboard FOR SELECT TO anon, authenticated
  USING (true);

-- 8. Transactions table (strictly private per user, admin sees all)
CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('depot', 'retrait', 'mise', 'gain')),
  provider text CHECK (provider IS NULL OR provider IN ('mvola', 'orange_money', 'airtel_money', 'jeu')),
  amount integer NOT NULL CHECK (amount > 0),
  phone text,
  reference text,
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'valide', 'refuse')),
  admin_note text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_transactions_user_created ON public.transactions (user_id, created_at DESC);
CREATE INDEX idx_transactions_statut ON public.transactions (statut, created_at DESC);

GRANT SELECT ON public.transactions TO authenticated;
GRANT ALL ON public.transactions TO service_role;

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users see only own transactions"
  ON public.transactions FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 9. Solo sessions table (server-verified scores)
CREATE TABLE public.solo_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  state_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  score integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

GRANT SELECT ON public.solo_sessions TO authenticated;
GRANT ALL ON public.solo_sessions TO service_role;

ALTER TABLE public.solo_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users see own solo sessions"
  ON public.solo_sessions FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 10. Safe Leaderboard RPC (exposes only username & avatar_url, never phone/balance)
CREATE OR REPLACE FUNCTION public.get_leaderboard(
  p_game_id uuid DEFAULT NULL,
  p_period text DEFAULT 'all'
)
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
  WITH filtered AS (
    SELECT
      l.user_id,
      SUM(l.points)::bigint AS total_points,
      SUM(l.wins)::bigint AS total_wins,
      SUM(l.matches_count)::bigint AS total_matches
    FROM public.leaderboard l
    WHERE (p_game_id IS NULL OR l.game_id = p_game_id)
      AND (
        p_period = 'all'
        OR (p_period = 'day' AND l.recorded_at >= date_trunc('day', now()))
        OR (p_period = 'week' AND l.recorded_at >= date_trunc('week', now()))
      )
    GROUP BY l.user_id
  )
  SELECT
    ROW_NUMBER() OVER (ORDER BY f.total_points DESC, f.total_wins DESC, p.username ASC) AS rank,
    f.user_id,
    p.username,
    p.avatar_url,
    f.total_points,
    f.total_wins,
    f.total_matches
  FROM filtered f
  JOIN public.profiles p ON p.id = f.user_id
  ORDER BY rank ASC
  LIMIT 100;
$$;

GRANT EXECUTE ON FUNCTION public.get_leaderboard(uuid, text) TO anon, authenticated, service_role;

-- 11. Enable Realtime for multiplayer & live wallet updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE public.moves;
ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions;
