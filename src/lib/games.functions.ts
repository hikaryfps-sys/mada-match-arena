import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { canPlayGame } from "@/lib/game-availability";

function createPublicSupabase() {
  const url = process.env["SUPABASE_URL"]!;
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) {
          h.delete("Authorization");
        }
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export const listGamesFn = createServerFn({ method: "GET" }).handler(async () => {
  const supabasePublic = createPublicSupabase();
  const { data, error } = await supabasePublic
    .from("games")
    .select("id, slug, nom, icone, url_html, description, mode, accent_color, actif, sort_order, min_stake, max_players, win_reward_label, temporarily_unavailable")
    .eq("actif", true)
    .order("sort_order", { ascending: true });
  if (error) throw new Error("Impossible de charger les jeux.");
  return data ?? [];
});

export const getLeaderboardFn = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) =>
    z
      .object({
        gameId: z.string().uuid().nullable().optional(),
        period: z.enum(["day", "week", "all"]).default("all"),
      })
      .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const supabasePublic = createPublicSupabase();
    const rpcArgs = data.gameId
      ? { p_game_id: data.gameId, p_period: data.period }
      : { p_period: data.period };
    const { data: rows, error } = await supabasePublic.rpc("get_leaderboard", rpcArgs);
    if (error) throw new Error("Impossible de charger le classement.");
    const { data: bots, error: botsError } = await supabasePublic.from("leaderboard_bots").select("bot_id").eq("is_active", true);
    if (botsError) throw new Error("Impossible de charger les bots.");
    const botIds = new Set((bots ?? []).map((b) => b.bot_id));
    return (rows ?? []).map((row) => ({ ...row, is_bot: botIds.has(row.user_id) }));
  });

export const startSoloSessionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ gameId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { generateMathsQuestions } = await import("@/lib/engines/solo.server");

    const { data: game } = await supabaseAdmin
      .from("games")
      .select("id, slug, nom, actif, temporarily_unavailable")
      .eq("id", data.gameId)
      .eq("actif", true)
      .single();
    if (!game) throw new Error("Jeu introuvable ou inactif.");
    if (!canPlayGame(game)) throw new Error("Jeu temporairement indisponible.");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("balance")
      .eq("id", context.userId)
      .single();

    let stateJson: NonNullable<Json> = { slug: game.slug };
    let questionsPayload: Array<{ id: number; prompt: string }> = [];
    const balance = profile?.balance ?? 0;

    if (game.slug === "maths") {
      const questions = generateMathsQuestions(10);
      stateJson = { slug: "maths", questions } as unknown as NonNullable<Json>;
      questionsPayload = questions.map((q) => ({ id: q.id, prompt: q.prompt }));
    }

    const { data: session, error } = await supabaseAdmin
      .from("solo_sessions")
      .insert({
        user_id: context.userId,
        game_id: game.id,
        state_json: stateJson,
        status: "active",
      })
      .select("id")
      .single();

    if (error || !session) throw new Error("Impossible de démarrer la session.");
    return { sessionId: session.id, slug: game.slug, balance, questions: questionsPayload };
  });

export const submitSoloActionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        sessionId: z.string().uuid(),
        action: z.enum(["submit_maths", "spin_chou_reny", "report_score"]),
        answers: z.record(z.string(), z.number()).optional(),
        bet: z.number().int().min(0).max(2000).optional(),
        score: z.number().int().min(0).max(10000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ALLOWED_CHOU_RENY_BETS, gradeMathsSession, spinChouReny } = await import(
      "@/lib/engines/solo.server"
    );

    const { data: session } = await supabaseAdmin
      .from("solo_sessions")
      .select("id, user_id, game_id, state_json, status, created_at")
      .eq("id", data.sessionId)
      .eq("user_id", context.userId)
      .single();

    if (!session) throw new Error("Session de jeu introuvable.");
    const { data: sessionGame } = await context.supabase.from("games").select("actif, temporarily_unavailable").eq("id", session.game_id).single();
    if (!sessionGame || !canPlayGame(sessionGame)) throw new Error("Jeu temporairement indisponible.");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, balance, games_played, wins")
      .eq("id", context.userId)
      .single();
    if (!profile) throw new Error("Profil introuvable.");

    if (data.action === "submit_maths") {
      if (session.status !== "active") throw new Error("Cette session Maths est déjà terminée.");
      const state = session.state_json as unknown as {
        questions?: Array<{ id: number; prompt: string; answer: number }>;
      };
      if (!state.questions) throw new Error("Questions invalides.");
      const elapsedMs = Date.now() - new Date(session.created_at).getTime();
      const graded = gradeMathsSession(state.questions, data.answers ?? {}, elapsedMs);
      const isWin = graded.correctCount >= 6;

      await supabaseAdmin
        .from("solo_sessions")
        .update({ status: "completed", score: graded.score, completed_at: new Date().toISOString() })
        .eq("id", session.id);

      await supabaseAdmin.from("matches").insert({
        game_id: session.game_id,
        player1_id: context.userId,
        winner_id: isWin ? context.userId : null,
        score_p1: graded.score,
        score_p2: 0,
        result: "solo",
        metadata: { correct: graded.correctCount, total: graded.total, timeBonus: graded.timeBonus },
      });

      await supabaseAdmin.from("leaderboard").insert({
        user_id: context.userId,
        game_id: session.game_id,
        points: graded.score,
        wins: isWin ? 1 : 0,
        matches_count: 1,
      });

      await supabaseAdmin
        .from("profiles")
        .update({
          games_played: profile.games_played + 1,
          wins: profile.wins + (isWin ? 1 : 0),
        })
        .eq("id", profile.id);

      return { kind: "maths" as const, ...graded, isWin };
    }

    if (data.action === "spin_chou_reny") {
      const bet = data.bet ?? 0;
      if (!(ALLOWED_CHOU_RENY_BETS as readonly number[]).includes(bet)) {
        throw new Error("Mise non autorisée.");
      }
      if (bet > 0 && profile.balance < bet) {
        throw new Error("Solde insuffisant pour cette mise. Effectuez un dépôt dans votre Portefeuille.");
      }

      const outcome = spinChouReny(bet);
      const nextBalance = profile.balance - bet + outcome.payout;

      if (bet > 0) {
        await supabaseAdmin.from("transactions").insert({
          user_id: context.userId,
          type: "mise",
          provider: "jeu",
          amount: bet,
          reference: `CR-${Date.now()}`,
          statut: "valide",
        });
        if (outcome.payout > 0) {
          await supabaseAdmin.from("transactions").insert({
            user_id: context.userId,
            type: "gain",
            provider: "jeu",
            amount: outcome.payout,
            reference: `CRG-${Date.now()}`,
            statut: "valide",
          });
        }
      }

      await supabaseAdmin
        .from("profiles")
        .update({
          balance: nextBalance,
          games_played: profile.games_played + 1,
          wins: profile.wins + (outcome.isWin ? 1 : 0),
        })
        .eq("id", profile.id);

      await supabaseAdmin.from("matches").insert({
        game_id: session.game_id,
        player1_id: context.userId,
        winner_id: outcome.isWin ? context.userId : null,
        score_p1: outcome.points,
        score_p2: 0,
        result: "solo",
        metadata: { bet, payout: outcome.payout, reels: outcome.reels, multiplier: outcome.multiplier },
      });

      await supabaseAdmin.from("leaderboard").insert({
        user_id: context.userId,
        game_id: session.game_id,
        points: outcome.points,
        wins: outcome.isWin ? 1 : 0,
        matches_count: 1,
      });

      return { kind: "chou_reny" as const, ...outcome, balance: nextBalance };
    }

    // Generic custom game added dynamically via the `games` table
    if (session.status !== "active") throw new Error("Score déjà enregistré pour cette session.");
    const elapsedMs = Date.now() - new Date(session.created_at).getTime();
    if (elapsedMs < 1500) throw new Error("Durée de partie invalide.");
    const verifiedScore = Math.max(0, Math.min(10000, data.score ?? 0));

    await supabaseAdmin
      .from("solo_sessions")
      .update({ status: "completed", score: verifiedScore, completed_at: new Date().toISOString() })
      .eq("id", session.id);

    await supabaseAdmin.from("matches").insert({
      game_id: session.game_id,
      player1_id: context.userId,
      winner_id: verifiedScore > 0 ? context.userId : null,
      score_p1: verifiedScore,
      score_p2: 0,
      result: "solo",
    });

    await supabaseAdmin.from("leaderboard").insert({
      user_id: context.userId,
      game_id: session.game_id,
      points: verifiedScore,
      wins: verifiedScore > 0 ? 1 : 0,
      matches_count: 1,
    });

    await supabaseAdmin
      .from("profiles")
      .update({
        games_played: profile.games_played + 1,
        wins: profile.wins + (verifiedScore > 0 ? 1 : 0),
      })
      .eq("id", profile.id);

    return { kind: "custom" as const, score: verifiedScore };
  });