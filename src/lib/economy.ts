export const MIN_DEPOSIT_AR = 1000;
export const MIN_WITHDRAWAL_AR = 2000;
export const DUNE_RUSH_PIECE_BONUS_AR = 2;

export interface GameEconomyRule {
  slug: string;
  minStake: number;
  maxPlayers: number;
  winnerMultiplier: number;
  pieceBonusAr: number;
  rewardSummary: string;
}

export const GAME_ECONOMY_RULES: Record<string, GameEconomyRule> = {
  ludo: {
    slug: "ludo",
    minStake: 500,
    maxPlayers: 4,
    winnerMultiplier: 3, // 500 Ar × 3 = 1 500 Ar pour le 1er arrivé (4 joueurs)
    pieceBonusAr: 0,
    rewardSummary: "3× la mise au premier arrivé (4 joueurs)",
  },
  chess: {
    slug: "chess",
    minStake: 500,
    maxPlayers: 2,
    winnerMultiplier: 2, // 500 Ar × 2 = 1 000 Ar au gagnant
    pieceBonusAr: 0,
    rewardSummary: "2× la mise au vainqueur",
  },
  "dune-rush": {
    slug: "dune-rush",
    minStake: 200,
    maxPlayers: 2,
    winnerMultiplier: 2, // 200 Ar × 2 = 400 Ar au vainqueur + 2 Ar par pièce récupérée
    pieceBonusAr: DUNE_RUSH_PIECE_BONUS_AR,
    rewardSummary: "+2 Ar par pièce et pot au vainqueur",
  },
};

export function getGameEconomyRule(slug: string): GameEconomyRule {
  return (
    GAME_ECONOMY_RULES[slug] ?? {
      slug,
      minStake: 0,
      maxPlayers: 2,
      winnerMultiplier: 2,
      pieceBonusAr: 0,
      rewardSummary: "Partie 1v1",
    }
  );
}

export function calculateWinPayout(slug: string, stake: number): number {
  if (stake <= 0) return 0;
  const rule = getGameEconomyRule(slug);
  return Math.round(stake * rule.winnerMultiplier);
}

export function calculateDuneRushPieceBonus(piecesCount: number): number {
  if (piecesCount <= 0) return 0;
  return piecesCount * DUNE_RUSH_PIECE_BONUS_AR;
}