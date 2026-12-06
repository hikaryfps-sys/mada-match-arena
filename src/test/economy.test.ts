import { describe, expect, it } from "vitest";
import { calculateWinPayout, getGameEconomyRule } from "@/lib/economy";
import { depositAmountSchema, withdrawalAmountSchema } from "@/lib/wallet-validation";
import { applyLudoIntent, createInitialLudoState } from "@/lib/engines/ludo.server";
import { applyDuneRushIntent, createInitialDuneRushState } from "@/lib/engines/dune-rush.server";

describe("Règles de mise et portefeuille", () => {
  it("refuse 999 Ar de dépôt et accepte exactement 1000 Ar", () => {
    expect(depositAmountSchema.safeParse(999).success).toBe(false);
    expect(depositAmountSchema.parse(1000)).toBe(1000);
  });
  it("refuse 1999 Ar de retrait et accepte exactement 2000 Ar", () => {
    expect(withdrawalAmountSchema.safeParse(1999).success).toBe(false);
    expect(withdrawalAmountSchema.parse(2000)).toBe(2000);
  });
  it("Ludo : quatre joueurs, mise min 500 Ar, gain 1500 Ar et proportionnel", () => {
    expect(getGameEconomyRule("ludo").minStake).toBe(500);
    expect(getGameEconomyRule("ludo").maxPlayers).toBe(4);
    expect(calculateWinPayout("ludo", 500)).toBe(1500);
    expect(calculateWinPayout("ludo", 1000)).toBe(3000);
  });
  it("Échecs : mise min 500 Ar, gain 1000 Ar et proportionnel", () => {
    expect(getGameEconomyRule("chess").minStake).toBe(500);
    expect(calculateWinPayout("chess", 500)).toBe(1000);
    expect(calculateWinPayout("chess", 1000)).toBe(2000);
  });
  it("Dune Rush : mise min 200 Ar et pot des deux mises au vainqueur", () => {
    expect(getGameEconomyRule("dune-rush").minStake).toBe(200);
    expect(calculateWinPayout("dune-rush", 200)).toBe(400);
    expect(calculateWinPayout("dune-rush", 400)).toBe(800);
  });
  it("chaque pièce Dune Rush rapporte 2 Ar même si elle vaut deux points", () => {
    const state = createInitialDuneRushState("a", "b");
    state.positions["a"] = { row: 3, col: 2 };
    const step = applyDuneRushIntent(state, "a", "a", { action: "move", row: 3, col: 3 });
    expect(step.nextState.scores["a"]).toBe(2);
    expect(step.nextState.earnedAr["a"]).toBe(2);
    expect(step.moveRecord["bonusAr"]).toBe(2);
  });
  it("Ludo : les tours sautent les joueurs qui ont abandonné", () => {
    const state = createInitialLudoState(["a", "b", "c", "d"]);
    state.eliminated = ["b"];
    expect(applyLudoIntent(state, "a", "a", { action: "roll" }, 2).nextTurn).toBe("c");
    expect(() => applyLudoIntent(state, "b", "b", { action: "roll" }, 6)).toThrow();
  });
});