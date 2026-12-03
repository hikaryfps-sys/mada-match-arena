import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Mail, ArrowLeft, Lock, User, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useAuth } from "@/hooks/use-auth";
import { triggerAppleFeedback } from "@/lib/apple-motion";
import { AppleSegmentedControl } from "@/components/AppleSegmentedControl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const POST_AUTH_REDIRECT_KEY = "bride_vola_post_auth_redirect";

function sanitizeRedirect(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed === "/auth") return undefined;
  return trimmed;
}

const AUTH_MODES = [
  { value: "signin" as const, label: "Connexion" },
  { value: "signup" as const, label: "Inscription" },
];

function GoogleGLogo() {
  return (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const r = sanitizeRedirect(search["redirect"]);
    return r ? { redirect: r } : {};
  },
  head: () => ({
    meta: [
      { title: "Connexion — Bride vola" },
      { name: "description", content: "Connectez-vous à votre compte Bride vola avec Google, Lovable ou email." },
      { property: "og:title", content: "Connexion — Bride vola" },
      { property: "og:description", content: "Connectez-vous à votre compte Bride vola avec Google, Lovable ou email." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { redirect } = Route.useSearch();
  const { user, loading: authLoading } = useAuth();

  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState<"email" | "google" | "lovable" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const destination = redirect ?? "/";

  useEffect(() => {
    if (!authLoading && user) {
      navigate({ to: destination, replace: true });
    }
  }, [authLoading, destination, navigate, user]);

  async function handleOAuth(provider: "google" | "lovable") {
    triggerAppleFeedback("tap");
    setBusy(provider);
    setNotice(null);
    try {
      if (redirect) {
        window.sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, redirect);
      } else {
        window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
      }
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: window.location.origin,
      });
      if (result.error) {
        triggerAppleFeedback("error");
        toast.error(result.error.message || "Échec de la connexion.");
        return;
      }
      if (result.redirected) {
        return;
      }
      triggerAppleFeedback("success");
      toast.success("Connecté à Bride vola !");
      navigate({ to: destination, replace: true });
    } catch (err) {
      triggerAppleFeedback("error");
      toast.error(err instanceof Error ? err.message : "Connexion impossible pour le moment.");
    } finally {
      setBusy(null);
    }
  }

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    triggerAppleFeedback("tap");
    setBusy("email");
    setNotice(null);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        triggerAppleFeedback("success");
        setNotice("Un lien de réinitialisation a été envoyé à votre adresse email.");
        return;
      }
      if (mode === "signup") {
        const cleanPseudo = username.trim() || email.split("@")[0] || "Joueur";
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { username: cleanPseudo, phone: phone.trim() || null },
          },
        });
        if (error) throw error;
        if (data.session) {
          triggerAppleFeedback("success");
          toast.success("Bienvenue sur Bride vola !");
          navigate({ to: destination, replace: true });
        } else {
          triggerAppleFeedback("success");
          setNotice("Compte créé ! Vérifiez votre boîte email pour confirmer votre inscription.");
        }
        return;
      }
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      triggerAppleFeedback("success");
      toast.success("Connexion réussie !");
      navigate({ to: destination, replace: true });
    } catch (err) {
      triggerAppleFeedback("error");
      toast.error(err instanceof Error ? err.message : "Échec de l'authentification.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center bg-background px-4 py-8">
      <div className="mb-5">
        <Link
          to="/"
          onPointerDown={() => triggerAppleFeedback("tap")}
          className="apple-pressable inline-flex items-center gap-1.5 text-sm font-semibold text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Jeux
        </Link>
      </div>

      <div className="mb-5 px-1">
        <div className="apple-caption font-semibold uppercase tracking-wider text-primary">Bride vola</div>
        <h1 className="apple-large-title mt-1">
          {mode === "signup" ? "Créer un compte" : mode === "forgot" ? "Mot de passe oublié" : "Connexion"}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Accédez aux duels 1v1, au portefeuille et au classement.
        </p>
      </div>

      <div className="apple-card rounded-[1.75rem] p-5">
        {mode !== "forgot" ? (
          <>
            <div className="space-y-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null}
                onClick={() => handleOAuth("google")}
                className="apple-pressable apple-google-button h-11 w-full justify-center rounded-2xl"
              >
                <GoogleGLogo />
                <span>{busy === "google" ? "Connexion à Google..." : "Continuer avec Google"}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={busy !== null}
                onClick={() => handleOAuth("lovable")}
                className="apple-pressable h-11 w-full justify-center gap-2.5 rounded-2xl border-border bg-card text-[14px] font-medium text-foreground hover:bg-secondary/60"
              >
                <LovableMark className="h-[18px] w-[18px] shrink-0" />
                <span>{busy === "lovable" ? "Connexion à Lovable..." : "Continuer avec Lovable"}</span>
              </Button>
            </div>

            <div className="my-5 flex items-center gap-3">
              <div className="h-[0.5px] flex-1 bg-border" />
              <span className="apple-caption font-medium text-muted-foreground">ou par email</span>
              <div className="h-[0.5px] flex-1 bg-border" />
            </div>

            <AppleSegmentedControl
              layoutId="auth-mode-segment"
              options={AUTH_MODES}
              value={mode}
              onChange={(next) => {
                setMode(next);
                setNotice(null);
              }}
            />
          </>
        ) : null}

        {notice ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-accent px-4 py-3 text-xs font-medium text-accent-foreground">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>{notice}</span>
          </div>
        ) : null}

        <form onSubmit={handleEmailSubmit} className="mt-4 space-y-3.5">
          {mode === "signup" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="username">Pseudo</Label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="username"
                    required
                    placeholder="Ex : RavoGamer"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="h-11 rounded-2xl bg-secondary/50 pl-9"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="signup-phone">Numéro Mobile Money (optionnel)</Label>
                <Input
                  id="signup-phone"
                  type="tel"
                  placeholder="034 12 345 67"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-11 rounded-2xl bg-secondary/50"
                />
              </div>
            </>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="email">Adresse email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-muted-foreground" />
              <Input
                id="email"
                type="email"
                required
                placeholder="vous@exemple.mg"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 rounded-2xl bg-secondary/50 pl-9"
              />
            </div>
          </div>

          {mode !== "forgot" ? (
            <div className="space-y-1.5">
              <Label htmlFor="password">Mot de passe</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  placeholder="6 caractères minimum"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 rounded-2xl bg-secondary/50 pl-9"
                />
              </div>
            </div>
          ) : null}

          <Button type="submit" disabled={busy !== null} className="apple-pressable h-11 w-full rounded-2xl text-sm font-semibold">
            {busy === "email"
              ? "Chargement..."
              : mode === "signup"
                ? "Créer mon compte"
                : mode === "forgot"
                  ? "Envoyer le lien"
                  : "Se connecter"}
          </Button>

          <div className="flex items-center justify-center pt-1 text-xs">
            {mode === "forgot" ? (
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setNotice(null);
                }}
                className="font-medium text-primary"
              >
                Retour à la connexion
              </button>
            ) : mode === "signin" ? (
              <button
                type="button"
                onClick={() => {
                  setMode("forgot");
                  setNotice(null);
                }}
                className="font-medium text-primary"
              >
                Mot de passe oublié ?
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}