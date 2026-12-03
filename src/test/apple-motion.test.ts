import { describe, expect, it } from "vitest";
import { projectMomentum, rubberband } from "@/lib/apple-motion";

describe("Apple Design fluid physics", () => {
  it("projects resting distance using Apple's exponential-decay formula", () => {
    // 1000 px/s with decelerationRate 0.998 -> (1000/1000) * 0.998 / 0.002 = 499
    expect(projectMomentum(1000, 0.998)).toBeCloseTo(499, 5);
    expect(projectMomentum(0, 0.998)).toBe(0);
    expect(projectMomentum(-500, 0.99)).toBeCloseTo(-49.5, 5);
  });

  it("applies progressive rubber-banding that never exceeds dimension", () => {
    const r1 = rubberband(50, 400, 0.55);
    const r2 = rubberband(200, 400, 0.55);
    const r3 = rubberband(5000, 400, 0.55);
    expect(r1).toBeGreaterThan(0);
    expect(r2).toBeGreaterThan(r1);
    expect(r3).toBeLessThan(400);
    // Decreasing marginal rate past boundary
    expect(r2 - r1).toBeLessThan(150);
  });
});