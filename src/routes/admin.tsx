import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, X, Plus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { adminListDataFn, adminReviewTransactionFn, adminUpsertGameFn } from "@/lib/wallet.functions";
import { useAuth, formatAriary } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Panneau Admin — Bride vola" },
      { name: "description", content: "Validation des dépôts, retraits et gestion dynamique des jeux Bride vola." },
      { property: "og:title", content: "Panneau Admin — Bride vola" },
      { property: "og:description", content: "Validation des dépôts, retraits et gestion dynamique des jeux Bride vola." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const loadAdmin = useServerFn(adminListDataFn);
  const reviewTx = useServerFn(adminReviewTransactionFn);
  const upsertGame = useServerFn(adminUpsertGameFn);

  const [tab, setTab] = useState<"tx" | "games" | "payouts">("tx");
  const [txFilter, setTxFilter] = useState<"en_attente" | "all">("en_attente");
  const [newGame, setNewGame] = useState({ nom: "", slug: "", icone: "🎮", url_html: "", description: "" });
  const [busy, setBusy] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-panel", user?.id],
    queryFn: () => loadAdmin(),
    enabled: Boolean(user),
    retry: false,
  });

  async function handleReview(transactionId: string, decision: "valide" | "refuse") {
    setBusy(true);
    try {
      await reviewTx({ data: { transactionId, decision } });
      toast.success(decision === "valide" ? "Transaction validée !" : "Transaction refusée.");
      queryClient.invalidateQueries({ queryKey: ["admin-panel"] });
      queryClient.invalidateQueries({ queryKey: ["wallet-profile"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur de validation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddGame(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await upsertGame({
        data: {
          nom: newGame.nom.trim(),
          slug: newGame.slug.trim().toLowerCase(),
          icone: newGame.icone.trim() || "🎮",
          url_html: newGame.url_html.trim(),
          description: newGame.description.trim(),
          mode: "solo",
          actif: true,
        },
      });
      setNewGame({ nom: "", slug: "", icone: "🎮", url_html: "", description: "" });
      toast.success("Nouveau jeu ajouté sans toucher au code !");
      queryClient.invalidateQueries({ queryKey: ["admin-panel"] });
      queryClient.invalidateQueries({ queryKey: ["games"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Impossible d'ajouter le jeu.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleGameActive(id: string, actif: boolean) {
    try {
      await upsertGame({ data: { id, actif } });
      queryClient.invalidateQueries({ queryKey: ["admin-panel"] });
      queryClient.invalidateQueries({ queryKey: ["games"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Mise à jour impossible.");
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-background px-4 py-6">
      <div className="mb-5 flex items-center justify-between">
        <Link to="/profil" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
          <ArrowLeft className="h-4 w-4" /> Retour
        </Link>
        <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
          Admin · Bride vola
        </span>
      </div>

      <h1 className="apple-large-title">Panneau Administrateur</h1>

      {!authLoading && !user ? (
        <Link to="/auth" search={{ redirect: "/admin" }} className="mt-6 inline-block text-primary">Connexion administrateur</Link>
      ) : error ? (
        <div className="apple-card mt-5 rounded-3xl p-6 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h2 className="apple-section-title mt-3">Accès refusé</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ce panneau est strictement réservé aux comptes disposant du rôle administrateur.
          </p>
        </div>
      ) : isLoading ? (
        <p className="mt-6 text-sm text-muted-foreground">Vérification des autorisations...</p>
      ) : (
        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-secondary p-1">
            <Button variant="ghost"
              type="button"
              onClick={() => setTab("tx")}
              className={`rounded-xl py-2 text-xs font-semibold ${tab === "tx" ? "bg-card shadow-xs" : "text-muted-foreground"}`}
            >
              Dépôts / Retraits
            </Button>
            <Button variant="ghost" onClick={() => setTab("payouts")} className={`rounded-xl text-xs ${tab === "payouts" ? "bg-card" : "text-muted-foreground"}`}>Mises / Gains</Button>
            <Button variant="ghost"
              type="button"
              onClick={() => setTab("games")}
              className={`rounded-xl py-2 text-xs font-semibold ${tab === "games" ? "bg-card shadow-xs" : "text-muted-foreground"}`}
            >
              Jeux
            </Button>
          </div>

          {tab === "tx" ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <Button size="sm" variant={txFilter === "en_attente" ? "default" : "secondary"} onClick={() => setTxFilter("en_attente")} className="rounded-full text-xs">
                  En attente
                </Button>
                <Button size="sm" variant={txFilter === "all" ? "default" : "secondary"} onClick={() => setTxFilter("all")} className="rounded-full text-xs">
                  Tout l'historique
                </Button>
              </div>
              {(data?.transactions ?? [])
                .filter((t) => t.type === "depot" || t.type === "retrait")
                .filter((t) => txFilter === "all" || t.statut === "en_attente")
                .map((tx) => (
                  <div key={tx.id} className="apple-card space-y-2.5 rounded-2xl p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold">
                          {tx.type === "depot" ? "Dépôt" : "Retrait"} · {tx.user.username}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {tx.provider} · {tx.phone} · Réf : <span className="font-mono">{tx.reference ?? "—"}</span>
                        </div>
                      </div>
                      <div className="apple-numeric text-right text-base font-bold">{formatAriary(tx.amount)}</div>
                    </div>
                    {tx.statut === "en_attente" ? (
                      <div className="grid grid-cols-2 gap-2">
                        <Button disabled={busy} onClick={() => handleReview(tx.id, "valide")} className="h-9 rounded-xl bg-success text-success-foreground text-xs font-semibold">
                          <Check className="mr-1 h-3.5 w-3.5" /> Valider
                        </Button>
                        <Button disabled={busy} variant="destructive" onClick={() => handleReview(tx.id, "refuse")} className="h-9 rounded-xl text-xs font-semibold">
                          <X className="mr-1 h-3.5 w-3.5" /> Refuser
                        </Button>
                      </div>
                    ) : (
                      <div className="text-xs font-medium text-muted-foreground">Statut : {tx.statut}</div>
                    )}
                  </div>
                ))}
            </div>
          ) : tab === "payouts" ? (
            <div className="space-y-2">
              {(data?.transactions ?? []).filter((tx) => tx.type === "gain" || tx.type === "mise").map((tx) => (
                <div key={tx.id} className="apple-card flex items-center justify-between gap-3 rounded-2xl p-4">
                  <div className="min-w-0"><div className="text-sm font-semibold">{tx.type === "gain" ? "Gain" : "Mise"} · {tx.user.username}</div>
                    <div className="truncate text-xs text-muted-foreground">{tx.reference} · {new Date(tx.created_at).toLocaleString("fr-FR")}</div></div>
                  <span className={`apple-numeric shrink-0 font-bold ${tx.type === "gain" ? "text-success" : "text-foreground"}`}>{tx.type === "gain" ? "+" : "−"}{formatAriary(tx.amount)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleAddGame} className="apple-card space-y-3 rounded-3xl p-4">
                <h2 className="apple-section-title">Ajouter un jeu HTML (sans code)</h2>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <Label htmlFor="g-nom">Nom</Label>
                    <Input id="g-nom" required value={newGame.nom} onChange={(e) => setNewGame({ ...newGame, nom: e.target.value })} placeholder="Ex : Puissance 4" className="rounded-xl" />
                  </div>
                  <div>
                    <Label htmlFor="g-icon">Icône</Label>
                    <Input id="g-icon" required value={newGame.icone} onChange={(e) => setNewGame({ ...newGame, icone: e.target.value })} className="rounded-xl text-center" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="g-slug">Slug</Label>
                    <Input id="g-slug" required value={newGame.slug} onChange={(e) => setNewGame({ ...newGame, slug: e.target.value })} placeholder="puissance-4" className="rounded-xl font-mono" />
                  </div>
                  <div>
                    <Label htmlFor="g-url">URL HTML</Label>
                    <Input id="g-url" required value={newGame.url_html} onChange={(e) => setNewGame({ ...newGame, url_html: e.target.value })} placeholder="/games/mon-jeu.html" className="rounded-xl" />
                  </div>
                </div>
                <Button type="submit" disabled={busy} className="h-10 w-full rounded-xl text-xs font-semibold">
                  <Plus className="mr-1.5 h-4 w-4" /> Ajouter au catalogue
                </Button>
              </form>

              <div className="space-y-2">
                {(data?.games ?? []).map((g) => (
                  <div key={g.id} className="apple-card flex items-center justify-between rounded-2xl p-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-2xl">{g.icone}</span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{g.nom}</div>
                        <div className="truncate font-mono text-[11px] text-muted-foreground">{g.url_html}</div>
                      </div>
                    </div>
                    <Switch checked={g.actif} onCheckedChange={(v) => toggleGameActive(g.id, v)} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}