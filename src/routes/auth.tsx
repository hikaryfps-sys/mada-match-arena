import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Mail, Phone, ArrowLeft, Lock, User } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Connexion — Bride vola" },
      { name: "description", content: "Connectez-vous à votre compte Bride vola par email ou téléphone." },
      { property: "og:title", content: "Connexion — Bride vola" },
      { property: "og:description", content: "Connectez-vous à votre compte Bride vola par email ou téléphone." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [channel, setChannel] = useState<"email" | "phone">("email");
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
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
          toast.success("Bienvenue sur Bride vola !");
          navigate({ to: "/" });
        } else {
          setNotice("Compte créé ! Vérifiez votre boîte email pour confirmer votre inscription.");
        }
        return;
      }
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      toast.success("Connexion réussie !");
      navigate({ to: "/" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Échec de l'authentification.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePhoneSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const formatted = phone.trim().startsWith("+") ? phone.trim() : `+261${phone.trim().replace(/^0/, "")}`;
      if (!otpSent) {
        const { error } = await supabase.auth.signInWithOtp({ phone: formatted });
        if (error) throw error;
        setOtpSent(true);
        setNotice(`Code SMS envoyé au ${formatted}.`);
      } else {
        const { error } = await supabase.auth.verifyOtp({ phone: formatted, token: otp.trim(), type: "sms" });
        if (error) throw error;
        toast.success("Connecté par téléphone !");
        navigate({ to: "/" });
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "L'envoi SMS nécessite un fournisseur SMS activé dans les paramètres d'authentification.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-8">
      <Link to="/" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
        <ArrowLeft className="h-4 w-4" />
        Retour à Bride vola
      </Link>

      <div className="apple-card rounded-3xl p-6">
        <div className="apple-caption font-semibold uppercase tracking-wider text-primary">Bride vola</div>
        <h1 className="apple-large-title mt-1">
          {mode === "signup" ? "Créer un compte" : mode === "forgot" ? "Mot de passe oublié" : "Connexion"}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Accédez aux duels 1v1, au portefeuille et au classement.
        </p>

        <div className="mt-5 grid grid-cols-2 rounded-2xl bg-secondary p-1">
          <button
            type="button"
            onClick={() => setChannel("email")}
            className={`apple-pressable flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
              channel === "email" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            <Mail className="h-3.5 w-3.5" /> Email
          </button>
          <button
            type="button"
            onClick={() => setChannel("phone")}
            className={`apple-pressable flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
              channel === "phone" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            <Phone className="h-3.5 w-3.5" /> Téléphone
          </button>
        </div>

        {notice ? (
          <div className="mt-4 rounded-2xl bg-accent px-4 py-3 text-xs font-medium text-accent-foreground">
            {notice}
          </div>
        ) : null}

        {channel === "email" ? (
          <form onSubmit={handleEmailSubmit} className="mt-5 space-y-4">
            {mode === "signup" ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="username">Pseudo</Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="username"
                      required
                      placeholder="Ex : RavoGamer"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="rounded-xl pl-9"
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
                    className="rounded-xl"
                  />
                </div>
              </>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="email">Adresse email</Label>
              <Input
                id="email"
                type="email"
                required
                placeholder="vous@exemple.mg"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-xl"
              />
            </div>

            {mode !== "forgot" ? (
              <div className="space-y-1.5">
                <Label htmlFor="password">Mot de passe</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="rounded-xl pl-9"
                  />
                </div>
              </div>
            ) : null}

            <Button type="submit" disabled={busy} className="apple-pressable h-11 w-full rounded-xl font-semibold">
              {busy
                ? "Chargement..."
                : mode === "signup"
                  ? "Créer mon compte"
                  : mode === "forgot"
                    ? "Envoyer le lien"
                    : "Se connecter"}
            </Button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
                className="font-medium text-primary"
              >
                {mode === "signup" ? "Déjà un compte ? Connexion" : "Nouveau joueur ? S'inscrire"}
              </button>
              {mode === "signin" ? (
                <button type="button" onClick={() => setMode("forgot")} className="text-muted-foreground">
                  Mot de passe oublié ?
                </button>
              ) : null}
            </div>
          </form>
        ) : (
          <form onSubmit={handlePhoneSubmit} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="phone-otp">Numéro de téléphone</Label>
              <Input
                id="phone-otp"
                type="tel"
                required
                placeholder="+261 34 12 345 67"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="rounded-xl"
              />
            </div>
            {otpSent ? (
              <div className="space-y-1.5">
                <Label htmlFor="otp-code">Code SMS reçu</Label>
                <Input
                  id="otp-code"
                  inputMode="numeric"
                  required
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  className="rounded-xl"
                />
              </div>
            ) : null}
            <Button type="submit" disabled={busy} className="apple-pressable h-11 w-full rounded-xl font-semibold">
              {busy ? "Envoi..." : otpSent ? "Vérifier le code" : "Recevoir le code SMS"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}