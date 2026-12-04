import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownLeft, ArrowUpRight, Wallet, CheckCircle2, Clock3, XCircle } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { AppleSheet } from "@/components/AppleSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getMyProfileAndWalletFn, requestDepositFn, requestWithdrawalFn } from "@/lib/wallet.functions";
import { MIN_DEPOSIT_AR, MIN_WITHDRAWAL_AR } from "@/lib/economy";
import { useAuth, formatAriary } from "@/hooks/use-auth";
import { triggerAppleFeedback } from "@/lib/apple-motion";
import { supabase } from "@/integrations/supabase/client";

const PROVIDERS = [
  { id: "mvola" as const, label: "MVola", hint: "034 / 038" },
  { id: "orange_money" as const, label: "Orange Money", hint: "032 / 037" },
  { id: "airtel_money" as const, label: "Airtel Money", hint: "033" },
];

export const Route = createFileRoute("/portefeuille")({
  head: () => ({
    meta: [
      { title: "Portefeuille — Bride vola" },
      { name: "description", content: "Gérez votre solde, dépôts MVola, Orange Money, Airtel Money et retraits sur Bride vola." },
      { property: "og:title", content: "Portefeuille — Bride vola" },
      { property: "og:description", content: "Gérez votre solde, dépôts MVola, Orange Money, Airtel Money et retraits sur Bride vola." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PortefeuillePage,
});

function PortefeuillePage() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const getWallet = useServerFn(getMyProfileAndWalletFn);
  const submitDeposit = useServerFn(requestDepositFn);
  const submitWithdrawal = useServerFn(requestWithdrawalFn);

  const [modal, setModal] = useState<"depot" | "retrait" | null>(null);
  const [provider, setProvider] = useState<"mvola" | "orange_money" | "airtel_money">("mvola");
  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);

  const { data } = useQuery({
    queryKey: ["wallet-profile", user?.id],
    queryFn: () => getWallet(),
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`my-tx-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transactions", filter: `user_id=eq.${user.id}` },
        () => queryClient.invalidateQueries({ queryKey: ["wallet-profile"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, user]);

  function openModal(kind: "depot" | "retrait") {
    triggerAppleFeedback("tap");
    setAmount("");
    setReference("");
    setPhone(data?.profile?.phone ?? "");
    setModal(kind);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const parsedAmount = Number(amount);
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      toast.error("Veuillez saisir un montant entier positif.");
      return;
    }
    if (modal === "depot" && parsedAmount < MIN_DEPOSIT_AR) {
      toast.error(`Dépôt minimum : ${formatAriary(MIN_DEPOSIT_AR)}.`);
      return;
    }
    if (modal === "retrait" && parsedAmount < MIN_WITHDRAWAL_AR) {
      toast.error(`Retrait minimum : ${formatAriary(MIN_WITHDRAWAL_AR)}.`);
      return;
    }
    setBusy(true);
    try {
      if (modal === "depot") {
        await submitDeposit({
          data: { provider, amount: parsedAmount, phone: phone.trim(), reference: reference.trim() },
        });
        triggerAppleFeedback("success");
        toast.success("Demande de dépôt enregistrée (en attente de validation).");
      } else if (modal === "retrait") {
        await submitWithdrawal({
          data: { provider, amount: parsedAmount, phone: phone.trim() },
        });
        triggerAppleFeedback("success");
        toast.success("Demande de retrait envoyée (en attente de validation).");
      }
      setModal(null);
      queryClient.invalidateQueries({ queryKey: ["wallet-profile"] });
    } catch (err) {
      triggerAppleFeedback("error");
      toast.error(err instanceof Error ? err.message : "Opération impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (!authLoading && !user) {
    return (
      <AppShell title="Portefeuille" subtitle="Dépôts et retraits Mobile Money">
        <div className="apple-card rounded-3xl p-6 text-center">
          <Wallet className="mx-auto h-10 w-10 text-primary" />
          <h2 className="apple-section-title mt-3">Accédez à votre portefeuille</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Connectez-vous pour consulter votre solde et vos transactions privées.
          </p>
          <Link
            to="/auth"
            search={{ redirect: "/portefeuille" }}
            className="apple-pressable mt-5 inline-flex h-11 items-center justify-center rounded-2xl bg-primary px-6 text-sm font-semibold text-primary-foreground"
          >
            Se connecter
          </Link>
        </div>
      </AppShell>
    );
  }

  const balance = data?.profile?.balance ?? 0;
  const transactions = data?.transactions ?? [];

  return (
    <AppShell title="Portefeuille" subtitle="MVola · Orange Money · Airtel Money">
      <div className="space-y-5">
        <section className="apple-card rounded-3xl p-5">
          <div className="text-xs font-medium text-muted-foreground">Solde disponible</div>
          <div className="apple-large-title apple-numeric mt-1 text-foreground">
            {formatAriary(balance)}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button
              onClick={() => openModal("depot")}
              className="apple-pressable h-12 rounded-2xl text-sm font-semibold"
            >
              <ArrowDownLeft className="mr-1.5 h-4 w-4" /> Dépôt
            </Button>
            <Button
              variant="secondary"
              onClick={() => openModal("retrait")}
              className="apple-pressable h-12 rounded-2xl text-sm font-semibold"
            >
              <ArrowUpRight className="mr-1.5 h-4 w-4" /> Retrait
            </Button>
          </div>
        </section>

        <section>
          <h2 className="apple-section-title mb-2.5 px-1">Historique des transactions</h2>
          {transactions.length === 0 ? (
            <div className="apple-card rounded-3xl p-6 text-center text-xs text-muted-foreground">
              Aucune transaction pour le moment. Effectuez un premier dépôt pour démarrer.
            </div>
          ) : (
            <div className="apple-inset-group">
              {transactions.map((tx) => {
                const isCredit = tx.type === "depot" || tx.type === "gain";
                const providerLabel =
                  tx.provider === "mvola"
                    ? "MVola"
                    : tx.provider === "orange_money"
                      ? "Orange Money"
                      : tx.provider === "airtel_money"
                        ? "Airtel Money"
                        : "Jeu";
                return (
                  <div key={tx.id} className="apple-row-pressable flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold capitalize">
                        <span>{tx.type === "depot" ? "Dépôt" : tx.type === "retrait" ? "Retrait" : tx.type === "gain" ? "Gain jeu" : "Mise jeu"}</span>
                        <span className="text-xs font-normal text-muted-foreground">· {providerLabel}</span>
                      </div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        {tx.reference ? `Réf. ${tx.reference}` : tx.phone ?? ""} ·{" "}
                        {new Date(tx.created_at).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className={`apple-numeric text-sm font-bold ${isCredit ? "text-success" : "text-foreground"}`}>
                        {isCredit ? "+" : "−"}
                        {formatAriary(tx.amount)}
                      </div>
                      <span
                        className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          tx.statut === "valide"
                            ? "bg-success/15 text-success"
                            : tx.statut === "refuse"
                              ? "bg-destructive/15 text-destructive"
                              : "bg-warning/20 text-warning-foreground"
                        }`}
                      >
                        {tx.statut === "valide" ? (
                          <><CheckCircle2 className="h-3 w-3" /> Validé</>
                        ) : tx.statut === "refuse" ? (
                          <><XCircle className="h-3 w-3" /> Refusé</>
                        ) : (
                          <><Clock3 className="h-3 w-3" /> En attente</>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <AppleSheet
        open={Boolean(modal)}
        onOpenChange={(o) => !o && setModal(null)}
        title={modal === "depot" ? "Nouveau dépôt" : "Demande de retrait"}
        description={
          modal === "depot"
            ? `Dépôt minimum : ${formatAriary(MIN_DEPOSIT_AR)}. Indiquez la référence du transfert.`
            : `Retrait minimum : ${formatAriary(MIN_WITHDRAWAL_AR)} · Solde : ${formatAriary(balance)}.`
        }
      >
        <form onSubmit={handleSubmit} className="mt-2 space-y-4 pb-1">
          <div className="grid grid-cols-3 gap-2">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                onPointerDown={() => triggerAppleFeedback("select")}
                onClick={() => setProvider(p.id)}
                className={`apple-pressable rounded-2xl border p-2.5 text-center transition-all ${
                  provider === p.id
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border bg-secondary/40 text-foreground"
                }`}
              >
                <div className="text-xs font-semibold">{p.label}</div>
                <div className="text-[10px] text-muted-foreground">{p.hint}</div>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-amount">
              Montant (Ar) · min. {modal === "depot" ? formatAriary(MIN_DEPOSIT_AR) : formatAriary(MIN_WITHDRAWAL_AR)}
            </Label>
            <Input
              id="tx-amount"
              type="number"
              inputMode="numeric"
              min={modal === "depot" ? MIN_DEPOSIT_AR : MIN_WITHDRAWAL_AR}
              required
              placeholder={modal === "depot" ? "Min. 1000" : "Min. 2000"}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="apple-numeric h-11 rounded-2xl bg-secondary/50"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-phone">Numéro Mobile Money</Label>
            <Input
              id="tx-phone"
              type="tel"
              required
              placeholder="034 12 345 67"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-11 rounded-2xl bg-secondary/50"
            />
          </div>

          {modal === "depot" ? (
            <div className="space-y-1.5">
              <Label htmlFor="tx-ref">Référence de transaction</Label>
              <Input
                id="tx-ref"
                required
                placeholder="Ex : MV26120398451"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="h-11 rounded-2xl bg-secondary/50 font-mono"
              />
            </div>
          ) : null}

          <Button type="submit" disabled={busy} className="apple-pressable h-11 w-full rounded-2xl font-semibold">
            {busy ? "Envoi..." : modal === "depot" ? "Confirmer le dépôt" : "Demander le retrait"}
          </Button>
        </form>
      </AppleSheet>
    </AppShell>
  );
}