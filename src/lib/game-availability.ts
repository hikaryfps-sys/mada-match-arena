export function canPlayGame(game: { actif: boolean; temporarily_unavailable: boolean }): boolean {
  return game.actif && !game.temporarily_unavailable;
}
export const GAME_TIME_LIMIT_SECONDS: number | null = null;