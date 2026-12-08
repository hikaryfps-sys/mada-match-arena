import { describe, expect, it } from "vitest";
import { prioritizeWaitingRooms, isRoomJoinConflict } from "@/lib/matchmaking";
const room = (id: string, players: string[]) => ({ id, joueur1: players[0] ?? "host", joueur2: players[1] ?? null, player_ids: players, max_players: 4 });
describe("Matchmaking des salons en attente", () => {
  it("rejoint un salon Ludo existant sans attendre quatre humains", () => {
    expect(prioritizeWaitingRooms([room("one", ["a"]), room("three", ["a", "b", "c"])], "new").map(r => r.id)).toEqual(["three", "one"]);
  });
  it("reprend sa place existante au lieu de payer une seconde mise", () => {
    expect(prioritizeWaitingRooms([room("other", ["a", "b", "c"]), room("mine", ["me"])], "me")[0]?.id).toBe("mine");
  });
  it("exclut les salons complets", () => {
    expect(prioritizeWaitingRooms([room("full", ["a", "b", "c", "d"])], "me")).toEqual([]);
  });
  it("réessaie les conflits de places mais jamais un solde insuffisant", () => {
    expect(isRoomJoinConflict("Salon complet.")).toBe(true);
    expect(isRoomJoinConflict("Le salon a changé, réessayez.")).toBe(true);
    expect(isRoomJoinConflict("Solde insuffisant pour cette mise.")).toBe(false);
  });
});