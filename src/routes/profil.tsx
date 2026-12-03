import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LogOut, Shield, Trophy, Gamepad2, Save, User } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { AppleSegmentedControl } from "@/components/AppleSegmentedControl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getMyProfileAndWalletFn, updateProfileFn } from "@/lib/wallet.functions";
import { useAuth } from "@/hooks/use-auth";
import {
  applyThemePreference,
  getStoredTheme,
  setLocalFeedbackPrefs,
  triggerAppleFeedback,
  type ThemeMode,
} from "@/lib/apple-motion";
import { supabase } from "@/integrations/supabase/client";

const AVATAR_EMOJIS = ["🦁", "🦊", "🦅", "🐉", "⚡", "👑", "🎯", "🎲"];
const THEME_OPTIONS = [
  { value: "system" as const, label: "Système" },
  { value: "light" as const, label: "Clair" },
  { value: "dark" as const, label: "Sombre" },
];

export const Route = createFileRoute("/profil")({
  head: () => ({
    meta: [
      { title: "Profil — Bride vola" },
      { name: "description", content: "Votre profil joueur, statistiques et paramètres sur Bride vola." },
      { property: "og:title", content: "Profil — Bride vola" },
      { property: "og:description", content: "Votre profil joueur, statistiques et paramètres sur Bride vola." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProfilPage,
});

function ProfilPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const getProfile = useServerFn(getMyProfileAndWalletFn);
  const saveProfile = useServerFn(updateProfileFn);

  const { data } = useQuery({
    queryKey: ["wallet-profile", user?.id],
    queryFn: () => getProfile(),
    enabled: Boolean(user),
  });

  const profile = data?.profile;
  const isAdmin = data?.isAdmin ?? false;

  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [avatar, setAvatar] = useState("🦁");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [themeMode, setThemeMode] = useState<ThemeMode>("system");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setThemeMode(getStoredTheme());
  }, []);

  useEffect(() => {
    if (!profile) return;
    setUsername(profile.username);
    setPhone(profile.phone ?? "");
    setAvatar(profile.avatar_url || "🦁");
    setSoundEnabled(profile.sound_enabled);
    setHapticsEnabled(profile.haptics_enabled);
    setLocalFeedbackPrefs({ sound: profile.sound_enabled, haptics: profile.haptics_enabled });
  }, [profile]);

  function handleThemeChange(next: ThemeMode) {
    setThemeMode(next);
    applyThemePreference(next);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await saveProfile({
        data: {
          username: username.trim(),
          phone: phone.trim(),
          avatar_url: avatar,
          sound_enabled: soundEnabled,
          haptics_enabled: hapticsEnabled,
        },
      });
      setLocalFeedbackPrefs({ sound: soundEnabled, haptics: hapticsEnabled });
      triggerAppleFeedback("success");
      queryClient.invalidateQueries({ queryKey: ["wallet-profile"] });
      toast.success("Profil mis à jour.");
    } catch (err) {
      triggerAppleFeedback("error");
      toast.error(err instanceof Error ? err.message : "Erreur de sauvegarde.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    triggerAppleFeedback("tap");
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    toast.success("Déconnecté.");
    navigate({ to: "/auth", replace: true });
  }

  if (!authLoading && !user) {
    return (
      <AppShell title="Profil" subtitle="Statistiques et paramètres">
        <div className="space-y-4">
          <div className="apple-card rounded-[1.75rem] p-6 text-center">
            <User className="mx-auto h-10 w-10 text-primary" />
            <h2 className="apple-section-title mt-3">Votre espace joueur</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Connectez-vous avec Google, Lovable ou votre email pour suivre vos victoires et gérer votre portefeuille.
            </p>
            <Link
              to="/auth"
              search={{ redirect: "/profil" }}
              className="apple-pressable mt-5 inline-flex h-11 items-center justify-center rounded-2xl bg-primary px-6 text-sm font-semibold text-primary-foreground"
            >
              Se connecter
            </Link>
          </div>
          <div className="apple-card space-y-2.5 rounded-[1.5rem] p-4">
            <div className="text-xs font-semibold text-muted-foreground">Apparence iOS</div>
            <AppleSegmentedControl
              layoutId="guest-theme-segment"
              options={THEME_OPTIONS}
              value={themeMode}
              onChange={handleThemeChange}
            />
          </div>
        </div>
      </AppShell>
    );
  }

  const played = profile?.games_played ?? 0;
  const wins = profile?.wins ?? 0;
  const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;
  const isAvatarUrl = /^https?:\/\//i.test(avatar);

  return (
    <AppShell title="Profil" subtitle={user?.email ?? user?.phone ?? ""}>
      <div className="space-y-4">
        <section className="apple-card flex items-center gap-4 rounded-[1.75rem] p-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[1.25rem] bg-accent text-3xl">
            {isAvatarUrl ? (
              <img src={avatar} alt={profile?.username ?? "Avatar"} className="h-full w-full object-cover" />
            ) : (
              avatar
            )}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold">{profile?.username ?? "Joueur"}</h2>
            <p className="truncate text-xs text-muted-foreground">{profile?.phone || "Aucun numéro enregistré"}</p>
          </div>
        </section>

        <section className="grid grid-cols-3 gap-2.5">
          <div className="apple-card rounded-2xl p-3.5 text-center">
            <Gamepad2 className="mx-auto h-4 w-4 text-primary" />
            <div className="apple-numeric mt-1 text-xl font-bold">{played}</div>
            <div className="text-[11px] text-muted-foreground">Parties</div>
          </div>
          <div className="apple-card rounded-2xl p-3.5 text-center">
            <Trophy className="mx-auto h-4 w-4 text-warning" />
            <div className="apple-numeric mt-1 text-xl font-bold">{wins}</div>
            <div className="text-[11px] text-muted-foreground">Victoires</div>
          </div>
          <div className="apple-card rounded-2xl p-3.5 text-center">
            <div className="apple-numeric mt-5 text-xl font-bold text-success">{winRate}%</div>
            <div className="text-[11px] text-muted-foreground">Réussite</div>
          </div>
        </section>

        {isAdmin ? (
          <Link
            to="/admin"
            className="apple-card apple-pressable flex items-center justify-between rounded-2xl border-primary/30 bg-accent/60 p-4"
          >
            <div className="flex items-center gap-3">
              <Shield className="h-5 w-5 text-primary" />
              <div>
                <div className="text-sm font-semibold text-foreground">Panneau Administrateur</div>
                <div className="text-xs text-muted-foreground">Valider dépôts, retraits et gérer les jeux</div>
              </div>
            </div>
            <span className="text-xs font-semibold text-primary">Ouvrir →</span>
          </Link>
        ) : null}

        <form onSubmit={handleSave} className="apple-card space-y-4 rounded-3xl p-5">
          <h3 className="apple-section-title">Paramètres du compte</h3>

          <div className="space-y-1.5">
            <Label>Avatar</Label>
            <div className="grid grid-cols-8 gap-1.5">
              {AVATAR_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setAvatar(em)}
                  className={`apple-pressable flex h-10 items-center justify-center rounded-xl text-xl ${
                    avatar === em ? "bg-accent ring-2 ring-primary" : "bg-secondary"
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prof-username">Pseudo</Label>
            <Input
              id="prof-username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="rounded-xl"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prof-phone">Numéro Mobile Money</Label>
            <Input
              id="prof-phone"
              type="tel"
              placeholder="034 12 345 67"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-xl"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <Label htmlFor="sw-sound" className="text-sm font-normal">Effets sonores</Label>
            <Switch
              id="sw-sound"
              checked={soundEnabled}
              onCheckedChange={(v) => {
                setSoundEnabled(v);
                setLocalFeedbackPrefs({ sound: v, haptics: hapticsEnabled });
              }}
            />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="sw-haptic" className="text-sm font-normal">Retour haptique</Label>
            <Switch
              id="sw-haptic"
              checked={hapticsEnabled}
              onCheckedChange={(v) => {
                setHapticsEnabled(v);
                setLocalFeedbackPrefs({ sound: soundEnabled, haptics: v });
              }}
            />
          </div>

          <div className="space-y-1.5 pt-1">
            <Label>Apparence</Label>
            <AppleSegmentedControl
              layoutId="profile-theme-segment"
              options={THEME_OPTIONS}
              value={themeMode}
              onChange={handleThemeChange}
            />
          </div>

          <Button type="submit" disabled={saving} className="apple-pressable h-11 w-full rounded-xl font-semibold">
            <Save className="mr-1.5 h-4 w-4" />
            {saving ? "Enregistrement..." : "Enregistrer"}
          </Button>
        </form>

        <Button
          variant="outline"
          onClick={handleLogout}
          className="apple-pressable h-11 w-full rounded-2xl border-destructive/30 text-destructive hover:bg-destructive/10"
        >
          <LogOut className="mr-2 h-4 w-4" /> Déconnexion
        </Button>
      </div>
    </AppShell>
  );
}