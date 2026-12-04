import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { getGameEconomyRule } from "@/lib/economy";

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

async function debitStakeOrThrow(
  supabaseAdmin: Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"],
  userId: string,
  stake: number,
  reference: string,
) {
  if (stake <= 0) return;
  const { data: profile } = await supabaseAdmin.from("profiles").select("balance").eq("id", userId).single();
  if (!profile || profile.balance < stake) {
    throw new Error(`Solde insuffisant (mise requise : ${stake} Ar). Effectuez un dépôt dans votre Portefeuille.`);
  }
  const { data: debited } = await supabaseAdmin
    .from("profiles")
    .update({ balance: profile.balance - stake })
    .eq("id", userId)
    .gte("balance", stake)
    .select("balance")
    .maybeSingle();
  if (!debited) {
    throw new Error(`Solde insuffisant (mise requise : ${stake} Ar).`);
  }
  await supabaseAdmin.from("transactions").insert({
    user_id: userId,
    type: "mise",
    provider: "jeu",
    amount: stake,
    reference,
    statut: "valide",
  });
}

async function refundStake(
  supabaseAdmin: Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"],
  userId: string,
  stake: number,
  reference: string,
) {
  if (stake <= 0) return;
  const { data: profile } = await supabaseAdmin.from("profiles").select("balance").eq("id", userId).single();
  if (!profile) return;
  await supabaseAdmin.from("profiles").update({ balance: profile.balance + stake }).eq("id", userId);
  await supabaseAdmin.from("transactions").insert({
    user_id: userId,
    type: "gain",
    provider: "jeu",
    amount: stake,
    reference,
    statut: "valide",
  });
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
        turnSeconds: z.number().int().min(15).max(90).default(30),
        stake: z.number().int().min(0).max(5000000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createInitialMultiplayerState } = await import("@/lib/match-finalize.server");

    const { data: game } = await supabaseAdmin
      .from("games")
      .select("id, slug, mode, actif, min_stake, max_players")
      .eq("id", data.gameId)
      .eq("actif", true)
      .single();
    if (!game || game.mode !== "multiplayer") {
      throw new Error("Ce jeu ne propose pas de salons 1v1.");
    }

    const rule = getGameEconomyRule(game.slug);
    const minStake = Math.max(rule.minStake, game.min_stake ?? 0);
    const maxPlayers = Math.max(rule.maxPlayers, game.max_players ?? 2);
    const stake = data.stake ?? minStake;
    if (stake < minStake) {
      throw new Error(`Mise minimum pour ce jeu : ${minStake} Ar.`);
    }

    if (data.mode === "matchmaking") {
      const { data: candidates } = await supabaseAdmin
        .from("rooms")
        .select("id, invite_code, joueur1, joueur2, player_ids, max_players, stake, turn_seconds, player_seen_at")
        .eq("game_id", game.id)
        .eq("statut", "attente")
        .eq("is_public", true)
        .eq("stake", stake)
        .order("created_at", { ascending: true })
        .limit(10);

      const openRoom = (candidates ?? []).find((r) => {
        const pids = getRoomPlayerIds(r);
        return !pids.includes(context.userId) && pids.length < (r.max_players || maxPlayers);
      });

      if (openRoom) {
        const prevPlayers = getRoomPlayerIds(openRoom);
        const nextPlayers = [...prevPlayers, context.userId];
        const targetCount = openRoom.max_players || maxPlayers;
        const startsNow = nextPlayers.length >= targetCount;
        const nowIso = new Date().toISOString();
        const seenMap = {
          ...((openRoom.player_seen_at as Record<string, string> | null) ?? {}),
          [context.userId]: nowIso,
        };

        await debitStakeOrThrow(supabaseAdmin, context.userId, stake, `MISE-${openRoom.invite_code}`);

        const patch: Database["public"]["Tables"]["rooms"]["Update"] = {
          joueur2: openRoom.joueur2 ?? context.userId,
          player_ids: nextPlayers,
          player_seen_at: seenMap,
          updated_at: nowIso,
        };
        if (startsNow) {
          for (const pid of nextPlayers) seenMap[pid] = nowIso;
          patch.statut = "en_cours";
          patch.tour_actuel = nextPlayers[0] ?? openRoom.joueur1;
          patch.etat_json = createInitialMultiplayerState(game.slug, nextPlayers);
          patch.turn_deadline = new Date(Date.now() + openRoom.turn_seconds * 1000).toISOString();
          patch.player1_seen_at = nowIso;
          patch.player2_seen_at = nowIso;
          patch.player_seen_at = seenMap;
        }

        const { data: updated } = await supabaseAdmin
          .from("rooms")
          .update(patch)
          .eq("id", openRoom.id)
          .eq("statut", "attente")
          .select("id, invite_code")
          .maybeSingle();

        if (updated) {
          return { roomId: updated.id, inviteCode: updated.invite_code, matched: startsNow };
        }
        await refundStake(supabaseAdmin, context.userId, stake, `REMB-${openRoom.invite_code}`);
      }
    }

    const inviteCode = generateInviteCode();
    await debitStakeOrThrow(supabaseAdmin, context.userId, stake, `MISE-${inviteCode}`);
    const nowIso = new Date().toISOString();
    const { data: created, error } = await supabaseAdmin
      .from("rooms")
      .insert({
        game_id: game.id,
        invite_code: inviteCode,
        is_public: data.mode !== "private",
        statut: "attente",
        joueur1: context.userId,
        player_ids: [context.userId],
        max_players: maxPlayers,
        stake,
        player_seen_at: { [context.userId]: nowIso },
        turn_seconds: data.turnSeconds,
      })
      .select("id, invite_code")
      .single();

    if (error || !created) {
      await refundStake(supabaseAdmin, context.userId, stake, `REMB-${inviteCode}`);
      throw new Error("Impossible de créer le salon.");
    }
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
    query = data.roomId ? query.eq("id", data.roomId) : query.eq("invite_code", data.code!.toUpperCase());
    const { data: room } = await query.maybeSingle();

    if (!room) throw new Error("Salon introuvable. Vérifiez le code d'invitation.");
    const seated = getRoomPlayerIds(room);
    if (seated.includes(context.userId)) {
      if (room.statut === "attente") {
        throw new Error("Un même compte ne peut pas occuper les deux places du salon.");
      }
      return { roomId: room.id };
    }
    const maxPlayers = room.max_players || 2;
    if (room.statut !== "attente" || seated.length >= maxPlayers) {
      throw new Error("Ce salon est déjà complet ou terminé.");
    }

    const { data: game } = await supabaseAdmin.from("games").select("slug").eq("id", room.game_id).single();
    if (!game) throw new Error("Jeu introuvable.");

    await debitStakeOrThrow(supabaseAdmin, context.userId, room.stake ?? 0, `MISE-${room.invite_code}`);

    const nextPlayers = [...seated, context.userId];
    const startsNow = nextPlayers.length >= maxPlayers;
    const nowIso = new Date().toISOString();
    const seenMap = {
      ...((room.player_seen_at as Record<string, string> | null) ?? {}),
      [context.userId]: nowIso,
    };
    const patch: Database["public"]["Tables"]["rooms"]["Update"] = {
      joueur2: room.joueur2 ?? context.userId,
      player_ids: nextPlayers,
      player_seen_at: seenMap,
      updated_at: nowIso,
    };
    if (startsNow) {
      for (const pid of nextPlayers) seenMap[pid] = nowIso;
      patch.statut = "en_cours";
      patch.tour_actuel = nextPlayers[0] ?? room.joueur1;
      patch.etat_json = createInitialMultiplayerState(game.slug, nextPlayers);
      patch.turn_deadline = new Date(Date.now() + room.turn_seconds * 1000).toISOString();
      patch.player1_seen_at = nowIso;
      patch.player2_seen_at = nowIso;
      patch.player_seen_at = seenMap;
    }

    const { data: updated, error } = await supabaseAdmin
      .from("rooms")
      .update(patch)
      .eq("id", room.id)
      .eq("statut", "attente")
      .select("id")
      .maybeSingle();

    if (error || !updated) {
      await refundStake(supabaseAdmin, context.userId, room.stake ?? 0, `REMB-${room.invite_code}`);
      throw new Error("Impossible de rejoindre ce salon.");
    }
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

    const seated = getRoomPlayerIds(room);
    const isParticipant = seated.includes(context.userId);
    if (!isParticipant && room.statut !== "attente") {
      throw new Error("Accès refusé à cette partie.");
    }

    // Server-authoritative timeout & 30s disconnection check while 2-player game is active
    let currentRoom = room;
    if (currentRoom.statut === "en_cours" && currentRoom.joueur2 && (currentRoom.max_players ?? 2) === 2) {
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
            stake: closed.stake,
            player1Id: closed.joueur1,
            player2Id: closed.joueur2,
            playerIds: getRoomPlayerIds(closed),
            winnerId: timedWinner,
            endReason: reason,
          });
        }
      }
    }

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
    const { finalizeRoomMatch } = await import("@/lib/match-finalize.server");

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
    const nextSeen = {
      ...((room.player_seen_at as Record<string, string> | null) ?? {}),
      [context.userId]: nowIso,
    };

    const updatePayload: Database["public"]["Tables"]["rooms"]["Update"] = {
      etat_json: step.nextState as NonNullable<Json>,
      tour_actuel: step.nextTurn,
      statut: step.finished ? "terminee" : "en_cours",
      winner_id: step.winnerId,
      end_reason: step.endReason,
      turn_deadline: deadline,
      draw_offered_by: null,
      player_seen_at: nextSeen,
      updated_at: nowIso,
    };
    if (room.joueur1 === context.userId) updatePayload.player1_seen_at = nowIso;
    else if (room.joueur2 === context.userId) updatePayload.player2_seen_at = nowIso;

    const { data: updatedRoom, error } = await supabaseAdmin
      .from("rooms")
      .update(updatePayload)
      .eq("id", room.id)
      .select("*")
      .single();

    if (error || !updatedRoom) throw new Error("Erreur lors de l'enregistrement du coup.");

    // Dune Rush: credit +2 Ar immediately for every piece collected during play
    const bonusAr = typeof step.moveRecord["bonusAr"] === "number" ? step.moveRecord["bonusAr"] : 0;
    if (game.slug === "dune-rush" && bonusAr > 0) {
      const { data: prof } = await supabaseAdmin
        .from("profiles")
        .select("balance")
        .eq("id", context.userId)
        .single();
      if (prof) {
        await supabaseAdmin
          .from("profiles")
          .update({ balance: prof.balance + bonusAr })
          .eq("id", context.userId);
        await supabaseAdmin.from("transactions").insert({
          user_id: context.userId,
          type: "gain",
          provider: "jeu",
          amount: bonusAr,
          reference: `DUNE-${room.invite_code}-${nextNumero}`,
          statut: "valide",
        });
      }
    }

    if (step.finished && step.endReason) {
      await finalizeRoomMatch({
        roomId: room.id,
        gameId: room.game_id,
        gameSlug: game.slug,
        stake: room.stake,
        player1Id: room.joueur1,
        player2Id: room.joueur2,
        playerIds: seated,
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
    const seated = getRoomPlayerIds(room);
    if (!seated.includes(context.userId)) {
      throw new Error("Action non autorisée.");
    }

    const nowIso = new Date().toISOString();
    const opponentId = room.joueur1 === context.userId ? room.joueur2 : room.joueur1;

    if (data.action === "cancel_waiting") {
      if (room.statut !== "attente" || room.joueur1 !== context.userId) {
        throw new Error("Impossible d'annuler ce salon.");
      }
      for (const pid of seated) {
        await refundStake(supabaseAdmin, pid, room.stake ?? 0, `ANNUL-${room.invite_code}`);
      }
      await supabaseAdmin.from("rooms").delete().eq("id", room.id).eq("statut", "attente");
      return { ok: true };
    }

    if (data.action === "heartbeat") {
      const seenMap = {
        ...((room.player_seen_at as Record<string, string> | null) ?? {}),
        [context.userId]: nowIso,
      };
      const patch: Database["public"]["Tables"]["rooms"]["Update"] = { player_seen_at: seenMap };
      if (room.joueur1 === context.userId) patch.player1_seen_at = nowIso;
      else if (room.joueur2 === context.userId) patch.player2_seen_at = nowIso;
      await supabaseAdmin.from("rooms").update(patch).eq("id", room.id);
      return { ok: true };
    }

    if (room.statut !== "en_cours" || seated.length < 2) {
      throw new Error("La partie n'est pas active.");
    }

    if (data.action === "resign") {
      const others = seated.filter((pid) => pid !== context.userId);
      const winnerId = others[0] ?? opponentId;
      if (!winnerId) throw new Error("Impossible de déterminer le gagnant.");
      await supabaseAdmin
        .from("rooms")
        .update({
          statut: "terminee",
          winner_id: winnerId,
          end_reason: "abandon",
          tour_actuel: null,
          updated_at: nowIso,
        })
        .eq("id", room.id);
      await finalizeRoomMatch({
        roomId: room.id,
        gameId: room.game_id,
        stake: room.stake,
        player1Id: room.joueur1,
        player2Id: room.joueur2,
        playerIds: seated,
        winnerId,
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
        stake: room.stake,
        player1Id: room.joueur1,
        player2Id: room.joueur2,
        playerIds: seated,
        winnerId: null,
        endReason: "egalite",
      });
      return { ok: true };
    }

    return { ok: true };
  });