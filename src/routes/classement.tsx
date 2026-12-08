import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trophy, Medal, Bot } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AppleSegmentedControl } from "@/components/AppleSegmentedControl";
import { getLeaderboardFn, listGamesFn } from "@/lib/games.functions";
import { useAuth } from "@/hooks/use-auth";
import { triggerAppleFeedback } from "@/lib/apple-motion";

const PERIODS = [
  { value: "day" as const, label: "Jour" },
  { value: "week" as const, label: "Semaine" },
  { value: "all" as const, label: "Tout temps" },
];

export const Route = createFileRoute("/classement")({
  head: () => ({
    meta: [
      { title: "Classement — Bride vola" },
      { name: "description", content: "Découvrez les meilleurs joueurs par jeu et par période sur Bride vola." },
      { property: "og:title", content: "Classement — Bride vola" },
      { property: "og:description", content: "Découvrez les meilleurs joueurs par jeu et par période sur Bride vola." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ClassementPage,
});

function ClassementPage() {
  const { user } = useAuth();
  const [period, setPeriod] = useState<"day" | "week" | "all">("all");
  const [gameId, setGameId] = useState<string | null>(null);

  const listGames = useServerFn(listGamesFn);
  const getLeaderboard = useServerFn(getLeaderboardFn);

  const { data: games = [] } = useQuery({
    queryKey: ["games"],
    queryFn: () => listGames(),
  });

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["leaderboard", gameId, period],
    queryFn: () => getLeaderboard({ data: { gameId, period } }),
  });

  const myRow = user ? entries.find((e) => e.user_id === user.id) : null;

  return (
    <AppShell title="Classement" subtitle="Joueurs et bots du classement">
      <div className="space-y-4">
        <AppleSegmentedControl
          layoutId="leaderboard-period-segment"
          options={PERIODS}
          value={period}
          onChange={setPeriod}
        />

        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onPointerDown={() => triggerAppleFeedback("select")}
            onClick={() => setGameId(null)}
            className={`apple-pressable shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              gameId === null ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border border-border"
            }`}
          >
            Tous les jeux
          </button>
          {games.map((g) => (
            <button
              key={g.id}
              type="button"
              onPointerDown={() => triggerAppleFeedback("select")}
              onClick={() => setGameId(g.id)}
              className={`apple-pressable shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                gameId === g.id ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border border-border"
              }`}
            >
              {g.icone} {g.nom}
            </button>
          ))}
        </div>

        {user ? (
          <section className="rounded-3xl bg-primary p-4 text-primary-foreground shadow-md">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider opacity-80">
                  Ma position
                </div>
                <div className="mt-0.5 text-lg font-bold">
                  {myRow ? `#${myRow.rank} · ${myRow.username}` : "Non classé sur cette période"}
                </div>
              </div>
              <div className="text-right apple-numeric">
                <div className="text-xl font-extrabold">{myRow ? myRow.total_points : 0} pts</div>
                <div className="text-[11px] opacity-85">
                  {myRow ? `${myRow.total_wins} victoire${Number(myRow.total_wins) > 1 ? "s" : ""}` : "Jouez une partie"}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        <section className="space-y-2">
          {isLoading ? (
            <div className="apple-card rounded-3xl p-6 text-center text-xs text-muted-foreground">
              Chargement du classement...
            </div>
          ) : entries.length === 0 ? (
            <div className="apple-card rounded-3xl p-6 text-center">
              <Trophy className="mx-auto h-8 w-8 text-muted-foreground/60" />
              <p className="mt-2 text-sm font-medium">Aucun score enregistré sur cette période</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Lancez une partie de Maths Sprint, Machine Chou Reny ou un duel 1v1 pour prendre la 1re place !
              </p>
            </div>
          ) : (
            <div className="apple-inset-group">
              {entries.map((row) => {
                const isMe = user?.id === row.user_id;
                const rank = Number(row.rank);
                return (
                  <div
                    key={row.user_id}
                    className={`apple-row-pressable flex items-center justify-between gap-3 px-4 py-3.5 ${
                      isMe ? "bg-accent/55" : ""
                    }`}
                  >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`apple-numeric flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        rank === 1
                          ? "bg-warning/25 text-warning-foreground"
                          : rank === 2
                            ? "bg-secondary text-foreground"
                            : rank === 3
                              ? "bg-destructive/15 text-destructive"
                              : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {rank <= 3 ? <Medal className="h-4 w-4" /> : rank}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {row.username} {isMe ? <span className="text-xs text-primary">(Vous)</span> : null}
                      </div>
                      <div className="text-xs text-muted-foreground apple-numeric">
                        {row.total_wins} victoire{Number(row.total_wins) > 1 ? "s" : ""} · {row.total_matches} partie{Number(row.total_matches) > 1 ? "s" : ""}
                      </div>
                    </div>
                  </div>
                  <div className="apple-numeric shrink-0 text-right">
                    <div className="text-sm font-bold text-primary">{row.total_points} pts</div>
                    {row.is_bot ? <span title="Joueur automatisé · score simulé" aria-label="Joueur automatisé · score simulé" className="inline-flex text-muted-foreground"><Bot className="h-3.5 w-3.5" /></span> : null}
                  </div>
                </div>
              );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}