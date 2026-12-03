import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Gamepad2, Swords, Wallet, Trophy, User } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { triggerHaptic } from "@/hooks/use-auth";

const TABS = [
  { to: "/" as const, label: "Jeux", icon: Gamepad2 },
  { to: "/salons" as const, label: "Salons", icon: Swords },
  { to: "/portefeuille" as const, label: "Portefeuille", icon: Wallet },
  { to: "/classement" as const, label: "Classement", icon: Trophy },
  { to: "/profil" as const, label: "Profil", icon: User },
];

interface AppShellProps {
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

export function AppShell({ title, subtitle, headerRight, children }: AppShellProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="apple-glass-header sticky top-0 z-30">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="apple-caption font-semibold uppercase tracking-wider text-primary">
              Bride vola
            </div>
            <h1 className="apple-large-title truncate text-foreground">{title}</h1>
            {subtitle ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          {headerRight ? <div className="shrink-0">{headerRight}</div> : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg px-4 pt-4 pb-28">{children}</main>

      <nav
        aria-label="Navigation principale"
        className="apple-glass-bar fixed inset-x-0 bottom-0 z-40 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1.5 pt-1.5 pb-2">
          {TABS.map(({ to, label, icon: Icon }) => {
            const isActive = to === "/" ? pathname === "/" : pathname.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                onPointerDown={() => triggerHaptic(8)}
                className={cn(
                  "apple-pressable relative flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-medium transition-colors",
                  isActive ? "text-primary" : "text-muted-foreground",
                )}
              >
                {isActive ? (
                  <motion.span
                    layoutId="bride-vola-tab-pill"
                    transition={{ type: "spring", bounce: 0, duration: 0.34 }}
                    className="absolute inset-x-1.5 inset-y-0.5 -z-10 rounded-2xl bg-accent"
                  />
                ) : null}
                <Icon className="h-[21px] w-[21px]" strokeWidth={isActive ? 2.3 : 1.85} />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}