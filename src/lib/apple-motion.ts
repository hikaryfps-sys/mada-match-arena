export const APPLE_SPRING = {
  // Critically damped default (damping 1.0, response 0.36s) — no overshoot
  default: { type: "spring" as const, bounce: 0, duration: 0.36 },
  // Snappy critically damped control (segmented thumb, tab pill)
  snappy: { type: "spring" as const, bounce: 0, duration: 0.3 },
  // Momentum-driven spring (slight bounce ONLY when preceded by flick/drag velocity)
  momentum: { type: "spring" as const, bounce: 0.2, duration: 0.38 },
  // Bottom sheet open/settle
  sheet: { type: "spring" as const, bounce: 0, duration: 0.34 },
} as const;

/**
 * Apple WWDC 2018 Designing Fluid Interfaces momentum projection.
 * Projects resting displacement from release velocity (px/s) using exponential decay.
 */
export function projectMomentum(initialVelocity: number, decelerationRate = 0.998): number {
  return ((initialVelocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/**
 * Apple progressive rubber-banding resistance past a soft boundary.
 */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  if (dimension <= 0) return 0;
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export type ThemeMode = "system" | "light" | "dark";
const THEME_KEY = "bride-vola-theme";
const FEEDBACK_KEY = "bride-vola-feedback";

export function getStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "system";
  const raw = window.localStorage.getItem(THEME_KEY);
  return raw === "light" || raw === "dark" || raw === "system" ? raw : "system";
}

export function applyThemePreference(mode: ThemeMode) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(THEME_KEY, mode);
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const useDark = mode === "dark" || (mode === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", useDark);
}

export function setLocalFeedbackPrefs(prefs: { sound: boolean; haptics: boolean }) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(FEEDBACK_KEY, JSON.stringify(prefs));
}

function getLocalFeedbackPrefs(): { sound: boolean; haptics: boolean } {
  if (typeof window === "undefined") return { sound: false, haptics: true };
  try {
    const raw = window.localStorage.getItem(FEEDBACK_KEY);
    if (!raw) return { sound: false, haptics: true };
    const parsed = JSON.parse(raw) as { sound?: boolean; haptics?: boolean };
    return { sound: Boolean(parsed.sound), haptics: parsed.haptics !== false };
  } catch {
    return { sound: false, haptics: true };
  }
}

let audioCtx: AudioContext | null = null;

function playSubtleTick(kind: "tap" | "select" | "success" | "error") {
  if (typeof window === "undefined") return;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  try {
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const now = audioCtx.currentTime;

    if (kind === "success") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.3, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
      return;
    }

    osc.type = "triangle";
    const freq = kind === "error" ? 210 : kind === "select" ? 520 : 420;
    const dur = kind === "error" ? 0.09 : 0.03;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(kind === "error" ? 0.04 : 0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  } catch {
    // ignore restricted audio contexts
  }
}

/**
 * Multimodal feedback (§13): causality + same-frame harmony (haptic + subtle audio).
 */
export function triggerAppleFeedback(kind: "tap" | "select" | "success" | "error" = "tap") {
  const prefs = getLocalFeedbackPrefs();
  if (prefs.haptics && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      const pattern = kind === "success" ? [10, 28, 12] : kind === "error" ? [22, 30, 22] : kind === "select" ? 8 : 6;
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported browsers
    }
  }
  if (prefs.sound) {
    playSubtleTick(kind);
  }
}