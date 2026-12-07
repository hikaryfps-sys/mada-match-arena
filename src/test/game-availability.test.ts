import { expect, it } from "vitest";
import { canPlayGame, GAME_TIME_LIMIT_SECONDS } from "@/lib/game-availability";

it("permet Ludo et Échecs disponibles et bloque les jeux marqués indisponibles", () => {
  expect(canPlayGame({ actif: true, temporarily_unavailable: false })).toBe(true);
  expect(canPlayGame({ actif: true, temporarily_unavailable: true })).toBe(false);
  expect(canPlayGame({ actif: false, temporarily_unavailable: false })).toBe(false);
});
it("n'impose aucune limite de temps de jeu", () => {
  expect(GAME_TIME_LIMIT_SECONDS).toBe(null);
});