export interface MathsQuestionInternal {
  id: number;
  prompt: string;
  answer: number;
}

export interface MathsPublicQuestion {
  id: number;
  prompt: string;
}

export const CHOU_RENY_SYMBOLS = [
  { id: "couronne", icon: "👑", label: "Couronne", weight: 8, tripleMult: 15 },
  { id: "saphir", icon: "💎", label: "Saphir", weight: 12, tripleMult: 10 },
  { id: "etoile", icon: "⭐", label: "Étoile", weight: 18, tripleMult: 6 },
  { id: "valiha", icon: "🎵", label: "Valiha", weight: 20, tripleMult: 4 },
  { id: "piment", icon: "🌶️", label: "Sakay", weight: 20, tripleMult: 4 },
  { id: "coco", icon: "🥥", label: "Voanio", weight: 22, tripleMult: 3 },
] as const;

export const ALLOWED_CHOU_RENY_BETS = [0, 100, 500, 1000, 2000] as const;

function secureRandInt(max: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] ?? 0) % max;
}

export function generateMathsQuestions(count = 10): MathsQuestionInternal[] {
  const questions: MathsQuestionInternal[] = [];
  for (let i = 0; i < count; i++) {
    const opIdx = secureRandInt(3);
    let a = 0;
    let b = 0;
    let answer = 0;
    let prompt = "";

    if (opIdx === 0) {
      a = 8 + secureRandInt(42);
      b = 5 + secureRandInt(38);
      answer = a + b;
      prompt = `${a} + ${b}`;
    } else if (opIdx === 1) {
      a = 20 + secureRandInt(55);
      b = 4 + secureRandInt(a - 5);
      answer = a - b;
      prompt = `${a} - ${b}`;
    } else {
      a = 3 + secureRandInt(10);
      b = 3 + secureRandInt(10);
      answer = a * b;
      prompt = `${a} × ${b}`;
    }
    questions.push({ id: i + 1, prompt, answer });
  }
  return questions;
}

export function gradeMathsSession(
  questions: MathsQuestionInternal[],
  submittedAnswers: Record<string, number>,
  elapsedMs: number,
): { correctCount: number; total: number; timeBonus: number; score: number } {
  let correctCount = 0;
  for (const q of questions) {
    const val = submittedAnswers[String(q.id)];
    if (typeof val === "number" && Number.isFinite(val) && val === q.answer) {
      correctCount += 1;
    }
  }
  const clampedSeconds = Math.max(3, Math.min(120, Math.round(elapsedMs / 1000)));
  const timeBonus = correctCount > 0 ? Math.max(0, 60 - clampedSeconds) * 2 : 0;
  const score = correctCount * 100 + timeBonus;
  return { correctCount, total: questions.length, timeBonus, score };
}

function drawWeightedSymbol(): (typeof CHOU_RENY_SYMBOLS)[number] {
  const totalWeight = CHOU_RENY_SYMBOLS.reduce((sum, s) => sum + s.weight, 0);
  let roll = secureRandInt(totalWeight);
  for (const sym of CHOU_RENY_SYMBOLS) {
    roll -= sym.weight;
    if (roll < 0) return sym;
  }
  return CHOU_RENY_SYMBOLS[CHOU_RENY_SYMBOLS.length - 1]!;
}

export interface ChouRenyResult {
  reels: [string, string, string];
  icons: [string, string, string];
  multiplier: number;
  payout: number;
  points: number;
  label: string;
  isWin: boolean;
}

export function spinChouReny(bet: number): ChouRenyResult {
  const s1 = drawWeightedSymbol();
  const s2 = drawWeightedSymbol();
  const s3 = drawWeightedSymbol();
  const reels: [string, string, string] = [s1.id, s2.id, s3.id];
  const icons: [string, string, string] = [s1.icon, s2.icon, s3.icon];

  let multiplier = 0;
  let label = "Perdu — retentez votre chance !";

  if (s1.id === s2.id && s2.id === s3.id) {
    multiplier = s1.tripleMult;
    label = `Jackpot ! Triple ${s1.label} (×${multiplier})`;
  } else if (s1.id === s2.id || s2.id === s3.id || s1.id === s3.id) {
    const pairSym = s1.id === s2.id ? s1 : s2.id === s3.id ? s2 : s1;
    multiplier = pairSym.id === "couronne" || pairSym.id === "saphir" ? 2 : 1.5;
    label = `Paire de ${pairSym.label} (×${multiplier})`;
  }

  const payout = bet > 0 ? Math.round(bet * multiplier) : 0;
  const points = multiplier > 0 ? Math.round(multiplier * 40) : 5;
  return {
    reels,
    icons,
    multiplier,
    payout,
    points,
    label,
    isWin: multiplier > 0,
  };
}