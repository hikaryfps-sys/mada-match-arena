import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { X } from "lucide-react";
import { APPLE_SPRING, projectMomentum, rubberband, triggerAppleFeedback } from "@/lib/apple-motion";

interface AppleSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: string;
  children: ReactNode;
}

interface VelocitySample {
  y: number;
  t: number;
}

export function AppleSheet({ open, onOpenChange, title, description, children }: AppleSheetProps) {
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const y = useMotionValue(600);
  const activeAnimRef = useRef<ReturnType<typeof animate> | null>(null);

  // Drag state kept in refs for zero-latency 1:1 pointer tracking
  const draggingRef = useRef(false);
  const startPointerYRef = useRef(0);
  const startSheetYRef = useRef(0);
  const historyRef = useRef<VelocitySample[]>([]);

  const scrimOpacity = useTransform(y, [0, 380], [1, 0]);

  const stopActiveAnimation = useCallback(() => {
    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
      activeAnimRef.current = null;
    }
  }, []);

  const animateTo = useCallback(
    (target: number, velocity = 0, isFlick = false, onDone?: () => void) => {
      stopActiveAnimation();
      if (reducedMotion) {
        y.set(target);
        onDone?.();
        return;
      }
      const spring = isFlick ? APPLE_SPRING.momentum : APPLE_SPRING.sheet;
      const ctrl = animate(y, target, {
        ...spring,
        velocity,
        onComplete: () => {
          activeAnimRef.current = null;
          onDone?.();
        },
      });
      activeAnimRef.current = ctrl;
    },
    [reducedMotion, stopActiveAnimation, y],
  );

  useEffect(() => {
    if (open) {
      setMounted(true);
      document.documentElement.dataset["sheetOpen"] = "true";
      // Start from live offscreen/current value (interruptible if reopened mid-close)
      const h = sheetRef.current?.offsetHeight ?? 480;
      if (!mounted) y.set(reducedMotion ? 0 : h);
      requestAnimationFrame(() => animateTo(0, 0, false));
    } else if (mounted) {
      delete document.documentElement.dataset["sheetOpen"];
      const h = (sheetRef.current?.offsetHeight ?? 480) + 40;
      animateTo(h, 0, false, () => setMounted(false));
    }
    return () => {
      delete document.documentElement.dataset["sheetOpen"];
    };
  }, [open, mounted, animateTo, reducedMotion, y]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    stopActiveAnimation();
    draggingRef.current = true;
    startPointerYRef.current = e.clientY;
    startSheetYRef.current = y.get();
    historyRef.current = [{ y: e.clientY, t: performance.now() }];
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    const now = performance.now();
    historyRef.current.push({ y: e.clientY, t: now });
    if (historyRef.current.length > 6) historyRef.current.shift();

    const rawY = startSheetYRef.current + (e.clientY - startPointerYRef.current);
    if (rawY < 0) {
      // Rubber-banding resistance when pulling above resting top boundary (§9)
      const h = sheetRef.current?.offsetHeight ?? 420;
      y.set(-rubberband(-rawY, h, 0.55));
    } else {
      // 1:1 tracking glued to finger (§2)
      y.set(rawY);
    }
  }

  function handlePointerUp() {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const samples = historyRef.current;
    let velocity = 0;
    if (samples.length >= 2) {
      const first = samples[0]!;
      const last = samples[samples.length - 1]!;
      const dt = Math.max(1, last.t - first.t) / 1000;
      velocity = (last.y - first.y) / dt;
    }

    const currentY = y.get();
    const sheetHeight = sheetRef.current?.offsetHeight ?? 420;
    // Apple momentum projection (§6): decide target from projected landing point
    const projected = currentY + projectMomentum(velocity, 0.996);
    const shouldDismiss = projected > sheetHeight * 0.36 || velocity > 750;

    if (shouldDismiss) {
      triggerAppleFeedback("tap");
      animateTo(sheetHeight + 40, velocity, true, () => {
        setMounted(false);
        onOpenChange(false);
      });
    } else {
      // Velocity handoff back to resting point (§5)
      animateTo(0, velocity, Math.abs(velocity) > 200);
    }
  }

  if (!mounted) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <motion.div
        style={{ opacity: scrimOpacity, backgroundColor: "var(--scrim-bg)" }}
        onClick={() => onOpenChange(false)}
        className="fixed inset-0 backdrop-blur-[2px]"
      />

      <motion.div
        ref={sheetRef}
        style={{ y }}
        className="apple-sheet-surface relative z-10 w-full max-w-md rounded-t-[2rem] pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-[2rem]"
      >
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="flex cursor-grab touch-none flex-col items-center px-5 pt-3 pb-2 active:cursor-grabbing"
        >
          <div className="h-1.5 w-10 rounded-full bg-muted-foreground/30" aria-hidden="true" />
          <div className="mt-3 flex w-full items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="apple-section-title text-foreground">{title}</h2>
              {description ? (
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                triggerAppleFeedback("tap");
              }}
              onClick={() => onOpenChange(false)}
              aria-label="Fermer"
              className="apple-pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[75dvh] overflow-y-auto px-5 pt-2 pb-1">{children}</div>
      </motion.div>
    </div>
  );
}