import { describe, expect, it } from "vitest";
import { ballKnowledge, verdict } from "@/lib/betting/score";

function stats(picks: { p: number; won: boolean }[]) {
  return {
    wins: picks.filter((x) => x.won).length,
    expected: picks.reduce((sum, x) => sum + x.p, 0),
    variance: picks.reduce((sum, x) => sum + x.p * (1 - x.p), 0),
  };
}
const repeat = (n: number, p: number, won: boolean) =>
  Array.from({ length: n }, () => ({ p, won }));

describe("ball knowledge", () => {
  it("starts everyone at 50", () => {
    expect(ballKnowledge(stats([]))).toBe(50);
  });

  it("stays at 50 for someone who does what the odds expect", () => {
    expect(ballKnowledge(stats([...repeat(50, 0.5, true), ...repeat(50, 0.5, false)]))).toBe(50);
    expect(ballKnowledge(stats([...repeat(8, 0.8, true), ...repeat(2, 0.8, false)]))).toBe(50);
  });

  it("rewards a winning underdog more than a winning favorite", () => {
    const dog = ballKnowledge(stats([{ p: 0.2, won: true }]));
    const favorite = ballKnowledge(stats([{ p: 0.9, won: true }]));
    expect(dog).toBeGreaterThan(favorite);
    expect(favorite).toBeGreaterThan(50);
  });

  it("needs a track record to move far", () => {
    expect(ballKnowledge(stats(repeat(1, 0.5, true)))).toBeLessThan(62);
    const hot = stats([...repeat(14, 0.5, true), ...repeat(8, 0.5, false)]);
    const proven = stats([...repeat(140, 0.5, true), ...repeat(80, 0.5, false)]);
    expect(ballKnowledge(hot)).toBe(82);
    expect(ballKnowledge(proven)).toBe(99);
  });

  it("never shows 0 or 100", () => {
    expect(ballKnowledge(stats(repeat(500, 0.5, true)))).toBe(99);
    expect(ballKnowledge(stats(repeat(500, 0.5, false)))).toBe(1);
  });

  it("is symmetric around 50", () => {
    const up = ballKnowledge({ wins: 13, expected: 10, variance: 5 });
    const down = ballKnowledge({ wins: 7, expected: 10, variance: 5 });
    expect(up + down).toBe(100);
  });

  it("holds the verdict until there are enough picks", () => {
    expect(verdict(50, 0)).toBe("No picks graded yet");
    expect(verdict(90, 9)).toBe("1 more graded pick to get ranked");
    expect(verdict(90, 3)).toBe("7 more graded picks to get ranked");
    expect(verdict(90, 10)).toBe("Knows ball");
    expect(verdict(5, 40)).toBe("Does not know ball");
  });
});
