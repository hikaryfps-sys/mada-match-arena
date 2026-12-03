import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createInitialChessState } from "./engines/chess.server";
import { createInitialLudoState } from "./engines/ludo.server";
import { createInitialDuneRushState } from "./engines/dune-rush.server";
import type { Json } from "@/integrations/supabase/types";

export function createInitialMultiplayerState(slug: string, player1Id: string, player2Id: string): NonNullable<Json> {
  if (slug === "chess") {
    return createInitialChessState(player1Id, player2Id) as unknown as NonNullable<Json>;
  }
  if (slug === "ludo") {
    return createInitialLudoState(player1Id, player2Id) as unknown as NonNullable<Json>;
  }
  if (slug === "dune-rush") {
    return createInitialDuneRushState(player1Id, player2Id) as unknown as NonNullable<Json>;
  }
  return { player1: player1Id, player2: player2Id } as NonNullable<Json>;
}

export async function finalizeRoomMatch(params: {
  roomId: string;
  gameId: string;
  player1Id: string;
  player2Id: string;
  winnerId: string | null;
  endReason: "victoire" | "abandon" | "deconnexion" | "temps_ecoule" | "egalite";
  scoreP1?: number;
  scoreP2?: number;
}) {
  const { roomId, gameId, player1Id, player2Id, winnerId, endReason } = params;
  const isDraw = winnerId === null;

  // Check if match already recorded for this room (idempotency guard)
  const { data: existing } = await supabaseAdmin
    .from("matches")
    .select("id")
    .eq("room_id", roomId)
    .maybeSingle();
  if (existing) return;

  await supabaseAdmin.from("matches").insert({
    game_id: gameId,
    room_id: roomId,
    player1_id: player1Id,
    player2_id: player2Id,
    winner_id: winnerId,
    score_p1: params.scoreP1 ?? (winnerId === player1Id ? 100 : isDraw ? 35 : 15),
    score_p2: params.scoreP2 ?? (winnerId === player2Id ? 100 : isDraw ? 35 : 15),
    result: isDraw ? "draw" : winnerId === player1Id ? "win" : "loss",
    metadata: { end_reason: endReason },
  });

  const p1Points = isDraw ? 35 : winnerId === player1Id ? 100 : 15;
  const p2Points = isDraw ? 35 : winnerId === player2Id ? 100 : 15;

  await supabaseAdmin.from("leaderboard").insert([
    {
      user_id: player1Id,
      game_id: gameId,
      points: p1Points,
      wins: winnerId === player1Id ? 1 : 0,
      matches_count: 1,
    },
    {
      user_id: player2Id,
      game_id: gameId,
      points: p2Points,
      wins: winnerId === player2Id ? 1 : 0,
      matches_count: 1,
    },
  ]);

  // Increment profile stats for both players
  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id, games_played, wins")
    .in("id", [player1Id, player2Id]);

  for (const prof of profiles ?? []) {
    await supabaseAdmin
      .from("profiles")
      .update({
        games_played: prof.games_played + 1,
        wins: prof.wins + (winnerId === prof.id ? 1 : 0),
      })
      .eq("id", prof.id);
  }
}