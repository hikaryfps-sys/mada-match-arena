import type { EngineStepResult } from "./chess.server";

export const LUDO_SAFE_SQUARES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const LUDO_FINISH_STEP = 56;

export interface LudoState {
  player1: string;
  player2: string;
  /** progress per token: -1 = base, 0..50 = outer track, 51..55 = home lane, 56 = finished */
  tokens: Record<string, [number, number, number, number]>;
  phase: "roll" | "move";
  dice: number | null;
  movableTokens: number[];
  consecutiveSixes: number;
  lastEvent: string;
  turnCount: number;
}

export type LudoIntent = { action: "roll" } | { action: "move"; tokenIndex: number };

function secureDieRoll(): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return ((arr[0] ?? 0) % 6) + 1;
}

export function toAbsoluteSquare(isPlayer1: boolean, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  const offset = isPlayer1 ? 0 : 26;
  return (offset + progress) % 52;
}

export function getMovableTokens(tokens: [number, number, number, number], dice: number): number[] {
  const movable: number[] = [];
  for (let i = 0; i < 4; i++) {
    const p = tokens[i] ?? -1;
    if (p === -1) {
      if (dice === 6) movable.push(i);
    } else if (p < LUDO_FINISH_STEP && p + dice <= LUDO_FINISH_STEP) {
      movable.push(i);
    }
  }
  return movable;
}

export function createInitialLudoState(player1Id: string, player2Id: string): LudoState {
  return {
    player1: player1Id,
    player2: player2Id,
    tokens: {
      [player1Id]: [-1, -1, -1, -1],
      [player2Id]: [-1, -1, -1, -1],
    },
    phase: "roll",
    dice: null,
    movableTokens: [],
    consecutiveSixes: 0,
    lastEvent: "La partie commence ! Lancez le dé.",
    turnCount: 0,
  };
}

export function applyLudoIntent(
  state: LudoState,
  currentTurn: string,
  playerId: string,
  intent: LudoIntent,
  forcedDice?: number,
): EngineStepResult<LudoState> {
  if (playerId !== currentTurn) {
    throw new Error("Ce n'est pas votre tour.");
  }
  const opponentId = playerId === state.player1 ? state.player2 : state.player1;
  const myTokens = [...(state.tokens[playerId] ?? [-1, -1, -1, -1])] as [number, number, number, number];
  const oppTokens = [...(state.tokens[opponentId] ?? [-1, -1, -1, -1])] as [number, number, number, number];

  if (intent.action === "roll") {
    if (state.phase !== "roll") {
      throw new Error("Choisissez un pion à déplacer avant de relancer le dé.");
    }
    const dice = forcedDice !== undefined ? forcedDice : secureDieRoll();
    const sixCount = dice === 6 ? state.consecutiveSixes + 1 : 0;

    if (sixCount >= 3) {
      return {
        nextState: {
          ...state,
          phase: "roll",
          dice,
          movableTokens: [],
          consecutiveSixes: 0,
          lastEvent: "Trois 6 d'affilée ! Le tour passe à l'adversaire.",
          turnCount: state.turnCount + 1,
        },
        nextTurn: opponentId,
        finished: false,
        winnerId: null,
        endReason: null,
        moveRecord: { action: "roll", dice, tripleSixPass: true },
      };
    }

    const movable = getMovableTokens(myTokens, dice);
    if (movable.length === 0) {
      return {
        nextState: {
          ...state,
          phase: "roll",
          dice,
          movableTokens: [],
          consecutiveSixes: 0,
          lastEvent: `Dé : ${dice}. Aucun pion jouable, tour suivant.`,
          turnCount: state.turnCount + 1,
        },
        nextTurn: opponentId,
        finished: false,
        winnerId: null,
        endReason: null,
        moveRecord: { action: "roll", dice, noMove: true },
      };
    }

    return {
      nextState: {
        ...state,
        phase: "move",
        dice,
        movableTokens: movable,
        consecutiveSixes: sixCount,
        lastEvent: `Dé : ${dice}. Sélectionnez un pion à déplacer.`,
      },
      nextTurn: playerId,
      finished: false,
      winnerId: null,
      endReason: null,
      moveRecord: { action: "roll", dice, movable },
    };
  }

  // action === "move"
  if (state.phase !== "move" || state.dice === null) {
    throw new Error("Vous devez d'abord lancer le dé.");
  }
  const idx = intent.tokenIndex;
  if (!Number.isInteger(idx) || idx < 0 || idx > 3 || !state.movableTokens.includes(idx)) {
    throw new Error("Ce pion ne peut pas être déplacé.");
  }

  const prev = myTokens[idx] ?? -1;
  const nextPos = prev === -1 ? 0 : prev + state.dice;
  myTokens[idx] = nextPos;

  let captured = false;
  const isP1 = playerId === state.player1;
  const landedAbs = toAbsoluteSquare(isP1, nextPos);
  if (landedAbs !== null && !LUDO_SAFE_SQUARES.has(landedAbs)) {
    for (let j = 0; j < 4; j++) {
      const oppPos = oppTokens[j] ?? -1;
      const oppAbs = toAbsoluteSquare(!isP1, oppPos);
      if (oppAbs !== null && oppAbs === landedAbs) {
        oppTokens[j] = -1;
        captured = true;
      }
    }
  }

  const reachedHome = nextPos === LUDO_FINISH_STEP;
  const allHome = myTokens.every((p) => p === LUDO_FINISH_STEP);
  const bonusTurn = !allHome && (state.dice === 6 || captured || reachedHome);

  const eventParts: string[] = [];
  if (prev === -1) eventParts.push(`Pion ${idx + 1} sorti sur la piste`);
  else if (reachedHome) eventParts.push(`Pion ${idx + 1} arrivé à la maison !`);
  else eventParts.push(`Pion ${idx + 1} avancé de ${state.dice}`);
  if (captured) eventParts.push("Capture ! Rejouez.");
  else if (bonusTurn) eventParts.push("Tour bonus !");

  const nextState: LudoState = {
    ...state,
    tokens: {
      [playerId]: myTokens,
      [opponentId]: oppTokens,
    },
    phase: "roll",
    dice: state.dice,
    movableTokens: [],
    consecutiveSixes: bonusTurn && state.dice === 6 ? state.consecutiveSixes : 0,
    lastEvent: allHome ? "Victoire ! Les 4 pions sont arrivés." : eventParts.join(" — "),
    turnCount: state.turnCount + 1,
  };

  return {
    nextState,
    nextTurn: allHome ? null : bonusTurn ? playerId : opponentId,
    finished: allHome,
    winnerId: allHome ? playerId : null,
    endReason: allHome ? "victoire" : null,
    moveRecord: { action: "move", tokenIndex: idx, from: prev, to: nextPos, captured, reachedHome },
  };
}