import { createInitialChessState } from "./engines/chess.server";
import { createInitialLudoState } from "./engines/ludo.server";
import { createInitialDuneRushState } from "./engines/dune-rush.server";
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

