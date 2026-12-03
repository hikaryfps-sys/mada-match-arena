import { Chess } from "chess.js";

export interface ChessState {
  fen: string;
  white: string;
  black: string;
  lastMove: { from: string; to: string; san: string } | null;
  inCheck: boolean;
  moveCount: number;
  history: string[];
}

export interface ChessMoveIntent {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n" | undefined;
}

export interface EngineStepResult<TState> {
  nextState: TState;
  nextTurn: string | null;
  finished: boolean;
  winnerId: string | null;
  endReason: "victoire" | "egalite" | null;
  moveRecord: Record<string, unknown>;
}

export function createInitialChessState(player1Id: string, player2Id: string): ChessState {
  const chess = new Chess();
  return {
    fen: chess.fen(),
    white: player1Id,
    black: player2Id,
    lastMove: null,
    inCheck: false,
    moveCount: 0,
    history: [],
  };
}

export function applyChessMove(
  state: ChessState,
  playerId: string,
  intent: ChessMoveIntent,
): EngineStepResult<ChessState> {
  const chess = new Chess(state.fen);
  const turnColor = chess.turn();
  const expectedPlayer = turnColor === "w" ? state.white : state.black;

  if (playerId !== expectedPlayer) {
    throw new Error("Ce n'est pas votre tour de jouer.");
  }

  let moved;
  try {
    moved = chess.move({
      from: intent.from.trim().toLowerCase(),
      to: intent.to.trim().toLowerCase(),
      promotion: intent.promotion ?? "q",
    });
  } catch {
    throw new Error("Coup d'échecs illégal.");
  }

  if (!moved) {
    throw new Error("Coup d'échecs illégal.");
  }

  const nextState: ChessState = {
    fen: chess.fen(),
    white: state.white,
    black: state.black,
    lastMove: { from: moved.from, to: moved.to, san: moved.san },
    inCheck: chess.inCheck(),
    moveCount: state.moveCount + 1,
    history: [...state.history.slice(-29), moved.san],
  };

  if (chess.isCheckmate()) {
    return {
      nextState,
      nextTurn: null,
      finished: true,
      winnerId: playerId,
      endReason: "victoire",
      moveRecord: { from: moved.from, to: moved.to, san: moved.san, checkmate: true },
    };
  }

  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition() || chess.isInsufficientMaterial()) {
    return {
      nextState,
      nextTurn: null,
      finished: true,
      winnerId: null,
      endReason: "egalite",
      moveRecord: { from: moved.from, to: moved.to, san: moved.san, draw: true },
    };
  }

  const nextTurn = chess.turn() === "w" ? state.white : state.black;
  return {
    nextState,
    nextTurn,
    finished: false,
    winnerId: null,
    endReason: null,
    moveRecord: { from: moved.from, to: moved.to, san: moved.san },
  };
}