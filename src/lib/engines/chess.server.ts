import { Chess } from "chess.js";
import {
  classifyMoveAndArrows,
  squareToCoord,
  type ChessMoveBadge,
  type ChessTacticalArrow,
} from "./chess-eval.server";

export interface ChessLegalMove {
  from: string;
  to: string;
  capture: boolean;
  promotion?: boolean;
}

export interface ChessMoveDetail {
  from: string;
  to: string;
  san: string;
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  capture: boolean;
  piece: "P" | "N" | "B" | "R" | "Q" | "K";
  color: "w" | "b";
  moveNumber: number;
  fenAfter: string;
  badge: ChessMoveBadge;
  evalAfter: number;
}

export interface ChessState {
  fen: string;
  initialFen: string;
  white: string;
  black: string;
  lastMove: ChessMoveDetail | null;
  inCheck: boolean;
  moveCount: number;
  evalScore: number;
  arrows: ChessTacticalArrow[];
  legalMoves: ChessLegalMove[];
  history: ChessMoveDetail[];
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

function extractLegalMoves(chess: Chess): ChessLegalMove[] {
  const seen = new Set<string>();
  const list: ChessLegalMove[] = [];
  for (const m of chess.moves({ verbose: true })) {
    const key = `${m.from}-${m.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const item: ChessLegalMove = {
      from: m.from,
      to: m.to,
      capture: Boolean(m.captured),
    };
    if (m.promotion) item.promotion = true;
    list.push(item);
  }
  return list;
}

export function createInitialChessState(player1Id: string, player2Id: string): ChessState {
  const chess = new Chess();
  const fen = chess.fen();
  return {
    fen,
    initialFen: fen,
    white: player1Id,
    black: player2Id,
    lastMove: null,
    inCheck: false,
    moveCount: 0,
    evalScore: 0,
    arrows: [],
    legalMoves: extractLegalMoves(chess),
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

  const afterFen = chess.fen();
  const fromCoord = squareToCoord(moved.from);
  const toCoord = squareToCoord(moved.to);
  const nextMoveNumber = state.moveCount + 1;
  const isCheckmate = chess.isCheckmate();
  const isCapture = Boolean(moved.captured);

  const { badge, evalScore, arrows } = classifyMoveAndArrows(
    state.fen,
    afterFen,
    { fr: fromCoord.r, fc: fromCoord.c, tr: toCoord.r, tc: toCoord.c, capture: isCapture },
    turnColor,
    nextMoveNumber,
    isCheckmate,
  );

  const moveDetail: ChessMoveDetail = {
    from: moved.from,
    to: moved.to,
    san: moved.san,
    fr: fromCoord.r,
    fc: fromCoord.c,
    tr: toCoord.r,
    tc: toCoord.c,
    capture: isCapture,
    piece: moved.piece.toUpperCase() as ChessMoveDetail["piece"],
    color: turnColor,
    moveNumber: nextMoveNumber,
    fenAfter: afterFen,
    badge,
    evalAfter: evalScore,
  };

  const prevHistory = Array.isArray(state.history)
    ? state.history.filter((entry): entry is ChessMoveDetail => typeof entry === "object" && entry !== null)
    : [];

  const nextState: ChessState = {
    fen: afterFen,
    initialFen: state.initialFen ?? new Chess().fen(),
    white: state.white,
    black: state.black,
    lastMove: moveDetail,
    inCheck: chess.inCheck(),
    moveCount: nextMoveNumber,
    evalScore,
    arrows,
    legalMoves: isCheckmate ? [] : extractLegalMoves(chess),
    history: [...prevHistory.slice(-79), moveDetail],
  };

  if (isCheckmate) {
    return {
      nextState,
      nextTurn: null,
      finished: true,
      winnerId: playerId,
      endReason: "victoire",
      moveRecord: { from: moved.from, to: moved.to, san: moved.san, checkmate: true, badge: badge.code },
    };
  }

  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition() || chess.isInsufficientMaterial()) {
    return {
      nextState,
      nextTurn: null,
      finished: true,
      winnerId: null,
      endReason: "egalite",
      moveRecord: { from: moved.from, to: moved.to, san: moved.san, draw: true, badge: badge.code },
    };
  }

  const nextTurn = chess.turn() === "w" ? state.white : state.black;
  return {
    nextState,
    nextTurn,
    finished: false,
    winnerId: null,
    endReason: null,
    moveRecord: { from: moved.from, to: moved.to, san: moved.san, badge: badge.code },
  };
}