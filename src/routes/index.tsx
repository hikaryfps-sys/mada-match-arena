import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Play, Swords, Users, KeyRound } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { listGamesFn } from "@/lib/games.functions";
import { createOrMatchRoomFn } from "@/lib/rooms.functions";
import { AppShell } from "@/components/AppShell";
import { AppleSheet } from "@/components/AppleSheet";
import { SoloGameModal, type GameItem } from "@/components/SoloGameModal";
import { useAuth } from "@/hooks/use-auth";
import { APPLE_SPRING, triggerAppleFeedback } from "@/lib/apple-motion";
import { Button } from "@/components/ui/button";

const gamesQueryOptions = queryOptions({
  queryKey: ["games"],
  queryFn: () => listGamesFn(),
});

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Jeux — Bride vola" },
      { name: "description", content: "Jouez à Ludo, Échecs, Dune Rush, Maths Sprint et Machine Chou Reny en plein écran sur Bride vola." },
      { property: "og:title", content: "Jeux — Bride vola" },
      { property: "og:description", content: "Jouez à Ludo, Échecs, Dune Rush, Maths Sprint et Machine Chou Reny en plein écran sur Bride vola." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(gamesQueryOptions),
  component: JeuxPage,
});

function JeuxPage() {
  const { data: games } = useSuspenseQuery(gamesQueryOptions);
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const navigate = useNavigate();
  const createOrMatch = useServerFn(createOrMatchRoomFn);

  const [activeSoloGame, setActiveSoloGame] = useState<GameItem | null>(null);
  const [multiSheetGame, setMultiSheetGame] = useState<GameItem | null>(null);
  const [launching, setLaunching] = useState(false);

  function handleOpenGame(game: GameItem) {
    triggerAppleFeedback("tap");
    if (!user) {
      toast.info("Connectez-vous pour enregistrer vos scores et jouer en 1v1.");
      navigate({ to: "/auth", search: { redirect: "/" } });
      return;
    }
    if (game.mode === "multiplayer") {
      setMultiSheetGame(game);
    } else {
      setActiveSoloGame(game);
    }
  }

  async function handleStartMultiplayer(mode: "matchmaking" | "private") {
    if (!multiSheetGame) return;
    setLaunching(true);
    try {
      const res = await createOrMatch({
        data: { gameId: multiSheetGame.id, mode, turnSeconds: 30 },
      });
      setMultiSheetGame(null);
      toast.success(
        res.matched
          ? "Adversaire trouvé ! La partie commence."
          : `Salon créé · Code : ${res.inviteCode}`,
      );
      navigate({ to: "/room/$roomId", params: { roomId: res.roomId } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Impossible de lancer la partie.");
    } finally {
      setLaunching(false);
    }
  }

  return (
    <AppShell title="Jeux" subtitle="Duels 1v1 et défis solo">
      <section className="grid grid-cols-2 gap-3.5">
        {games.map((game, idx) => (
          <motion.button
            key={game.id}
            type="button"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0.16 } : { ...APPLE_SPRING.default, delay: idx * 0.035 }}
            onPointerDown={() => triggerAppleFeedback("tap")}
            onClick={() => handleOpenGame(game)}
            className="apple-card apple-pressable group flex flex-col justify-between rounded-[1.5rem] p-4 text-left"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div
                  className="flex h-13 w-13 items-center justify-center rounded-[1.05rem] text-3xl shadow-inner"
                  style={{ backgroundColor: `${game.accent_color}18` }}
                >
                  {game.icone}
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    game.mode === "multiplayer"
                      ? "bg-accent text-accent-foreground"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  {game.mode === "multiplayer" ? "1v1" : "Solo"}
                </span>
              </div>
              <h2 className="mt-3 text-base font-semibold tracking-tight text-foreground">
                {game.nom}
              </h2>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                {game.description}
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs font-semibold text-primary">
              <span>{game.mode === "multiplayer" ? "Jouer 1v1" : "Jouer"}</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-primary">
                {game.mode === "multiplayer" ? (
                  <Swords className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
              </span>
            </div>
          </motion.button>
        ))}
      </section>

      {activeSoloGame ? (
        <SoloGameModal game={activeSoloGame} onClose={() => setActiveSoloGame(null)} />
      ) : null}

      <AppleSheet
        open={Boolean(multiSheetGame)}
        onOpenChange={(o) => !o && setMultiSheetGame(null)}
        title={
          <span className="flex items-center gap-2">
            <span className="text-2xl">{multiSheetGame?.icone}</span>
            <span>{multiSheetGame?.nom} · Duel 1v1</span>
          </span>
        }
        description="Règles validées côté serveur en temps réel. Glissez vers le bas pour fermer."
      >
        <div className="mt-2 space-y-2.5 pb-1">
          <Button
            disabled={launching}
            onPointerDown={() => triggerAppleFeedback("tap")}
            onClick={() => handleStartMultiplayer("matchmaking")}
            className="apple-pressable h-12 w-full justify-start gap-3 rounded-2xl px-4 text-sm font-semibold"
          >
            <Users className="h-4 w-4" />
            Matchmaking automatique
          </Button>
          <Button
            variant="secondary"
            disabled={launching}
            onPointerDown={() => triggerAppleFeedback("tap")}
            onClick={() => handleStartMultiplayer("private")}
            className="apple-pressable h-12 w-full justify-start gap-3 rounded-2xl px-4 text-sm font-semibold"
          >
            <KeyRound className="h-4 w-4" />
            Créer un salon avec code d'invitation
          </Button>
          <Link
            to="/salons"
            onClick={() => setMultiSheetGame(null)}
            className="block pt-1 text-center text-xs font-semibold text-primary"
          >
            Rejoindre un salon existant →
          </Link>
        </div>
      </AppleSheet>
    </AppShell>
  );
}
