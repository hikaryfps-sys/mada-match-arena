import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createInitialChessState } from "./engines/chess.server";
import { createInitialLudoState } from "./engines/ludo.server";
import { createInitialDuneRushState } from "./engines/dune-rush.server";
import { calculateWinPayout } from "./economy";
import type { Json } from "@/integrations/supabase/types";

export function createInitialMultiplayerState(
  slug: string,
  playerIdsOrP1: string | string[],
  player2Id?: string,
): NonNullable<Json> {
  const playerIds = Array.isArray(playerIdsOrP1)
    ? playerIdsOrP1
    : [playerIdsOrP1, ...(player2Id ? [player2Id] : [])];
  const p1 = playerIds[0] ?? "";
  const p2 = playerIds[1] ?? "";
  if (slug === "chess") {
    return createInitialChessState(p1, p2) as unknown as NonNullable<Json>;
  }
  if (slug === "ludo") {
    return createInitialLudoState(playerIds) as unknown as NonNullable<Json>;
  }
  if (slug === "dune-rush") {
    return createInitialDuneRushState(p1, p2) as unknown as NonNullable<Json>;
  }
  return { player1: p1, player2: p2, players: playerIds } as NonNullable<Json>;
}

export async function finalizeRoomMatch(params: {
  roomId: string;
  gameId: string;
  gameSlug?: string;
  stake?: number;
  player1Id: string;
  player2Id: string | null;
  playerIds?: string[];
  winnerId: string | null;
  endReason: "victoire" | "abandon" | "deconnexion" | "temps_ecoule" | "egalite";
  scoreP1?: number;
  scoreP2?: number;
}) {
  const { roomId, gameId, player1Id, player2Id, winnerId, endReason } = params;
  const allPlayers = Array.from(
    new Set(
      (params.playerIds && params.playerIds.length > 0
        ? params.playerIds
        : [player1Id, ...(player2Id ? [player2Id] : [])]
      ).filter(Boolean),
    ),
  );
  const isDraw = winnerId === null;

  // Check if match already recorded for this room (idempotency guard)
  const { data: existing } = await supabaseAdmin
    .from("matches")
    .select("id")
    .eq("room_id", roomId)
    .maybeSingle();
  if (existing) return;

  let slug = params.gameSlug;
  if (!slug) {
    const { data: g } = await supabaseAdmin.from("games").select("slug").eq("id", gameId).maybeSingle();
    slug = g?.slug ?? "chess";
  }
  const stake = params.stake ?? 0;
  const winPayout = !isDraw && stake > 0 ? calculateWinPayout(slug, stake) : 0;

  await supabaseAdmin.from("matches").insert({
    game_id: gameId,
    room_id: roomId,
    player1_id: player1Id,
    player2_id: player2Id,
    winner_id: winnerId,
    score_p1: params.scoreP1 ?? (winnerId === player1Id ? 100 : isDraw ? 35 : 15),
    score_p2: params.scoreP2 ?? (winnerId === player2Id ? 100 : isDraw ? 35 : 15),
    result: isDraw ? "draw" : winnerId === player1Id ? "win" : "loss",
    metadata: { end_reason: endReason, stake, payout: winPayout, player_ids: allPlayers },
  });

  await supabaseAdmin.from("leaderboard").insert(
    allPlayers.map((pid) => ({
      user_id: pid,
      game_id: gameId,
      points: isDraw ? 35 : winnerId === pid ? 100 : 15,
      wins: winnerId === pid ? 1 : 0,
      matches_count: 1,
    })),
  );

  // Increment profile stats & credit winnings/draw refunds for all seated players
  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id, balance, games_played, wins")
    .in("id", allPlayers);

  const txInserts: Database["public"]["Tables"]["transactions"]["Insert"][] = [];
  for (const prof of profiles ?? []) {
    const credit = isDraw ? stake : winnerId === prof.id ? winPayout : 0;
    await supabaseAdmin
      .from("profiles")
      .update({
        balance: prof.balance + credit,
        games_played: prof.games_played + 1,
        wins: prof.wins + (winnerId === prof.id ? 1 : 0),
      })
      .eq("id", prof.id);

    if (credit > 0) {
      txInserts.push({
        user_id: prof.id,
        type: "gain",
        provider: "jeu",
        amount: credit,
        reference: isDraw ? `EGAL-${roomId.slice(0, 8).toUpperCase()}` : `GAIN-${slug.toUpperCase()}-${roomId.slice(0, 6).toUpperCase()}`,
        statut: "valide",
      });
    }
  }

  if (txInserts.length > 0) {
    await supabaseAdmin.from("transactions").insert(txInserts);
  }
  await supabaseAdmin.from("rooms").update({ payout_settled: true }).eq("id", roomId);
}

import type { Database } from "@/integrations/supabase/types";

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