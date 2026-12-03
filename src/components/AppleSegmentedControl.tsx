import { motion, useReducedMotion } from "motion/react";
import { APPLE_SPRING, triggerAppleFeedback } from "@/lib/apple-motion";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface AppleSegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  className?: string;
}

export function AppleSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className = "",
}: AppleSegmentedControlProps<T>) {
  const reducedMotion = useReducedMotion();

  return (
    <div
      role="tablist"
      className={`relative grid rounded-[0.875rem] bg-secondary p-[3px] ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onPointerDown={() => triggerAppleFeedback("select")}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 rounded-[0.6875rem] py-2 text-xs font-semibold transition-colors ${
              active ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                transition={reducedMotion ? { duration: 0.12 } : APPLE_SPRING.snappy}
                style={{ boxShadow: "var(--shadow-segment)" }}
                className="absolute inset-0 -z-10 rounded-[0.6875rem] bg-card"
              />
            ) : null}
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}