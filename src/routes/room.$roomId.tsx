import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Copy, Flag, Handshake, Clock, Trophy, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getRoomDetailsFn, roomControlFn, sendRoomMoveFn } from "@/lib/rooms.functions";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, triggerHaptic, formatAriary } from "@/hooks/use-auth";
import { calculateWinPayout } from "@/lib/economy";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/room/$roomId")({
  head: () => ({
    meta: [
      { title: "Duel 1v1 — Bride vola" },
      { name: "description", content: "Partie multijoueur 1v1 synchronisée en temps réel sur Bride vola." },
      { property: "og:title", content: "Duel 1v1 — Bride vola" },
      { property: "og:description", content: "Partie multijoueur 1v1 synchronisée en temps réel sur Bride vola." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RoomArenaPage,
});

function RoomArenaPage() {
  const { roomId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const getDetails = useServerFn(getRoomDetailsFn);
  const sendMove = useServerFn(sendRoomMoveFn);
  const controlRoom = useServerFn(roomControlFn);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(30);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["room", roomId],
    queryFn: () => getDetails({ data: { roomId } }),
    enabled: Boolean(user),
    refetchInterval: (q) => (q.state.data?.room.statut === "terminee" ? false : 5000),
  });

  const room = data?.room;
  const game = data?.game;

  const pushStateToIframe = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !room || !user || !data) return;
    win.postMessage(
      {
        type: "STATE_UPDATE",
        state: room.etat_json,
        myId: user.id,
        currentTurn: room.tour_actuel,
        status: room.statut,
        winnerId: room.winner_id,
        endReason: room.end_reason,
        roomId: room.id,
        inviteCode: room.invite_code,
        turnDeadline: room.turn_deadline,
        gameSlug: game?.slug ?? null,
        stake: room.stake ?? 0,
        maxPlayers: room.max_players ?? 2,
        players: {
          player1: data.player1,
          player2: data.player2,
          list: data.players ?? [],
        },
      },
      window.location.origin,
    );
  }, [data, game?.slug, room, user]);

  useEffect(() => {
    pushStateToIframe();
  }, [pushStateToIframe]);

  // Realtime sync on this exact room row
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`room-${roomId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["room", roomId] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, roomId, user]);

  // Presence heartbeat every 8s while active (server enforces 30s disconnect forfeit)
  useEffect(() => {
    if (!room || room.statut !== "en_cours" || !user) return;
    const beat = () => {
      controlRoom({ data: { roomId, action: "heartbeat" } }).catch(() => {});
    };
    beat();
    const id = setInterval(beat, 8000);
    return () => clearInterval(id);
  }, [controlRoom, room?.statut, roomId, user]);

  // Turn countdown timer
  useEffect(() => {
    if (!room || room.statut !== "en_cours" || !room.turn_deadline) return;
    const deadline = room.turn_deadline;
    const tick = () => {
      const diff = Math.max(0, Math.ceil((new Date(deadline).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (diff === 0) refetch();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [refetch, room?.statut, room?.turn_deadline]);

  // Bridge iframe postMessage intents -> server validation
  useEffect(() => {
    const onMessage = async (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin || ev.source !== iframeRef.current?.contentWindow) return;
      const msg = ev.data as Record<string, unknown> | null;
      if (!msg) return;
      if (msg["type"] === "IFRAME_READY" || msg["type"] === "GAME_READY") {
        pushStateToIframe();
        return;
      }
      if (msg["type"] === "GAME_INTENT" && msg["intent"] && typeof msg["intent"] === "object") {
        try {
          triggerHaptic(10);
          await sendMove({ data: { roomId, intent: msg["intent"] as Record<string, unknown> } });
          queryClient.invalidateQueries({ queryKey: ["room", roomId] });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Coup invalide.";
          iframeRef.current?.contentWindow?.postMessage({ type: "ERROR", message }, window.location.origin);
          toast.error(message);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [pushStateToIframe, queryClient, roomId, sendMove]);

  async function handleControl(action: "resign" | "offer_draw" | "accept_draw" | "cancel_waiting") {
    try {
      await controlRoom({ data: { roomId, action } });
      if (action === "cancel_waiting") {
        toast.info("Salon annulé.");
        navigate({ to: "/salons" });
        return;
      }
      if (action === "offer_draw") toast.info("Proposition d'égalité envoyée.");
      queryClient.invalidateQueries({ queryKey: ["room", roomId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action impossible.");
    }
  }

  if (isLoading || !room || !game) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-background p-6 text-center">
        <p className="text-sm text-muted-foreground">
          {error ? (error instanceof Error ? error.message : "Salon introuvable.") : "Chargement du salon..."}
        </p>
        <Link to="/salons" className="mt-4 text-sm font-semibold text-primary">
          Retour aux salons
        </Link>
      </div>
    );
  }

  const isMyTurn = room.statut === "en_cours" && room.tour_actuel === user?.id;
  const oppOfferedDraw = Boolean(room.draw_offered_by && room.draw_offered_by !== user?.id);
  const seatedPlayers = data.players ?? [data.player1, ...(data.player2 ? [data.player2] : [])];
  const maxPlayers = room.max_players ?? 2;
  const winPayout = room.payout_ar;
  const eliminated = typeof room.etat_json === "object" && room.etat_json !== null && !Array.isArray(room.etat_json)
    && Array.isArray(room.etat_json["eliminated"]) ? room.etat_json["eliminated"] : [];
  const isEliminated = Boolean(user && eliminated.includes(user.id));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <header className="apple-glass-header flex items-center justify-between gap-2 px-3 py-2.5">
        <Link
          to="/salons"
          className="apple-pressable flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground"
          aria-label="Quitter le salon"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-sm font-semibold">
            {game.icone} {game.nom}
          </div>
          <div className="truncate text-[11px] text-muted-foreground">
            {maxPlayers > 2
              ? `${seatedPlayers.length}/${maxPlayers} joueurs · Mise ${formatAriary(room.stake ?? 0)}`
              : `${data.player1.username} vs ${data.player2?.username ?? "En attente..."} · ${formatAriary(room.stake ?? 0)}`}
          </div>
        </div>
        {room.statut === "en_cours" ? (
          <div
            className={`apple-numeric flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
              secondsLeft <= 8 ? "bg-destructive/15 text-destructive" : isMyTurn ? "bg-accent text-primary" : "bg-secondary text-muted-foreground"
            }`}
          >
            <Clock className="h-3.5 w-3.5" /> {secondsLeft}s
          </div>
        ) : (
          <span className="rounded-full bg-secondary px-2.5 py-1 font-mono text-xs font-semibold">
            {room.invite_code}
          </span>
        )}
      </header>

      {room.statut === "attente" ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="apple-card w-full max-w-sm rounded-3xl p-6">
            <div className="text-4xl">{game.icone}</div>
            <h2 className="apple-section-title mt-3">
              En attente ({seatedPlayers.length}/{maxPlayers} joueurs)
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Mise : {formatAriary(room.stake ?? 0)} ·{" "}
              {game.slug === "dune-rush"
                ? `+2 Ar / pièce · Gain ${formatAriary(winPayout)}`
                : `Gain 1er arrivé : ${formatAriary(winPayout)}`}
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {seatedPlayers.map((pl) => (
                <span key={pl.id} className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
                  {pl.username}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(room.invite_code);
                toast.success("Code copié !");
              }}
              className="apple-pressable mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-secondary py-3.5 font-mono text-2xl font-bold tracking-widest text-foreground"
            >
              {room.invite_code} <Copy className="h-4 w-4 text-primary" />
            </button>
            {user && room.player_ids.includes(user.id) ? (
              <Button
                variant="ghost"
                onClick={() => handleControl("cancel_waiting")}
                className="mt-4 w-full text-xs text-destructive"
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {room.joueur1 === user.id ? "Annuler le salon" : "Quitter et rembourser ma mise"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="relative flex-1 overflow-hidden">
          <iframe
            ref={iframeRef}
            src={game.url_html}
            title={game.nom}
            sandbox="allow-scripts allow-same-origin"
            className="h-full w-full border-0"
          />

          {room.statut === "terminee" ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-foreground/35 p-5 backdrop-blur-sm">
              <div className="apple-card w-full max-w-xs rounded-3xl p-6 text-center">
                <Trophy className="mx-auto h-10 w-10 text-warning" />
                <h2 className="apple-section-title mt-2">
                  {room.winner_id === null
                    ? "Égalité"
                    : room.winner_id === user?.id
                      ? winPayout > 0
                        ? `Victoire ! +${formatAriary(winPayout)}`
                        : "Victoire !"
                      : "Défaite"}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Raison :{" "}
                  {room.end_reason === "abandon"
                    ? "Abandon"
                    : room.end_reason === "deconnexion"
                      ? "Déconnexion (> 30 s)"
                      : room.end_reason === "temps_ecoule"
                        ? "Temps écoulé"
                        : room.end_reason === "egalite"
                          ? "Égalité convenue"
                          : "Victoire réglementaire"}
                  · Classement mis à jour.
                </p>
                <Button
                  onClick={() => navigate({ to: "/salons" })}
                  className="apple-pressable mt-5 h-11 w-full rounded-2xl font-semibold"
                >
                  Retour aux salons
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {room.statut === "en_cours" ? (
        <footer className="apple-glass-bar flex items-center justify-between gap-2 px-4 py-2.5">
          {maxPlayers > 2 ? (
            <span className="min-w-0 text-xs text-muted-foreground">{isEliminated ? "Vous avez quitté la partie" : "Premier arrivé : " + formatAriary(winPayout)}</span>
          ) : oppOfferedDraw ? (
            <Button
              size="sm"
              onClick={() => handleControl("accept_draw")}
              className="apple-pressable flex-1 rounded-xl bg-success text-success-foreground text-xs font-semibold"
            >
              <Handshake className="mr-1.5 h-4 w-4" /> Accepter l'égalité
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              disabled={room.draw_offered_by === user?.id}
              onClick={() => handleControl("offer_draw")}
              className="apple-pressable flex-1 rounded-xl text-xs font-semibold"
            >
              <Handshake className="mr-1.5 h-4 w-4" />
              {room.draw_offered_by === user?.id ? "Égalité proposée..." : "Proposer égalité"}
            </Button>
          )}
          <Button
            size="sm"
            variant="destructive"
            disabled={isEliminated}
            onClick={() => handleControl("resign")}
            className="apple-pressable rounded-xl px-4 text-xs font-semibold"
          >
            <Flag className="mr-1.5 h-3.5 w-3.5" /> Abandonner
          </Button>
        </footer>
      ) : null}
    </div>
  );
}