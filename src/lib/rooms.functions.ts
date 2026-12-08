import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { calculateWinPayout, getGameEconomyRule } from "@/lib/economy";
import { canPlayGame } from "@/lib/game-availability";
import { prioritizeWaitingRooms, roomSeats, isRoomJoinConflict } from "@/lib/matchmaking";

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function getRoomPlayerIds(room: { joueur1: string; joueur2: string | null; player_ids?: string[] | null }): string[] {
  if (Array.isArray(room.player_ids) && room.player_ids.length > 0) return room.player_ids;
  return [room.joueur1, ...(room.joueur2 ? [room.joueur2] : [])];
}

export const listRoomsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: waiting } = await supabaseAdmin
      .from("rooms")
      .select("id, game_id, invite_code, is_public, statut, joueur1, joueur2, player_ids, max_players, stake, turn_seconds, created_at")
      .eq("statut", "attente")
      .eq("is_public", true)
      .order("created_at", { ascending: false })
      .limit(20);

    const { data: mine } = await supabaseAdmin
      .from("rooms")
      .select("id, game_id, invite_code, is_public, statut, joueur1, joueur2, player_ids, max_players, stake, tour_actuel, winner_id, end_reason, turn_seconds, updated_at")
      .or(`joueur1.eq.${context.userId},joueur2.eq.${context.userId},player_ids.cs.{${context.userId}}`)
      .order("updated_at", { ascending: false })
      .limit(15);

    const userIds = new Set<string>();
    const gameIds = new Set<string>();
    for (const r of [...(waiting ?? []), ...(mine ?? [])]) {
      for (const pid of getRoomPlayerIds(r)) userIds.add(pid);
      gameIds.add(r.game_id);
    }

    const { data: profiles } = userIds.size
      ? await supabaseAdmin.from("profiles").select("id, username, avatar_url").in("id", Array.from(userIds))
      : { data: [] };
    const { data: games } = gameIds.size
      ? await supabaseAdmin
          .from("games")
          .select("id, slug, nom, icone, accent_color, min_stake, max_players, win_reward_label")
          .in("id", Array.from(gameIds))
      : { data: [] };

    const profMap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p]));
    const gameMap = Object.fromEntries((games ?? []).map((g) => [g.id, g]));

    const decorate = <T extends { game_id: string; joueur1: string; joueur2: string | null; player_ids?: string[] }>(r: T) => {
      const pids = getRoomPlayerIds(r);
      return {
        ...r,
        player_ids: pids,
        game: gameMap[r.game_id] ?? null,
        player1Profile: profMap[r.joueur1] ?? { id: r.joueur1, username: "Joueur 1", avatar_url: null },
        player2Profile: r.joueur2 ? (profMap[r.joueur2] ?? { id: r.joueur2, username: "Joueur 2", avatar_url: null }) : null,
        playerProfiles: pids.map((pid, idx) => profMap[pid] ?? { id: pid, username: `Joueur ${idx + 1}`, avatar_url: null }),
      };
    };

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
        stake: z.number().int().min(0).max(5000000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createInitialMultiplayerState } = await import("@/lib/match-finalize.server");

    const { data: game } = await supabaseAdmin
      .from("games")
      .select("id, slug, mode, actif, min_stake, max_players, temporarily_unavailable")
      .eq("id", data.gameId)
      .eq("actif", true)
      .single();
    if (!game || game.mode !== "multiplayer") {
      throw new Error("Ce jeu ne propose pas de salons 1v1.");
    }
    if (!canPlayGame(game)) throw new Error("Jeu temporairement indisponible.");

    const rule = getGameEconomyRule(game.slug);
    const minStake = Math.max(rule.minStake, game.min_stake ?? 0);
    const stake = data.stake ?? minStake;
    if (stake < minStake) {
      throw new Error(`Mise minimum pour ce jeu : ${minStake} Ar.`);
    }

    if (data.mode === "matchmaking") {
      const { data: candidates, error: searchError } = await context.supabase.from("rooms").select("*")
        .eq("game_id", game.id).eq("statut", "attente").eq("is_public", true)
        .eq("stake", stake).order("created_at");
      if (searchError) throw new Error("Impossible de rechercher les parties en attente.");
      for (const openRoom of prioritizeWaitingRooms(candidates ?? [], context.userId)) {
        const ids = roomSeats(openRoom);
        if (ids.includes(context.userId)) return { roomId: openRoom.id, inviteCode: openRoom.invite_code, matched: false };
        const { data: joined, error } = await supabaseAdmin.rpc("join_staked_room", {
          p_user: context.userId, p_room: openRoom.id, p_expected: ids,
          p_state: createInitialMultiplayerState(game.slug, [...ids, context.userId]),
        });
        if (error) {
          if (isRoomJoinConflict(error.message)) continue;
          throw new Error(error.message);
        }
        if (joined) return { roomId: joined.id, inviteCode: joined.invite_code, matched: joined.statut === "en_cours" };
      }
    }
    const inviteCode = generateInviteCode();
    const { data: created, error } = await supabaseAdmin.rpc("create_staked_room", {
      p_user: context.userId, p_game: game.id, p_code: inviteCode, p_stake: stake,
      p_public: data.mode !== "private", p_seconds: 30, // Legacy field only; the database clears all deadlines.
      p_payout: calculateWinPayout(game.slug, stake),
    });
    if (error || !created) throw new Error(error?.message ?? "Impossible de créer le salon.");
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
      .select("id, game_id, invite_code, statut, joueur1, joueur2, player_ids, max_players, stake, turn_seconds, player_seen_at");
    if (data.roomId) query = query.eq("id", data.roomId);
    else if (data.code) query = query.eq("invite_code", data.code.toUpperCase());
    else throw new Error("Code requis.");
    const { data: room } = await query.maybeSingle();
    if (!room) throw new Error("Salon introuvable.");
    const ids = getRoomPlayerIds(room);
    if (ids.includes(context.userId)) return { roomId: room.id };
    const { data: game } = await context.supabase.from("games").select("slug, actif, temporarily_unavailable").eq("id", room.game_id).single();
    if (!game) throw new Error("Jeu introuvable.");
    if (!canPlayGame(game)) throw new Error("Jeu temporairement indisponible.");
    const { data: joined, error } = await supabaseAdmin.rpc("join_staked_room", {
      p_user: context.userId, p_room: room.id, p_expected: ids,
      p_state: createInitialMultiplayerState(game.slug, [...ids, context.userId]),
    });
    if (error || !joined) throw new Error(error?.message ?? "Impossible de rejoindre ce salon.");
    return { roomId: joined.id };
  });

export const getRoomDetailsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ roomId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: room } = await supabaseAdmin.from("rooms").select("*").eq("id", data.roomId).single();
    if (!room) throw new Error("Salon introuvable.");

    const seated = getRoomPlayerIds(room);
    const isParticipant = seated.includes(context.userId);
    if (!isParticipant && room.statut !== "attente") {
      throw new Error("Accès refusé à cette partie.");
    }

    const currentRoom = room;

    const { data: game } = await supabaseAdmin
      .from("games")
      .select("id, slug, nom, icone, url_html, accent_color, min_stake, max_players, win_reward_label")
      .eq("id", currentRoom.game_id)
      .single();

    const ids = getRoomPlayerIds(currentRoom);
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
      players: ids.map((pid, idx) => profMap[pid] ?? { id: pid, username: `Joueur ${idx + 1}`, avatar_url: null }),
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

    const { data: room } = await supabaseAdmin.from("rooms").select("*").eq("id", data.roomId).single();
    if (!room) throw new Error("Salon introuvable.");
    const seated = getRoomPlayerIds(room);
    if (room.statut !== "en_cours" || seated.length < 2) throw new Error("La partie n'est pas en cours.");
    if (!seated.includes(context.userId)) {
      throw new Error("Vous ne participez pas à cette partie.");
    }
    if (room.tour_actuel !== context.userId) {
      throw new Error("Ce n'est pas votre tour.");
    }

    const { data: game } = await supabaseAdmin.from("games").select("slug, actif, temporarily_unavailable").eq("id", room.game_id).single();
    if (!game) throw new Error("Jeu introuvable.");
    if (!canPlayGame(game)) throw new Error("Jeu temporairement indisponible.");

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

    const { data: updatedRoom, error } = await supabaseAdmin.rpc("commit_room_payload", {
      p_user: context.userId, p_room: room.id, p_expected: room.etat_json,
      p_step: step as unknown as Json,
    });
    if (error || !updatedRoom) throw new Error(error?.message ?? "Impossible d'enregistrer le coup.");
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
    const { error } = await supabaseAdmin.rpc("control_staked_room", {
      p_user: context.userId, p_room: data.roomId, p_action: data.action,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
