import { useEffect, useRef } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Gamepad2, Swords, Wallet, Trophy, User } from "lucide-react";
import { triggerAppleFeedback } from "@/lib/apple-motion";

const tabs = [
  { to: "/" as const, label: "Jeux", icon: Gamepad2 },
  { to: "/salons" as const, label: "Salons 1v1", icon: Swords },
  { to: "/portefeuille" as const, label: "Portefeuille", icon: Wallet },
  { to: "/classement" as const, label: "Classement", icon: Trophy },
  { to: "/profil" as const, label: "Profil", icon: User },
];

export function LiquidDock() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const glass = nav.querySelector<HTMLElement>(".liquid-dock-glass");
    const outline = nav.querySelector<SVGPathElement>("path");
    const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a"));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let x = 0, target = 0, active = false, lift = 0, raf = 0;
    function frame() {
      if (!nav || !glass || !outline) return;
      x += (target - x) * 0.2;
      lift += ((active ? 16 : 0) - lift) * 0.15;
      const width = nav.clientWidth;
      const top: string[] = [], bottom: string[] = [];
      for (let px = 0; px <= width; px += 2) {
        const edge = px < 34 ? 34 - px : px > width - 34 ? px - width + 34 : 0;
        const dy = edge > 0 ? 34 - Math.sqrt(Math.max(0, 34 * 34 - edge * edge)) : 0;
        const u = (px - x) / 64;
        const bump = Math.abs(u) < 1 ? lift * (0.5 + 0.5 * Math.cos(Math.PI * u)) : 0;
        top.push(`${px},${(40 + dy - bump).toFixed(1)}`);
        bottom.unshift(`${px},${(108 - dy).toFixed(1)}`);
      }
      const d = `M${top.join("L")}L${bottom.join("L")}Z`;
      glass.style.clipPath = `path("${d}")`;
      outline.setAttribute("d", d);
      links.forEach((link, i) => {
        const dist = (i + 0.5) * width / 5 - x;
        const influence = active ? Math.exp(-(dist * dist) / (2 * 45 * 45)) : 0;
        link.style.setProperty("--dock-lift", `${influence * -10}px`);
        link.style.setProperty("--dock-scale", `${1 + influence * 0.2}`);
      });
      if (active || lift > 0.1) raf = requestAnimationFrame(frame);
    }
    const move = (e: PointerEvent) => {
      if (reduced) return;
      target = e.clientX - nav.getBoundingClientRect().left;
      active = true;
      cancelAnimationFrame(raf);
      frame();
    };
    const leave = () => { active = false; cancelAnimationFrame(raf); frame(); };
    nav.addEventListener("pointermove", move);
    nav.addEventListener("pointerdown", move);
    nav.addEventListener("pointerleave", leave);
    nav.addEventListener("pointercancel", leave);
    nav.addEventListener("pointerup", leave);
    const ro = new ResizeObserver(frame); ro.observe(nav); frame();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      nav.removeEventListener("pointermove", move); nav.removeEventListener("pointerdown", move);
      nav.removeEventListener("pointerleave", leave); nav.removeEventListener("pointercancel", leave); nav.removeEventListener("pointerup", leave);
    };
  }, []);
  return (
    <nav ref={ref} className="liquid-dock" aria-label="Navigation principale">
      <div className="liquid-dock-glass" />
      <svg className="liquid-dock-edge" aria-hidden="true"><path /></svg>
      <div className="liquid-dock-links">
        {tabs.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} aria-current={pathname === to ? "page" : undefined}
            className={pathname === to ? "text-primary" : "text-muted-foreground"}
            onPointerDown={() => triggerAppleFeedback("select")}>
            <span><Icon size={24} /><span>{label}</span></span>
          </Link>
        ))}
      </div>
    </nav>
  );
}