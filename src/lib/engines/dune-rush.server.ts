import type { EngineStepResult } from "./chess.server";
import { DUNE_RUSH_PIECE_BONUS_AR } from "../economy";

export const DUNE_GRID_SIZE = 7;
export const DUNE_TARGET_SCORE = 10;
export const DUNE_MAX_TURNS = 40;

export interface GridPos {
  row: number;
  col: number;
}

export interface SpiceCrystal {
  id: string;
  row: number;
  col: number;
  value: 1 | 2;
}

export interface DuneRushState {
  gridSize: number;
  targetScore: number;
  player1: string;
  player2: string;
  positions: Record<string, GridPos>;
  scores: Record<string, number>;
  piecesCollected: Record<string, number>;
  earnedAr: Record<string, number>;
  rocks: GridPos[];
  crystals: SpiceCrystal[];
  turnCount: number;
  maxTurns: number;
  lastEvent: string;
}

export interface DuneMoveIntent {
  action: "move";
  row: number;
  col: number;
}

const DEFAULT_ROCKS: GridPos[] = [
  { row: 1, col: 2 },
  { row: 2, col: 5 },
  { row: 4, col: 1 },
  { row: 5, col: 4 },
];

function secureRandInt(max: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] ?? 0) % max;
}

function posKey(r: number, c: number): string {
  return `${r},${c}`;
}

function spawnCrystal(occupied: Set<string>, seq: number, value: 1 | 2): SpiceCrystal | null {
  const free: GridPos[] = [];
  for (let r = 0; r < DUNE_GRID_SIZE; r++) {
    for (let c = 0; c < DUNE_GRID_SIZE; c++) {
      if (!occupied.has(posKey(r, c))) free.push({ row: r, col: c });
    }
  }
  if (free.length === 0) return null;
  const picked = free[secureRandInt(free.length)]!;
  occupied.add(posKey(picked.row, picked.col));
  return { id: `c_${seq}_${picked.row}_${picked.col}`, row: picked.row, col: picked.col, value };
}

export function createInitialDuneRushState(player1Id: string, player2Id: string): DuneRushState {
  const crystals: SpiceCrystal[] = [
    { id: "c_center", row: 3, col: 3, value: 2 },
    { id: "c_1", row: 1, col: 5, value: 1 },
    { id: "c_2", row: 5, col: 1, value: 1 },
    { id: "c_3", row: 2, col: 2, value: 1 },
    { id: "c_4", row: 4, col: 4, value: 1 },
  ];
  return {
    gridSize: DUNE_GRID_SIZE,
    targetScore: DUNE_TARGET_SCORE,
    player1: player1Id,
    player2: player2Id,
    positions: {
      [player1Id]: { row: 0, col: 0 },
      [player2Id]: { row: 6, col: 6 },
    },
    scores: {
      [player1Id]: 0,
      [player2Id]: 0,
    },
    piecesCollected: {
      [player1Id]: 0,
      [player2Id]: 0,
    },
    earnedAr: {
      [player1Id]: 0,
      [player2Id]: 0,
    },
    rocks: DEFAULT_ROCKS,
    crystals,
    turnCount: 0,
    maxTurns: DUNE_MAX_TURNS,
    lastEvent: `Collectez les pièces (+${DUNE_RUSH_PIECE_BONUS_AR} Ar / pièce) · 10 pts pour gagner !`,
  };
}

function hasClearPath(from: GridPos, to: GridPos, rockSet: Set<string>): boolean {
  const dist = Math.abs(from.row - to.row) + Math.abs(from.col - to.col);
  if (dist === 1) return true;
  if (dist !== 2) return false;
  // Check orthogonal 2-step or diagonal 1+1 step
  if (from.row === to.row) {
    const midCol = (from.col + to.col) / 2;
    return !rockSet.has(posKey(from.row, midCol));
  }
  if (from.col === to.col) {
    const midRow = (from.row + to.row) / 2;
    return !rockSet.has(posKey(midRow, from.col));
  }
  return !rockSet.has(posKey(from.row, to.col)) || !rockSet.has(posKey(to.row, from.col));
}

export function applyDuneRushIntent(
  state: DuneRushState,
  currentTurn: string,
  playerId: string,
  intent: DuneMoveIntent,
): EngineStepResult<DuneRushState> {
  if (playerId !== currentTurn) {
    throw new Error("Ce n'est pas votre tour.");
  }
  const { row, col } = intent;
  if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || row >= state.gridSize || col < 0 || col >= state.gridSize) {
    throw new Error("Case hors de la grille 7×7.");
  }

  const opponentId = playerId === state.player1 ? state.player2 : state.player1;
  const myPos = state.positions[playerId];
  const oppPos = state.positions[opponentId];
  if (!myPos || !oppPos) throw new Error("Position joueur introuvable.");

  const rockSet = new Set(state.rocks.map((r) => posKey(r.row, r.col)));
  if (rockSet.has(posKey(row, col))) {
    throw new Error("Impossible d'avancer sur un rocher.");
  }
  if (oppPos.row === row && oppPos.col === col) {
    throw new Error("Cette case est déjà occupée par votre adversaire.");
  }
  if (!hasClearPath(myPos, { row, col }, rockSet)) {
    throw new Error("Déplacement limité à 1 ou 2 cases sans traverser un rocher.");
  }

  const nextPositions = { ...state.positions, [playerId]: { row, col } };
  const nextScores = { ...state.scores };
  const nextPiecesCollected = { ...(state.piecesCollected ?? { [state.player1]: 0, [state.player2]: 0 }) };
  const nextEarnedAr = { ...(state.earnedAr ?? { [state.player1]: 0, [state.player2]: 0 }) };
  let crystals = [...state.crystals];
  let gained = 0;
  let bonusAr = 0;

  const hitIdx = crystals.findIndex((c) => c.row === row && c.col === col);
  if (hitIdx !== -1) {
    const hit = crystals[hitIdx]!;
    gained = hit.value;
    bonusAr = DUNE_RUSH_PIECE_BONUS_AR;
    nextScores[playerId] = (nextScores[playerId] ?? 0) + gained;
    nextPiecesCollected[playerId] = (nextPiecesCollected[playerId] ?? 0) + 1;
    nextEarnedAr[playerId] = (nextEarnedAr[playerId] ?? 0) + bonusAr;
    crystals.splice(hitIdx, 1);

    const occupied = new Set<string>([
      ...state.rocks.map((r) => posKey(r.row, r.col)),
      posKey(row, col),
      posKey(oppPos.row, oppPos.col),
      ...crystals.map((c) => posKey(c.row, c.col)),
    ]);
    const nextVal: 1 | 2 = hit.value === 2 ? 2 : 1;
    const spawned = spawnCrystal(occupied, state.turnCount + 1, nextVal);
    if (spawned) crystals.push(spawned);
  }

  const nextTurnCount = state.turnCount + 1;
  const myScore = nextScores[playerId] ?? 0;
  const oppScore = nextScores[opponentId] ?? 0;

  let finished = false;
  let winnerId: string | null = null;
  let endReason: "victoire" | "egalite" | null = null;

  if (myScore >= state.targetScore) {
    finished = true;
    winnerId = playerId;
    endReason = "victoire";
  } else if (nextTurnCount >= state.maxTurns) {
    finished = true;
    if (myScore > oppScore) {
      winnerId = playerId;
      endReason = "victoire";
    } else if (oppScore > myScore) {
      winnerId = opponentId;
      endReason = "victoire";
    } else {
      winnerId = null;
      endReason = "egalite";
    }
  }

  const lastEvent = finished
    ? endReason === "egalite"
      ? "Fin des 40 tours : égalité parfaite !"
      : `Victoire avec ${Math.max(myScore, oppScore)} points d'épice !`
    : gained > 0
      ? `Pièce récupérée : +${gained} pt${gained > 1 ? "s" : ""} et +${bonusAr} Ar !`
      : `Déplacement vers (${row + 1}, ${col + 1}).`;

  return {
    nextState: {
      ...state,
      positions: nextPositions,
      scores: nextScores,
      piecesCollected: nextPiecesCollected,
      earnedAr: nextEarnedAr,
      crystals,
      turnCount: nextTurnCount,
      lastEvent,
    },
    nextTurn: finished ? null : opponentId,
    finished,
    winnerId,
    endReason,
    moveRecord: { action: "move", from: myPos, to: { row, col }, gained, bonusAr },
  };
}