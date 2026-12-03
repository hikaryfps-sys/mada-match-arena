import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export const listRoomsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: waiting } = await supabaseAdmin
      .from("rooms")
      .select("id, game_id, invite_code, is_public, statut, joueur1, joueur2, turn_seconds, created_at")
      .eq("statut", "attente")
      .eq("is_public", true)
      .order("created_at", { ascending: false })
      .limit(20);

    const { data: mine } = await supabaseAdmin
      .from("rooms")
      .select("id, game_id, invite_code, is_public, statut, joueur1, joueur2, tour_actuel, winner_id, end_reason, turn_seconds, updated_at")
      .or(`joueur1.eq.${context.userId},joueur2.eq.${context.userId}`)
      .order("updated_at", { ascending: false })
      .limit(15);

    const userIds = new Set<string>();
    const gameIds = new Set<string>();
    for (const r of [...(waiting ?? []), ...(mine ?? [])]) {
      userIds.add(r.joueur1);
      if (r.joueur2) userIds.add(r.joueur2);
      gameIds.add(r.game_id);
    }

    const { data: profiles } = userIds.size
      ? await supabaseAdmin.from("profiles").select("id, username, avatar_url").in("id", Array.from(userIds))
      : { data: [] };
    const { data: games } = gameIds.size
      ? await supabaseAdmin.from("games").select("id, slug, nom, icone, accent_color").in("id", Array.from(gameIds))
      : { data: [] };

    const profMap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p]));
    const gameMap = Object.fromEntries((games ?? []).map((g) => [g.id, g]));

    const decorate = <T extends { game_id: string; joueur1: string; joueur2: string | null }>(r: T) => ({
      ...r,
      game: gameMap[r.game_id] ?? null,
      player1Profile: profMap[r.joueur1] ?? { id: r.joueur1, username: "Joueur 1", avatar_url: null },
      player2Profile: r.joueur2 ? (profMap[r.joueur2] ?? { id: r.joueur2, username: "Joueur 2", avatar_url: null }) : null,
    });

    return {
      waiting: (waiting ?? []).map(decorate),
      mine: (mine ?? []).map(decorate),
    };
  });

export const createOrMatchRoomFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        gameId: z.string().uuid(),
        mode: z.enum(["matchmaking", "private", "public"]).default("matchmaking"),
        turnSeconds: z.number().int().min(15).max(90).default(30),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createInitialMultiplayerState } = await import("@/lib/match-finalize.server");

    const { data: game } = await supabaseAdmin
      .from("games")
      .select("id, slug, mode, actif")
      .eq("id", data.gameId)
      .eq("actif", true)
      .single();
    if (!game || game.mode !== "multiplayer") {
      throw new Error("Ce jeu ne propose pas de salons 1v1.");
    }

    if (data.mode === "matchmaking") {
      const { data: openRoom } = await supabaseAdmin
        .from("rooms")
        .select("id, joueur1, turn_seconds")
        .eq("game_id", game.id)
        .eq("statut", "attente")
        .eq("is_public", true)
        .neq("joueur1", context.userId)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (openRoom) {
        const initialState = createInitialMultiplayerState(game.slug, openRoom.joueur1, context.userId);
        const nowIso = new Date().toISOString();
        const deadline = new Date(Date.now() + openRoom.turn_seconds * 1000).toISOString();
        const { data: updated } = await supabaseAdmin
          .from("rooms")
          .update({
            joueur2: context.userId,
            statut: "en_cours",
            tour_actuel: openRoom.joueur1,
            etat_json: initialState,
            turn_deadline: deadline,
            player1_seen_at: nowIso,
            player2_seen_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", openRoom.id)
          .eq("statut", "attente")
          .is("joueur2", null)
          .select("id, invite_code")
          .maybeSingle();

        if (updated) {
          return { roomId: updated.id, inviteCode: updated.invite_code, matched: true };
        }
      }
    }

    const inviteCode = generateInviteCode();
    const { data: created, error } = await supabaseAdmin
      .from("rooms")
      .insert({
        game_id: game.id,
        invite_code: inviteCode,
        is_public: data.mode !== "private",
        statut: "attente",
        joueur1: context.userId,
        turn_seconds: data.turnSeconds,
      })
      .select("id, invite_code")
      .single();

    if (error || !created) throw new Error("Impossible de créer le salon.");
    return { roomId: created.id, inviteCode: created.invite_code, matched: false };
  });

export const joinRoomByCodeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        code: z.string().trim().min(4).max(12).optional(),
        roomId: z.string().uuid().optional(),
      })
      .refine((v) => Boolean(v.code || v.roomId), "Code ou salon requis")
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createInitialMultiplayerState } = await import("@/lib/match-finalize.server");

    let query = supabaseAdmin
      .from("rooms")
      .select("id, game_id, invite_code, statut, joueur1, joueur2, turn_seconds");
    query = data.roomId ? query.eq("id", data.roomId) : query.eq("invite_code", data.code!.toUpperCase());
    const { data: room } = await query.maybeSingle();

    if (!room) throw new Error("Salon introuvable. Vérifiez le code d'invitation.");
    if (room.joueur1 === context.userId) {
      if (room.statut === "attente") {
        throw new Error("Un même compte ne peut pas occuper les deux places du salon.");
      }
      return { roomId: room.id };
    }
    if (room.joueur2 === context.userId) {
      return { roomId: room.id };
    }
    if (room.statut !== "attente" || room.joueur2 !== null) {
      throw new Error("Ce salon est déjà complet ou terminé.");
    }

    const { data: game } = await supabaseAdmin.from("games").select("slug").eq("id", room.game_id).single();
    if (!game) throw new Error("Jeu introuvable.");

    const initialState = createInitialMultiplayerState(game.slug, room.joueur1, context.userId);
    const nowIso = new Date().toISOString();
    const deadline = new Date(Date.now() + room.turn_seconds * 1000).toISOString();

    const { data: updated, error } = await supabaseAdmin
      .from("rooms")
      .update({
        joueur2: context.userId,
        statut: "en_cours",
        tour_actuel: room.joueur1,
        etat_json: initialState,
        turn_deadline: deadline,
        player1_seen_at: nowIso,
        player2_seen_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", room.id)
      .eq("statut", "attente")
      .is("joueur2", null)
      .select("id")
      .maybeSingle();

    if (error || !updated) throw new Error("Impossible de rejoindre ce salon.");
    return { roomId: updated.id };
  });

export const getRoomDetailsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ roomId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { finalizeRoomMatch } = await import("@/lib/match-finalize.server");

    const { data: room } = await supabaseAdmin.from("rooms").select("*").eq("id", data.roomId).single();
    if (!room) throw new Error("Salon introuvable.");

    const isParticipant = room.joueur1 === context.userId || room.joueur2 === context.userId;
    if (!isParticipant && room.statut !== "attente") {
      throw new Error("Accès refusé à cette partie.");
    }

    // Server-authoritative timeout & 30s disconnection check while game is active
    let currentRoom = room;
    if (currentRoom.statut === "en_cours" && currentRoom.joueur2) {
      const nowMs = Date.now();
      const p1Last = new Date(currentRoom.player1_seen_at).getTime();
      const p2Last = currentRoom.player2_seen_at ? new Date(currentRoom.player2_seen_at).getTime() : nowMs;
      const deadlineMs = currentRoom.turn_deadline ? new Date(currentRoom.turn_deadline).getTime() : nowMs + 60000;

      let timedWinner: string | null = null;
      let reason: "deconnexion" | "temps_ecoule" | null = null;

      if (nowMs - p1Last > 30000 && nowMs - p2Last <= 30000) {
        timedWinner = currentRoom.joueur2;
        reason = "deconnexion";
      } else if (nowMs - p2Last > 30000 && nowMs - p1Last <= 30000) {
        timedWinner = currentRoom.joueur1;
        reason = "deconnexion";
      } else if (nowMs > deadlineMs && currentRoom.tour_actuel) {
        timedWinner = currentRoom.tour_actuel === currentRoom.joueur1 ? currentRoom.joueur2 : currentRoom.joueur1;
        reason = "temps_ecoule";
      }

      if (timedWinner && reason) {
        const { data: closed } = await supabaseAdmin
          .from("rooms")
          .update({
            statut: "terminee",
            winner_id: timedWinner,
            end_reason: reason,
            tour_actuel: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", currentRoom.id)
          .eq("statut", "en_cours")
          .select("*")
          .maybeSingle();

        if (closed) {
          currentRoom = closed;
          await finalizeRoomMatch({
            roomId: closed.id,
            gameId: closed.game_id,
            player1Id: closed.joueur1,
            player2Id: closed.joueur2!,
            winnerId: timedWinner,
            endReason: reason,
          });
        }
      }
    }

    const { data: game } = await supabaseAdmin
      .from("games")
      .select("id, slug, nom, icone, url_html, accent_color")
      .eq("id", currentRoom.game_id)
      .single();

    const ids = [currentRoom.joueur1, ...(currentRoom.joueur2 ? [currentRoom.joueur2] : [])];
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, username, avatar_url")
      .in("id", ids);
    const profMap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p]));

    const { count: movesCount } = await supabaseAdmin
      .from("moves")
      .select("id", { count: "exact", head: true })
      .eq("room_id", currentRoom.id);

    return {
      room: currentRoom,
      game,
      player1: profMap[currentRoom.joueur1] ?? { id: currentRoom.joueur1, username: "Joueur 1", avatar_url: null },
      player2: currentRoom.joueur2
        ? (profMap[currentRoom.joueur2] ?? { id: currentRoom.joueur2, username: "Joueur 2", avatar_url: null })
        : null,
      movesCount: movesCount ?? 0,
      serverNow: Date.now(),
    };
  });

export const sendRoomMoveFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        roomId: z.string().uuid(),
        intent: z.record(z.string(), z.unknown()),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { applyChessMove } = await import("@/lib/engines/chess.server");
    const { applyLudoIntent } = await import("@/lib/engines/ludo.server");
    const { applyDuneRushIntent } = await import("@/lib/engines/dune-rush.server");
    const { finalizeRoomMatch } = await import("@/lib/match-finalize.server");

    const { data: room } = await supabaseAdmin.from("rooms").select("*").eq("id", data.roomId).single();
    if (!room) throw new Error("Salon introuvable.");
    if (room.statut !== "en_cours" || !room.joueur2) throw new Error("La partie n'est pas en cours.");
    if (room.joueur1 !== context.userId && room.joueur2 !== context.userId) {
      throw new Error("Vous ne participez pas à cette partie.");
    }
    if (room.tour_actuel !== context.userId) {
      throw new Error("Ce n'est pas votre tour.");
    }

    const { data: game } = await supabaseAdmin.from("games").select("slug").eq("id", room.game_id).single();
    if (!game) throw new Error("Jeu introuvable.");

    let step: {
      nextState: unknown;
      nextTurn: string | null;
      finished: boolean;
      winnerId: string | null;
      endReason: "victoire" | "egalite" | null;
      moveRecord: Record<string, unknown>;
    };

    if (game.slug === "chess") {
      const parsed = z
        .object({
          from: z.string().min(2).max(2),
          to: z.string().min(2).max(2),
          promotion: z.enum(["q", "r", "b", "n"]).optional(),
        })
        .parse(data.intent);
      step = applyChessMove(room.etat_json as never, context.userId, parsed);
    } else if (game.slug === "ludo") {
      const parsed = z
        .discriminatedUnion("action", [
          z.object({ action: z.literal("roll") }),
          z.object({ action: z.literal("move"), tokenIndex: z.number().int().min(0).max(3) }),
        ])
        .parse(data.intent);
      step = applyLudoIntent(room.etat_json as never, room.tour_actuel, context.userId, parsed);
    } else if (game.slug === "dune-rush") {
      const parsed = z
        .object({
          action: z.literal("move"),
          row: z.number().int().min(0).max(6),
          col: z.number().int().min(0).max(6),
        })
        .parse(data.intent);
      step = applyDuneRushIntent(room.etat_json as never, room.tour_actuel, context.userId, parsed);
    } else {
      throw new Error("Moteur de règles non pris en charge.");
    }

    const { count } = await supabaseAdmin
      .from("moves")
      .select("id", { count: "exact", head: true })
      .eq("room_id", room.id);
    const nextNumero = (count ?? 0) + 1;

    await supabaseAdmin.from("moves").insert({
      room_id: room.id,
      joueur: context.userId,
      coup_json: step.moveRecord as NonNullable<Json>,
      numero: nextNumero,
    });

    const nowIso = new Date().toISOString();
    const deadline = step.finished ? null : new Date(Date.now() + room.turn_seconds * 1000).toISOString();

    const updatePayload: Database["public"]["Tables"]["rooms"]["Update"] = {
      etat_json: step.nextState as NonNullable<Json>,
      tour_actuel: step.nextTurn,
      statut: step.finished ? "terminee" : "en_cours",
      winner_id: step.winnerId,
      end_reason: step.endReason,
      turn_deadline: deadline,
      draw_offered_by: null,
      updated_at: nowIso,
    };
    if (room.joueur1 === context.userId) updatePayload.player1_seen_at = nowIso;
    else updatePayload.player2_seen_at = nowIso;

    const { data: updatedRoom, error } = await supabaseAdmin
      .from("rooms")
      .update(updatePayload)
      .eq("id", room.id)
      .select("*")
      .single();

    if (error || !updatedRoom) throw new Error("Erreur lors de l'enregistrement du coup.");

    if (step.finished && step.endReason) {
      await finalizeRoomMatch({
        roomId: room.id,
        gameId: room.game_id,
        player1Id: room.joueur1,
        player2Id: room.joueur2,
        winnerId: step.winnerId,
        endReason: step.endReason,
      });
    }

    return { room: updatedRoom, ok: true };
  });

export const roomControlFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        roomId: z.string().uuid(),
        action: z.enum(["heartbeat", "resign", "offer_draw", "accept_draw", "cancel_waiting"]),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { finalizeRoomMatch } = await import("@/lib/match-finalize.server");

    const { data: room } = await supabaseAdmin.from("rooms").select("*").eq("id", data.roomId).single();
    if (!room) throw new Error("Salon introuvable.");
    if (room.joueur1 !== context.userId && room.joueur2 !== context.userId) {
      throw new Error("Action non autorisée.");
    }

    const nowIso = new Date().toISOString();
    const opponentId = room.joueur1 === context.userId ? room.joueur2 : room.joueur1;

    if (data.action === "cancel_waiting") {
      if (room.statut !== "attente" || room.joueur1 !== context.userId) {
        throw new Error("Impossible d'annuler ce salon.");
      }
      await supabaseAdmin.from("rooms").delete().eq("id", room.id).eq("statut", "attente");
      return { ok: true };
    }

    if (data.action === "heartbeat") {
      const patch =
        room.joueur1 === context.userId ? { player1_seen_at: nowIso } : { player2_seen_at: nowIso };
      await supabaseAdmin.from("rooms").update(patch).eq("id", room.id);
      return { ok: true };
    }

    if (room.statut !== "en_cours" || !room.joueur2 || !opponentId) {
      throw new Error("La partie n'est pas active.");
    }

    if (data.action === "resign") {
      await supabaseAdmin
        .from("rooms")
        .update({
          statut: "terminee",
          winner_id: opponentId,
          end_reason: "abandon",
          tour_actuel: null,
          updated_at: nowIso,
        })
        .eq("id", room.id);
      await finalizeRoomMatch({
        roomId: room.id,
        gameId: room.game_id,
        player1Id: room.joueur1,
        player2Id: room.joueur2,
        winnerId: opponentId,
        endReason: "abandon",
      });
      return { ok: true };
    }

    if (data.action === "offer_draw") {
      await supabaseAdmin
        .from("rooms")
        .update({ draw_offered_by: context.userId, updated_at: nowIso })
        .eq("id", room.id);
      return { ok: true };
    }

    if (data.action === "accept_draw") {
      if (!room.draw_offered_by || room.draw_offered_by === context.userId) {
        throw new Error("Aucune proposition d'égalité de l'adversaire.");
      }
      await supabaseAdmin
        .from("rooms")
        .update({
          statut: "terminee",
          winner_id: null,
          end_reason: "egalite",
          tour_actuel: null,
          draw_offered_by: null,
          updated_at: nowIso,
        })
        .eq("id", room.id);
      await finalizeRoomMatch({
        roomId: room.id,
        gameId: room.game_id,
        player1Id: room.joueur1,
        player2Id: room.joueur2,
        winnerId: null,
        endReason: "egalite",
      });
      return { ok: true };
    }

    return { ok: true };
  });