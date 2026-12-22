import { describe, expect, it } from "vitest";
import { gradeBet, settledPayoutCents } from "@/lib/betting/grade";

const final = { homeScore: 27, awayScore: 24 };

describe("grading", () => {
  it("grades moneylines, with a tie as a push", () => {
    expect(gradeBet({ market: "moneyline", side: "home", point: null }, final)).toBe("won");
    expect(gradeBet({ market: "moneyline", side: "away", point: null }, final)).toBe("lost");
    const tie = { homeScore: 20, awayScore: 20 };
    expect(gradeBet({ market: "moneyline", side: "home", point: null }, tie)).toBe("push");
    expect(gradeBet({ market: "moneyline", side: "away", point: null }, tie)).toBe("push");
  });

  it("grades spreads on either side of the number", () => {
    expect(gradeBet({ market: "spread", side: "home", point: -2.5 }, final)).toBe("won");
    expect(gradeBet({ market: "spread", side: "home", point: -3 }, final)).toBe("push");
    expect(gradeBet({ market: "spread", side: "home", point: -3.5 }, final)).toBe("lost");
    expect(gradeBet({ market: "spread", side: "away", point: 3.5 }, final)).toBe("won");
    expect(gradeBet({ market: "spread", side: "away", point: 3 }, final)).toBe("push");
    expect(gradeBet({ market: "spread", side: "away", point: 2.5 }, final)).toBe("lost");
    expect(gradeBet({ market: "spread", side: "away", point: -1.5 }, final)).toBe("lost");
  });

  it("grades totals", () => {
    expect(gradeBet({ market: "total", side: "over", point: 50.5 }, final)).toBe("won");
    expect(gradeBet({ market: "total", side: "over", point: 51 }, final)).toBe("push");
    expect(gradeBet({ market: "total", side: "under", point: 51 }, final)).toBe("push");
    expect(gradeBet({ market: "total", side: "under", point: 50.5 }, final)).toBe("lost");
  });

  it("refuses to grade a total with no number", () => {
    expect(() => gradeBet({ market: "total", side: "over", point: null }, final)).toThrow();
  });

  it("returns the stake on a push or void", () => {
    expect(settledPayoutCents("won", 1000, 150)).toBe(2500);
    expect(settledPayoutCents("lost", 1000, 150)).toBe(0);
    expect(settledPayoutCents("push", 1000, 150)).toBe(1000);
    expect(settledPayoutCents("void", 1000, 150)).toBe(1000);
  });
});
