import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Gamepad2, Swords, Wallet, Trophy, User, LogIn } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { APPLE_SPRING, triggerAppleFeedback } from "@/lib/apple-motion";
import { LiquidDock } from "@/components/LiquidDock";

const TABS = [
  { to: "/" as const, label: "Jeux", icon: Gamepad2 },
  { to: "/salons" as const, label: "Salons 1v1", icon: Swords },
  { to: "/portefeuille" as const, label: "Portefeuille", icon: Wallet },
  { to: "/classement" as const, label: "Classement", icon: Trophy },
  { to: "/profil" as const, label: "Profil", icon: User },
];

interface AppShellProps {
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  liquid?: boolean;
}

export function AppShell({ title, subtitle, headerRight, children, liquid = false }: AppShellProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const userInitial =
    (typeof user?.user_metadata?.["username"] === "string" && user.user_metadata["username"][0]) ||
    (typeof user?.user_metadata?.["full_name"] === "string" && user.user_metadata["full_name"][0]) ||
    user?.email?.[0] ||
    "J";

  const defaultRight = user ? (
    <Link
      to="/profil"
      onPointerDown={() => triggerAppleFeedback("tap")}
      aria-label="Mon compte"
      className="apple-pressable relative flex h-9 w-9 items-center justify-center rounded-full bg-accent text-xs font-bold uppercase text-accent-foreground ring-1 ring-primary/20"
    >
      {userInitial}
      <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-success ring-2 ring-background" />
    </Link>
  ) : (
    <Link
      to="/auth"
      onPointerDown={() => triggerAppleFeedback("tap")}
      className="apple-pressable inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-xs"
    >
      <LogIn className="h-3.5 w-3.5" /> Connexion
    </Link>
  );

  return (
    <div className={cn("min-h-dvh bg-background text-foreground", liquid && "liquid-home dark")}>
      <header
        className={cn(
          "sticky top-0 z-30 pt-[env(safe-area-inset-top)] transition-colors duration-200",
          scrolled ? "apple-glass-header" : "bg-background/0",
        )}
      >
        <div className={cn("mx-auto flex h-13 items-center justify-between gap-3 px-4", liquid ? "max-w-[720px]" : "max-w-lg")}>
          <span className="apple-caption font-semibold tracking-wide text-primary">Bride vola</span>
          <span
            aria-hidden={!scrolled}
            className={cn(
              "apple-nav-title pointer-events-none truncate text-foreground transition-opacity duration-200",
              scrolled ? "opacity-100" : "opacity-0",
            )}
          >
            {title}
          </span>
          <div className="flex min-w-16 justify-end">{headerRight ?? defaultRight}</div>
        </div>
        {scrolled ? <div className="apple-scroll-edge-top h-3 w-full" aria-hidden="true" /> : null}
      </header>

      <main className={cn("mx-auto w-full px-4 pt-1 pb-32", liquid ? "max-w-[720px]" : "max-w-lg")}>
        <div className="mb-4 px-0.5">
          <h1 className="apple-large-title text-foreground">{title}</h1>
          {subtitle ? <p className="mt-1 text-[13px] text-muted-foreground">{subtitle}</p> : null}
        </div>
        {children}
      </main>

      {liquid ? <LiquidDock /> : <nav
        aria-label="Navigation principale"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="apple-glass-dock pointer-events-auto mx-auto grid max-w-lg grid-cols-5 rounded-[1.75rem] p-1.5">
          {TABS.map(({ to, label, icon: Icon }) => {
            const isActive = to === "/" ? pathname === "/" : pathname.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                onPointerDown={() => triggerAppleFeedback("select")}
                className={cn(
                  "apple-pressable relative flex flex-col items-center justify-center gap-0.5 rounded-[1.3rem] py-1.5 text-[10px] font-semibold tracking-[0.01em] transition-colors",
                  isActive ? "text-primary" : "text-muted-foreground",
                )}
              >
                {isActive ? (
                  <motion.span
                    layoutId="bride-vola-tab-pill"
                    transition={reducedMotion ? { duration: 0.14 } : APPLE_SPRING.snappy}
                    className="absolute inset-0.5 -z-10 rounded-[1.25rem] bg-accent"
                  />
                ) : null}
                <Icon className="h-[20px] w-[20px]" strokeWidth={isActive ? 2.35 : 1.85} />
                <span className="max-w-full truncate px-0.5">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>}
    </div>
  );
}