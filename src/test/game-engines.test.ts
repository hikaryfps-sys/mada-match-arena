import { describe, expect, it } from "vitest";
import { applyChessMove, createInitialChessState } from "@/lib/engines/chess.server";
import { applyLudoIntent, createInitialLudoState, LUDO_FINISH_STEP } from "@/lib/engines/ludo.server";
import { applyDuneRushIntent, createInitialDuneRushState } from "@/lib/engines/dune-rush.server";
import { generateMathsQuestions, gradeMathsSession, spinChouReny } from "@/lib/engines/solo.server";
import {
  MIN_DEPOSIT_AR,
  MIN_WITHDRAWAL_AR,
  DUNE_RUSH_PIECE_BONUS_AR,
  calculateWinPayout,
  calculateDuneRushPieceBonus,
  getGameEconomyRule,
} from "@/lib/economy";

describe("Échecs — moteur serveur chess.js", () => {
  it("valide un coup légal et refuse un coup illégal ou hors tour", () => {
    const init = createInitialChessState("p1", "p2");
    expect(init.legalMoves.length).toBe(20);
    const step1 = applyChessMove(init, "p1", { from: "e2", to: "e4" });
    expect(step1.nextTurn).toBe("p2");
    expect(step1.finished).toBe(false);
    expect(step1.nextState.lastMove?.san).toBe("e4");
    expect(step1.nextState.lastMove?.badge.code).toBeDefined();
    expect(step1.nextState.legalMoves.length).toBe(20);
    expect(step1.nextState.history).toHaveLength(1);

    expect(() => applyChessMove(step1.nextState, "p1", { from: "d2", to: "d4" })).toThrow();
    expect(() => applyChessMove(step1.nextState, "p2", { from: "e7", to: "e1" })).toThrow();
  });

  it("détecte un échec et mat (Mat du Lion)", () => {
    let state = createInitialChessState("p1", "p2");
    state = applyChessMove(state, "p1", { from: "f2", to: "f3" }).nextState;
    state = applyChessMove(state, "p2", { from: "e7", to: "e5" }).nextState;
    state = applyChessMove(state, "p1", { from: "g2", to: "g4" }).nextState;
    const mate = applyChessMove(state, "p2", { from: "d8", to: "h4" });
    expect(mate.finished).toBe(true);
    expect(mate.winnerId).toBe("p2");
    expect(mate.endReason).toBe("victoire");
    expect(mate.nextState.lastMove?.badge.code).toBe("brilliant");
    expect(mate.nextState.legalMoves).toHaveLength(0);
  });
});

describe("Ludo — moteur serveur", () => {
  it("exige un 6 pour sortir un pion, gère les captures et protège les cases sûres", () => {
    const init = createInitialLudoState("p1", "p2");
    const r3 = applyLudoIntent(init, "p1", "p1", { action: "roll" }, 3);
    expect(r3.nextTurn).toBe("p2"); // aucun pion sorti -> passe le tour

    const r6 = applyLudoIntent(init, "p1", "p1", { action: "roll" }, 6);
    expect(r6.nextState.phase).toBe("move");
    expect(r6.nextState.movableTokens).toEqual([0, 1, 2, 3]);

    const exit = applyLudoIntent(r6.nextState, "p1", "p1", { action: "move", tokenIndex: 0 });
    expect(exit.nextState.tokens["p1"]?.[0]).toBe(0);
    expect(exit.nextTurn).toBe("p1"); // bonus tour après un 6

    // Capture sur case non sûre (case absolue 27 = p1 progress 27, p2 progress 1)
    const duelState = {
      ...init,
      tokens: {
        p1: [25, -1, -1, -1] as [number, number, number, number],
        p2: [1, -1, -1, -1] as [number, number, number, number],
      },
      phase: "move" as const,
      dice: 2,
      movableTokens: [0],
    };
    const cap = applyLudoIntent(duelState, "p1", "p1", { action: "move", tokenIndex: 0 });
    expect(cap.nextState.tokens["p2"]?.[0]).toBe(-1); // capturé !
    expect(cap.nextTurn).toBe("p1"); // tour bonus après capture

    // Case sûre (case absolue 26 = départ p2 -> p1 progress 26, p2 progress 0) : pas de capture
    const safeState = {
      ...init,
      tokens: {
        p1: [24, -1, -1, -1] as [number, number, number, number],
        p2: [0, -1, -1, -1] as [number, number, number, number],
      },
      phase: "move" as const,
      dice: 2,
      movableTokens: [0],
    };
    const safeMove = applyLudoIntent(safeState, "p1", "p1", { action: "move", tokenIndex: 0 });
    expect(safeMove.nextState.tokens["p2"]?.[0]).toBe(0); // protégé !
  });

  it("déclare la victoire dès que les 4 pions atteignent la maison", () => {
    const almost = {
      ...createInitialLudoState("p1", "p2"),
      tokens: {
        p1: [LUDO_FINISH_STEP, LUDO_FINISH_STEP, LUDO_FINISH_STEP, 54] as [number, number, number, number],
        p2: [-1, -1, -1, -1] as [number, number, number, number],
      },
      phase: "move" as const,
      dice: 2,
      movableTokens: [3],
    };
    const win = applyLudoIntent(almost, "p1", "p1", { action: "move", tokenIndex: 3 });
    expect(win.finished).toBe(true);
    expect(win.winnerId).toBe("p1");
  });

  it("gère une partie Ludo à 4 joueurs avec rotation des tours et captures", () => {
    const init4 = createInitialLudoState(["p1", "p2", "p3", "p4"]);
    expect(init4.players).toEqual(["p1", "p2", "p3", "p4"]);
    expect(init4.offsets).toEqual({ p1: 0, p2: 13, p3: 26, p4: 39 });

    const r1 = applyLudoIntent(init4, "p1", "p1", { action: "roll" }, 2);
    expect(r1.nextTurn).toBe("p2");
    const r2 = applyLudoIntent(r1.nextState, "p2", "p2", { action: "roll" }, 2);
    expect(r2.nextTurn).toBe("p3");
    const r3 = applyLudoIntent(r2.nextState, "p3", "p3", { action: "roll" }, 2);
    expect(r3.nextTurn).toBe("p4");
    const r4 = applyLudoIntent(r3.nextState, "p4", "p4", { action: "roll" }, 2);
    expect(r4.nextTurn).toBe("p1");
  });
});

describe("Dune Rush — moteur serveur 7x7", () => {
  it("autorise 1 ou 2 cases, bloque les rochers et termine à 10 points", () => {
    const init = createInitialDuneRushState("p1", "p2");
    // Distance 3 interdite
    expect(() => applyDuneRushIntent(init, "p1", "p1", { action: "move", row: 0, col: 3 })).toThrow();
    // Rocher (1,2) interdit
    expect(() => applyDuneRushIntent(init, "p1", "p1", { action: "move", row: 1, col: 2 })).toThrow();

    const m1 = applyDuneRushIntent(init, "p1", "p1", { action: "move", row: 1, col: 1 });
    expect(m1.nextState.positions["p1"]).toEqual({ row: 1, col: 1 });
    expect(m1.nextTurn).toBe("p2");

    const nearWin = {
      ...init,
      positions: { p1: { row: 3, col: 2 }, p2: { row: 6, col: 6 } },
      scores: { p1: 8, p2: 3 },
    };
    // Collecte du cristal central (3,3) qui vaut +2 -> atteint 10 points !
    const victory = applyDuneRushIntent(nearWin, "p1", "p1", { action: "move", row: 3, col: 3 });
    expect(victory.finished).toBe(true);
    expect(victory.winnerId).toBe("p1");
    expect(victory.nextState.scores["p1"]).toBe(10);
    expect(victory.nextState.piecesCollected["p1"]).toBe(1);
    expect(victory.nextState.earnedAr["p1"]).toBe(2);
    expect(victory.moveRecord["bonusAr"]).toBe(2);
  });
});

describe("Règles financières Bride vola", () => {
  it("impose dépôt min 1000 Ar, retrait min 2000 Ar et gains Ludo / Échecs / Dune Rush", () => {
    expect(MIN_DEPOSIT_AR).toBe(1000);
    expect(MIN_WITHDRAWAL_AR).toBe(2000);
    expect(DUNE_RUSH_PIECE_BONUS_AR).toBe(2);

    const ludo = getGameEconomyRule("ludo");
    expect(ludo.minStake).toBe(500);
    expect(ludo.maxPlayers).toBe(4);
    expect(calculateWinPayout("ludo", 500)).toBe(1500);

    const chess = getGameEconomyRule("chess");
    expect(chess.minStake).toBe(500);
    expect(chess.maxPlayers).toBe(2);
    expect(calculateWinPayout("chess", 500)).toBe(1000);

    const dune = getGameEconomyRule("dune-rush");
    expect(dune.minStake).toBe(200);
    expect(dune.pieceBonusAr).toBe(2);
    expect(calculateDuneRushPieceBonus(5)).toBe(10);
  });
});

describe("Jeux solo serveur — Maths Sprint & Machine Chou Reny", () => {
  it("calcule le score Maths uniquement côté serveur", () => {
    const qs = generateMathsQuestions(10);
    expect(qs).toHaveLength(10);
    const answers = Object.fromEntries(qs.map((q) => [String(q.id), q.answer]));
    const graded = gradeMathsSession(qs, answers, 15000);
    expect(graded.correctCount).toBe(10);
    expect(graded.score).toBe(1000 + (60 - 15) * 2);
  });

  it("tire 3 rouleaux et calcule le gain côté serveur pour Machine Chou Reny", () => {
    const res = spinChouReny(500);
    expect(res.reels).toHaveLength(3);
    expect(res.icons).toHaveLength(3);
    expect(res.payout).toBe(Math.round(500 * res.multiplier));
  });
});