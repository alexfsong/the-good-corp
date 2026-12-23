import { describe, expect, it } from "vitest";
import { sharePrices, shareWorthCents } from "@/lib/betting/shares";

describe("share prices", () => {
  it("lets you buy a cent above where you can sell, on both sides", () => {
    expect(sharePrices(0.268)).toEqual({ yes: { buy: 27, sell: 26 }, no: { buy: 74, sell: 73 } });
    for (let percent = 1; percent <= 98; percent++) {
      const { yes, no } = sharePrices(percent / 100)!;
      expect(yes).toEqual({ buy: percent + 1, sell: percent });
      expect(no.buy - no.sell).toBe(1);
      // One of each pays exactly $1, so buying both has to cost more than that.
      expect(yes.buy + no.buy).toBe(101);
      expect(yes.sell + no.sell).toBe(99);
    }
  });

  it("doesn't trade things that are nearly certain", () => {
    expect(sharePrices(0.0099)).toBeNull();
    expect(sharePrices(0)).toBeNull();
    expect(sharePrices(0.99)).toBeNull();
    expect(sharePrices(null)).toBeNull();
  });

  it("values shares at what they'd sell for", () => {
    expect(shareWorthCents("yes", 0.268)).toBe(26);
    expect(shareWorthCents("no", 0.268)).toBe(73);
    // Off the board, so the "no" is as good as won.
    expect(shareWorthCents("yes", 0)).toBe(0);
    expect(shareWorthCents("no", 0)).toBe(99);
    expect(shareWorthCents("yes", 1)).toBe(99);
    expect(shareWorthCents("no", 1)).toBe(0);
  });
});
