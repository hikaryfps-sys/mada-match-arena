import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Swords, KeyRound, Plus, ArrowRight, Clock } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listGamesFn } from "@/lib/games.functions";
import { createOrMatchRoomFn, joinRoomByCodeFn, listRoomsFn } from "@/lib/rooms.functions";
import { useAuth, triggerHaptic, formatAriary } from "@/hooks/use-auth";
import { calculateWinPayout, getGameEconomyRule } from "@/lib/economy";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/salons")({
  head: () => ({
    meta: [
      { title: "Salons 1v1 — Bride vola" },
      { name: "description", content: "Créez ou rejoignez un duel 1v1 temps réel sur Ludo, Échecs ou Dune Rush." },
      { property: "og:title", content: "Salons 1v1 — Bride vola" },
      { property: "og:description", content: "Créez ou rejoignez un duel 1v1 temps réel sur Ludo, Échecs ou Dune Rush." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SalonsPage,
});

function SalonsPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const listGames = useServerFn(listGamesFn);
  const listRooms = useServerFn(listRoomsFn);
  const createOrMatch = useServerFn(createOrMatchRoomFn);
  const joinRoom = useServerFn(joinRoomByCodeFn);

  const [selectedGameId, setSelectedGameId] = useState<string>("");
  const [turnSeconds, setTurnSeconds] = useState<number>(30);
  const [stake, setStake] = useState<number>(500);
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: games = [] } = useQuery({
    queryKey: ["games"],
    queryFn: () => listGames(),
  });

  const multiGames = games.filter((g) => g.mode === "multiplayer");
  const activeGameId = selectedGameId || multiGames[0]?.id || "";
  const activeGame = multiGames.find((g) => g.id === activeGameId) ?? multiGames[0] ?? null;
  const activeRule = activeGame ? getGameEconomyRule(activeGame.slug) : null;
  const minStake = activeGame ? Math.max(activeRule?.minStake ?? 0, activeGame.min_stake ?? 0) : 0;
  const effectiveStake = Math.max(minStake, stake);

  const { data: roomsData } = useQuery({
    queryKey: ["rooms-lobby", user?.id],
    queryFn: () => listRooms(),
    enabled: Boolean(user),
  });

  // Live updates when waiting rooms are created or joined
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`lobby-rooms-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms" }, () => {
        queryClient.invalidateQueries({ queryKey: ["rooms-lobby"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, user]);

  async function handleCreate(mode: "matchmaking" | "private") {
    if (!activeGameId || !activeGame) return;
    if (stake < minStake) {
      toast.error(`Mise minimum pour ${activeGame.nom} : ${formatAriary(minStake)}.`);
      return;
    }
    setBusy(true);
    triggerHaptic(12);
    try {
      const res = await createOrMatch({ data: { gameId: activeGameId, mode, turnSeconds, stake } });
      toast.success(res.matched ? "Salon complet ! La partie démarre." : `Salon ouvert · Code ${res.inviteCode}`);
      navigate({ to: "/room/$roomId", params: { roomId: res.roomId } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de la création du salon.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinByCode(e: FormEvent) {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setBusy(true);
    try {
      const res = await joinRoom({ data: { code: inviteCode.trim().toUpperCase() } });
      navigate({ to: "/room/$roomId", params: { roomId: res.roomId } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Impossible de rejoindre ce code.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinWaiting(roomId: string) {
    setBusy(true);
    try {
      const res = await joinRoom({ data: { roomId } });
      navigate({ to: "/room/$roomId", params: { roomId: res.roomId } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Impossible de rejoindre ce salon.");
    } finally {
      setBusy(false);
    }
  }

  if (!authLoading && !user) {
    return (
      <AppShell title="Salons 1v1" subtitle="Affrontez un autre joueur en temps réel">
        <div className="apple-card rounded-3xl p-6 text-center">
          <Swords className="mx-auto h-10 w-10 text-primary" />
          <h2 className="apple-section-title mt-3">Connexion requise</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Connectez-vous pour créer un salon 1v1 ou rejoindre une partie par code.
          </p>
          <Link
            to="/auth"
            search={{ redirect: "/salons" }}
            className="apple-pressable mt-5 inline-flex h-11 items-center justify-center rounded-2xl bg-primary px-6 text-sm font-semibold text-primary-foreground"
          >
            Se connecter
          </Link>
        </div>
      </AppShell>
    );
  }

  const waiting = roomsData?.waiting ?? [];
  const mine = roomsData?.mine ?? [];

  return (
    <AppShell title="Salons 1v1" subtitle="Matchmaking automatique ou code d'invitation">
      <div className="space-y-5">
        <section className="apple-card rounded-3xl p-4">
          <h2 className="apple-section-title">Nouvelle partie</h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {multiGames.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setSelectedGameId(g.id);
                  const r = getGameEconomyRule(g.slug);
                  setStake(Math.max(r.minStake, g.min_stake ?? 0));
                }}
                className={`apple-pressable flex flex-col items-center gap-1 rounded-2xl border p-3 text-xs font-semibold transition-all ${
                  activeGameId === g.id
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border bg-background text-foreground"
                }`}
              >
                <span className="text-2xl">{g.icone}</span>
                <span className="truncate">{g.nom}</span>
                <span className="apple-numeric text-[10px] font-medium text-muted-foreground">
                  {g.max_players ?? 2}J · {formatAriary(g.min_stake ?? 0)}
                </span>
              </button>
            ))}
          </div>

          {activeGame && activeRule ? (
            <div className="mt-3 space-y-2 rounded-2xl bg-secondary/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-muted-foreground">
                  Mise ({activeRule.maxPlayers} joueurs · min. {formatAriary(minStake)})
                </span>
                <span className="apple-numeric font-bold text-primary">
                  {activeGame.slug === "dune-rush"
                    ? `+2 Ar / pièce · ${formatAriary(calculateWinPayout(activeGame.slug, effectiveStake))}`
                    : `Gain : ${formatAriary(calculateWinPayout(activeGame.slug, effectiveStake))}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {[minStake, minStake * 2, minStake * 4].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setStake(preset)}
                    className={`apple-numeric flex-1 rounded-xl py-1.5 font-semibold ${
                      stake === preset ? "bg-card text-primary shadow-xs" : "text-muted-foreground"
                    }`}
                  >
                    {formatAriary(preset)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex items-center justify-between rounded-2xl bg-secondary/70 px-3 py-2 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
              <Clock className="h-3.5 w-3.5" /> Chrono par coup
            </span>
            <div className="flex gap-1.5">
              {[20, 30, 60].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTurnSeconds(s)}
                  className={`rounded-lg px-2.5 py-1 font-semibold apple-numeric ${
                    turnSeconds === s ? "bg-card text-primary shadow-xs" : "text-muted-foreground"
                  }`}
                >
                  {s}s
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            <Button
              disabled={busy || !activeGameId}
              onClick={() => handleCreate("matchmaking")}
              className="apple-pressable h-11 rounded-2xl text-xs font-semibold"
            >
              <Swords className="mr-1.5 h-4 w-4" /> Matchmaking
            </Button>
            <Button
              variant="secondary"
              disabled={busy || !activeGameId}
              onClick={() => handleCreate("private")}
              className="apple-pressable h-11 rounded-2xl text-xs font-semibold"
            >
              <Plus className="mr-1.5 h-4 w-4" /> Salon privé
            </Button>
          </div>
        </section>

        <form onSubmit={handleJoinByCode} className="apple-card flex items-center gap-2 rounded-3xl p-3">
          <KeyRound className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            placeholder="Code d'invitation (ex: AB49KQ)"
            maxLength={10}
            className="border-0 bg-transparent font-mono text-sm uppercase shadow-none focus-visible:ring-0"
          />
          <Button type="submit" disabled={busy || !inviteCode.trim()} className="apple-pressable shrink-0 rounded-2xl px-4 text-xs font-semibold">
            Rejoindre
          </Button>
        </form>

        <section>
          <h2 className="apple-section-title mb-2.5 px-1">Salons ouverts ({waiting.length})</h2>
          {waiting.length === 0 ? (
            <div className="apple-card rounded-3xl p-5 text-center text-xs text-muted-foreground">
              Aucun salon public en attente. Lancez un matchmaking pour en ouvrir un !
            </div>
          ) : (
            <div className="space-y-2.5">
              {waiting.map((room) => {
                const seatedCount = room.player_ids?.length ?? 1;
                const maxP = room.max_players ?? 2;
                const isSeated = Boolean(user && room.player_ids?.includes(user.id));
                return (
                  <div key={room.id} className="apple-card flex items-center justify-between gap-3 rounded-2xl p-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-2xl">{room.game?.icone ?? "🎮"}</span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{room.game?.nom ?? "Duel"}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {seatedCount}/{maxP} joueurs · Mise {formatAriary(room.stake ?? 0)} · {room.player1Profile.username}
                        </div>
                      </div>
                    </div>
                    {isSeated ? (
                      <Link
                        to="/room/$roomId"
                        params={{ roomId: room.id }}
                        className="apple-pressable shrink-0 rounded-xl bg-secondary px-3 py-2 text-xs font-semibold text-foreground"
                      >
                        Ouvrir
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => handleJoinWaiting(room.id)}
                        className="apple-pressable shrink-0 rounded-xl text-xs font-semibold"
                      >
                        Défier <ArrowRight className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {mine.length > 0 ? (
          <section>
            <h2 className="apple-section-title mb-2.5 px-1">Mes parties</h2>
            <div className="space-y-2">
              {mine.map((room) => (
                <Link
                  key={room.id}
                  to="/room/$roomId"
                  params={{ roomId: room.id }}
                  className="apple-card apple-pressable flex items-center justify-between rounded-2xl p-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-2xl">{room.game?.icone ?? "🎮"}</span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {room.game?.nom} ·{" "}
                        <span className="font-mono text-xs text-muted-foreground">{room.invite_code}</span>
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {room.player1Profile.username} vs {room.player2Profile?.username ?? "En attente..."}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      room.statut === "en_cours"
                        ? "bg-success/15 text-success"
                        : room.statut === "attente"
                          ? "bg-warning/20 text-warning-foreground"
                          : "bg-secondary text-muted-foreground"
                    }`}
                  >
                    {room.statut === "en_cours" ? "En cours" : room.statut === "attente" ? "Attente" : "Terminée"}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}