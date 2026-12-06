import type { EngineStepResult } from "./chess.server";

export const LUDO_SAFE_SQUARES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const LUDO_FINISH_STEP = 56;

export interface LudoState {
  player1: string;
  player2: string;
  /** Ordered list of active seat IDs (2 or 4 players) */
  players: string[];
  eliminated?: string[];
  /** Starting square offset per player on the 52-square track (0, 13, 26, 39) */
  offsets: Record<string, number>;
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

export function toAbsoluteSquare(offsetOrIsP1: number | boolean, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  const offset = typeof offsetOrIsP1 === "number" ? offsetOrIsP1 : offsetOrIsP1 ? 0 : 26;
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

export function createInitialLudoState(
  playerIdsOrP1: string | string[],
  player2Id?: string,
): LudoState {
  const players = Array.isArray(playerIdsOrP1)
    ? playerIdsOrP1
    : [playerIdsOrP1, ...(player2Id ? [player2Id] : [])];
  const seatOffsets = players.length === 2 ? [0, 26] : [0, 13, 26, 39];
  const tokens: Record<string, [number, number, number, number]> = {};
  const offsets: Record<string, number> = {};
  players.forEach((pid, idx) => {
    tokens[pid] = [-1, -1, -1, -1];
    offsets[pid] = seatOffsets[idx] ?? (idx * 13) % 52;
  });
  return {
    player1: players[0] ?? "",
    player2: players[1] ?? "",
    players,
    offsets,
    tokens,
    phase: "roll",
    dice: null,
    movableTokens: [],
    consecutiveSixes: 0,
    lastEvent: "La partie commence ! Lancez le dé.",
    turnCount: 0,
  };
}

function getPlayersList(state: LudoState): string[] {
  if (Array.isArray(state.players) && state.players.length >= 2) return state.players;
  return [state.player1, state.player2].filter(Boolean);
}

function getPlayerOffset(state: LudoState, pid: string, players: string[]): number {
  const stored = state.offsets?.[pid];
  if (typeof stored === "number") return stored;
  const idx = players.indexOf(pid);
  if (players.length === 2) return idx === 0 ? 0 : 26;
  return (Math.max(0, idx) * 13) % 52;
}

function getNextPlayerId(players: string[], currentId: string): string {
  const idx = players.indexOf(currentId);
  if (idx === -1) return players[0] ?? currentId;
  return players[(idx + 1) % players.length] ?? currentId;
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
  const players = getPlayersList(state);
  const activePlayers = players.filter((pid) => !state.eliminated?.includes(pid));
  if (!activePlayers.includes(playerId)) throw new Error("Vous avez quitté cette partie.");
  const nextPlayerId = getNextPlayerId(activePlayers, playerId);
  const myTokens = [...(state.tokens[playerId] ?? [-1, -1, -1, -1])] as [number, number, number, number];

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
          lastEvent: "Trois 6 d'affilée ! Tour du joueur suivant.",
          turnCount: state.turnCount + 1,
        },
        nextTurn: nextPlayerId,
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
        nextTurn: nextPlayerId,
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

  const nextTokens: Record<string, [number, number, number, number]> = {};
  for (const pid of players) {
    nextTokens[pid] = pid === playerId
      ? myTokens
      : ([...(state.tokens[pid] ?? [-1, -1, -1, -1])] as [number, number, number, number]);
  }

  let captured = false;
  const myOffset = getPlayerOffset(state, playerId, players);
  const landedAbs = toAbsoluteSquare(myOffset, nextPos);
  if (landedAbs !== null && !LUDO_SAFE_SQUARES.has(landedAbs)) {
    for (const oppId of players) {
      if (oppId === playerId) continue;
      const oppOffset = getPlayerOffset(state, oppId, players);
      const oppArr = nextTokens[oppId];
      if (!oppArr) continue;
      for (let j = 0; j < 4; j++) {
        const oppPos = oppArr[j] ?? -1;
        const oppAbs = toAbsoluteSquare(oppOffset, oppPos);
        if (oppAbs !== null && oppAbs === landedAbs) {
          oppArr[j] = -1;
          captured = true;
        }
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
    players,
    tokens: nextTokens,
    phase: "roll",
    dice: state.dice,
    movableTokens: [],
    consecutiveSixes: bonusTurn && state.dice === 6 ? state.consecutiveSixes : 0,
    lastEvent: allHome ? "Victoire ! Les 4 pions sont arrivés." : eventParts.join(" — "),
    turnCount: state.turnCount + 1,
  };

  return {
    nextState,
    nextTurn: allHome ? null : bonusTurn ? playerId : nextPlayerId,
    finished: allHome,
    winnerId: allHome ? playerId : null,
    endReason: allHome ? "victoire" : null,
    moveRecord: { action: "move", tokenIndex: idx, from: prev, to: nextPos, captured, reachedHome },
  };
}