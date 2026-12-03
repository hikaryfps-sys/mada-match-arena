export type PieceColor = "w" | "b";
export type PieceType = "P" | "N" | "B" | "R" | "Q" | "K";
export type BadgeCode = "brilliant" | "great" | "best" | "good" | "book" | "mistake" | "blunder";

export interface EvalPiece {
  color: PieceColor;
  type: PieceType;
}

export interface ChessMoveBadge {
  code: BadgeCode;
  sym: string;
  hl: string;
  fxColor: string;
  text: string;
  isProtect?: boolean;
}

export interface ChessTacticalArrow {
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  opacity: number;
  style: "red" | "protect";
}

interface SimpleMove {
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  capture: boolean;
}

type Board = (EvalPiece | null)[][];

const PIECE_VALUES: Record<PieceType, number> = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };
const KNIGHT_DIRS: readonly [number, number][] = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1],
];

export function squareToCoord(sq: string): { r: number; c: number } {
  const c = sq.charCodeAt(0) - 97;
  const r = 8 - Number(sq[1] ?? "1");
  return { r, c };
}

export function fenToBoard(fen: string): Board {
  const placement = fen.split(" ")[0] ?? "";
  const rows = placement.split("/");
  const board: Board = [];
  for (let r = 0; r < 8; r++) {
    const line = rows[r] ?? "";
    const arr: (EvalPiece | null)[] = [];
    for (const ch of line) {
      if (ch >= "1" && ch <= "8") {
        for (let k = 0; k < Number(ch); k++) arr.push(null);
      } else {
        const upper = ch.toUpperCase() as PieceType;
        arr.push({ color: ch === upper ? "w" : "b", type: upper });
      }
    }
    while (arr.length < 8) arr.push(null);
    board.push(arr.slice(0, 8));
  }
  return board;
}

const inBounds = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const at = (b: Board, r: number, c: number): EvalPiece | null => b[r]?.[c] ?? null;
const cloneBoard = (b: Board): Board => b.map((row) => row.map((cell) => (cell ? { ...cell } : null)));

function findPiece(b: Board, color: PieceColor, type: PieceType): { r: number; c: number } | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = at(b, r, c);
      if (cell && cell.color === color && cell.type === type) return { r, c };
    }
  }
  return null;
}

function getAttackMap(b: Board, byColor: PieceColor): number[][] {
  const map = Array.from({ length: 8 }, () => Array<number>(8).fill(0));
  const inc = (r: number, c: number) => {
    const row = map[r];
    if (row && c >= 0 && c < 8) row[c] = (row[c] ?? 0) + 1;
  };
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = at(b, r, c);
      if (!p || p.color !== byColor) continue;
      if (p.type === "P") {
        const dr = byColor === "w" ? -1 : 1;
        if (inBounds(r + dr, c - 1)) inc(r + dr, c - 1);
        if (inBounds(r + dr, c + 1)) inc(r + dr, c + 1);
      } else if (p.type === "N") {
        for (const [dr, dc] of KNIGHT_DIRS) if (inBounds(r + dr, c + dc)) inc(r + dr, c + dc);
      } else if (p.type === "K") {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && inBounds(r + dr, c + dc)) inc(r + dr, c + dc);
        }
      } else {
        const dirs: [number, number][] = [];
        if (p.type === "B" || p.type === "Q") dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        if (p.type === "R" || p.type === "Q") dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            inc(nr, nc);
            if (at(b, nr, nc)) break;
            nr += dr;
            nc += dc;
          }
        }
      }
    }
  }
  return map;
}

function isKingInCheck(b: Board, color: PieceColor): boolean {
  const k = findPiece(b, color, "K");
  if (!k) return false;
  const atk = getAttackMap(b, color === "w" ? "b" : "w");
  return (atk[k.r]?.[k.c] ?? 0) > 0;
}

function applySimple(b: Board, mv: SimpleMove): Board {
  const nb = cloneBoard(b);
  const p = at(nb, mv.fr, mv.fc);
  if (!p) return nb;
  const fromRow = nb[mv.fr];
  const toRow = nb[mv.tr];
  if (fromRow) fromRow[mv.fc] = null;
  if (p.type === "P" && ((p.color === "w" && mv.tr === 0) || (p.color === "b" && mv.tr === 7))) {
    p.type = "Q";
  }
  if (toRow) toRow[mv.tc] = p;
  return nb;
}

function getLegalSimpleMoves(b: Board, color: PieceColor): SimpleMove[] {
  const moves: SimpleMove[] = [];
  const enemy: PieceColor = color === "w" ? "b" : "w";
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = at(b, r, c);
      if (!p || p.color !== color) continue;
      if (p.type === "P") {
        const dr = color === "w" ? -1 : 1;
        if (inBounds(r + dr, c) && !at(b, r + dr, c)) {
          moves.push({ fr: r, fc: c, tr: r + dr, tc: c, capture: false });
          if (r === (color === "w" ? 6 : 1) && !at(b, r + 2 * dr, c)) {
            moves.push({ fr: r, fc: c, tr: r + 2 * dr, tc: c, capture: false });
          }
        }
        for (const dc of [-1, 1]) {
          if (inBounds(r + dr, c + dc) && at(b, r + dr, c + dc)?.color === enemy) {
            moves.push({ fr: r, fc: c, tr: r + dr, tc: c + dc, capture: true });
          }
        }
      } else if (p.type === "N") {
        for (const [dr, dc] of KNIGHT_DIRS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = at(b, nr, nc);
          if (!target) moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: false });
          else if (target.color === enemy) moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: true });
        }
      } else if (p.type === "K") {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = at(b, nr, nc);
            if (!target) moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: false });
            else if (target.color === enemy) moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: true });
          }
        }
      } else {
        const dirs: [number, number][] = [];
        if (p.type === "B" || p.type === "Q") dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        if (p.type === "R" || p.type === "Q") dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const target = at(b, nr, nc);
            if (!target) moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: false });
            else {
              if (target.color === enemy) moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: true });
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      }
    }
  }
  return moves.filter((mv) => !isKingInCheck(applySimple(b, mv), color));
}

export function evaluateBoard(b: Board): number {
  let score = 0;
  const bAtk = getAttackMap(b, "b");
  const wAtk = getAttackMap(b, "w");
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = at(b, r, c);
      if (!p) continue;
      const v = PIECE_VALUES[p.type];
      const center = (3.5 - Math.abs(3.5 - r)) * 4 + (3.5 - Math.abs(3.5 - c)) * 4;
      if (p.color === "w") {
        score += v;
        if (p.type !== "K") {
          if ((bAtk[r]?.[c] ?? 0) > 0) score -= v * 0.25;
          score += center;
        }
      } else {
        score -= v;
        if (p.type !== "K") {
          if ((wAtk[r]?.[c] ?? 0) > 0) score += v * 0.25;
          score -= center;
        }
      }
    }
  }
  if (isKingInCheck(b, "b")) score += 60;
  if (isKingInCheck(b, "w")) score -= 60;
  return Math.round(score);
}

function bestReplyScore(b: Board, colorToMove: PieceColor): { score: number; move: SimpleMove | null } {
  const moves = getLegalSimpleMoves(b, colorToMove);
  if (moves.length === 0) {
    if (isKingInCheck(b, colorToMove)) {
      return { score: colorToMove === "w" ? -90000 : 90000, move: null };
    }
    return { score: 0, move: null };
  }
  const maxW = colorToMove === "w";
  let best = maxW ? -Infinity : Infinity;
  let bestMove: SimpleMove | null = moves[0] ?? null;
  for (const mv of moves) {
    const s = evaluateBoard(applySimple(b, mv));
    if ((maxW && s > best) || (!maxW && s < best)) {
      best = s;
      bestMove = mv;
    }
  }
  return { score: best, move: bestMove };
}

function defendsSquare(b: Board, pr: number, pc: number, tr: number, tc: number): boolean {
  const p = at(b, pr, pc);
  if (!p || p.type !== "N") return false;
  const dr = Math.abs(pr - tr);
  const dc = Math.abs(pc - tc);
  return (dr === 2 && dc === 1) || (dr === 1 && dc === 2);
}

export function classifyMoveAndArrows(
  beforeFen: string,
  afterFen: string,
  mv: SimpleMove,
  moverColor: PieceColor,
  moveNumber: number,
  isCheckmate: boolean,
): { badge: ChessMoveBadge; evalScore: number; arrows: ChessTacticalArrow[] } {
  const beforeBoard = fenToBoard(beforeFen);
  const afterBoard = fenToBoard(afterFen);
  const opp: PieceColor = moverColor === "w" ? "b" : "w";
  const maximizing = moverColor === "w";
  const prevEval = evaluateBoard(beforeBoard);

  const legal = getLegalSimpleMoves(beforeBoard, moverColor).slice(0, 28);
  let bestScore = maximizing ? -Infinity : Infinity;
  let secondScore = maximizing ? -Infinity : Infinity;
  const chosenScore = isCheckmate ? (maximizing ? 90000 : -90000) : bestReplyScore(afterBoard, opp).score;

  for (const cand of legal) {
    const s =
      cand.fr === mv.fr && cand.fc === mv.fc && cand.tr === mv.tr && cand.tc === mv.tc
        ? chosenScore
        : bestReplyScore(applySimple(beforeBoard, cand), opp).score;
    if (maximizing) {
      if (s > bestScore) {
        secondScore = bestScore;
        bestScore = s;
      } else if (s > secondScore) secondScore = s;
    } else {
      if (s < bestScore) {
        secondScore = bestScore;
        bestScore = s;
      } else if (s < secondScore) secondScore = s;
    }
  }

  const diffFromBest = Number.isFinite(bestScore)
    ? maximizing
      ? bestScore - chosenScore
      : chosenScore - bestScore
    : 0;
  const swing = maximizing ? chosenScore - prevEval : prevEval - chosenScore;
  const movedPiece = at(beforeBoard, mv.fr, mv.fc);
  const friendlyQ = findPiece(afterBoard, moverColor, "Q");
  const oppAtkBefore = getAttackMap(beforeBoard, opp);
  const queenThreatened = friendlyQ !== null && (oppAtkBefore[friendlyQ.r]?.[friendlyQ.c] ?? 0) > 0;

  let badge: ChessMoveBadge;
  if (movedPiece?.type === "N" && friendlyQ && queenThreatened && defendsSquare(afterBoard, mv.tr, mv.tc, friendlyQ.r, friendlyQ.c)) {
    badge = { code: "brilliant", sym: "!!", hl: "hl-brilliant", fxColor: "#2dd4bf", text: "Le Cavalier protège la Reine !!", isProtect: true };
  } else if (isCheckmate || swing >= 220) {
    badge = { code: "brilliant", sym: "!!", hl: "hl-brilliant", fxColor: "#2dd4bf", text: isCheckmate ? "Échec et mat !!" : "Coup de maître !!" };
  } else if (moveNumber <= 4 && Math.abs(diffFromBest) < 40 && !mv.capture) {
    badge = { code: "book", sym: "📖", hl: "hl-book", fxColor: "#a88865", text: "Coup théorique" };
  } else if (diffFromBest >= 240) {
    badge = { code: "blunder", sym: "??", hl: "hl-blunder", fxColor: "#ef4444", text: "Gaffe monumentale !" };
  } else if (diffFromBest >= 95) {
    badge = { code: "mistake", sym: "?", hl: "hl-mistake", fxColor: "#f97316", text: "Erreur tactique" };
  } else if (Number.isFinite(secondScore) && Math.abs(bestScore - secondScore) >= 110 && diffFromBest < 18) {
    badge = { code: "great", sym: "!", hl: "hl-great", fxColor: "#3b82f6", text: "Super coup !" };
  } else if (diffFromBest <= 18) {
    badge = { code: "best", sym: "★", hl: "hl-best", fxColor: "#84cc16", text: "Meilleur coup" };
  } else {
    badge = { code: "good", sym: "✓", hl: "hl-good", fxColor: "#a3e635", text: "Bon coup" };
  }

  const arrows: ChessTacticalArrow[] = [];
  if (badge.isProtect && friendlyQ) {
    arrows.push({ fr: mv.tr, fc: mv.tc, tr: friendlyQ.r, tc: friendlyQ.c, opacity: 0.96, style: "protect" });
  } else {
    const attacks = getLegalSimpleMoves(afterBoard, moverColor).filter((m) => m.fr === mv.tr && m.fc === mv.tc && m.capture);
    const oppKing = findPiece(afterBoard, opp, "K");
    if (oppKing && isKingInCheck(afterBoard, opp)) {
      arrows.push({ fr: mv.tr, fc: mv.tc, tr: oppKing.r, tc: oppKing.c, opacity: 0.95, style: "red" });
    } else if (badge.code === "brilliant" || badge.code === "great" || attacks.length >= 2) {
      for (const m of attacks.slice(0, 3)) {
        arrows.push({ fr: m.fr, fc: m.fc, tr: m.tr, tc: m.tc, opacity: 0.9, style: "red" });
      }
    }
    if (badge.code === "blunder") {
      const counter = bestReplyScore(afterBoard, opp).move;
      if (counter) arrows.push({ fr: counter.fr, fc: counter.fc, tr: counter.tr, tc: counter.tc, opacity: 0.95, style: "red" });
    }
  }

  return { badge, evalScore: chosenScore, arrows };
}