import { describe, expect, it } from "vitest";
import {
  americanToDecimal,
  decimalToAmerican,
  impliedProbability,
  payoutCents,
  profitCents,
} from "@/lib/betting/odds";

describe("odds math", () => {
  it("converts American odds to decimal and back", () => {
    expect(americanToDecimal(150)).toBeCloseTo(2.5);
    expect(americanToDecimal(-110)).toBeCloseTo(1.9091, 4);
    expect(americanToDecimal(100)).toBe(2);
    expect(americanToDecimal(-100)).toBe(2);
    for (const price of [-10000, -350, -110, -101, 100, 105, 240, 5000]) {
      expect(decimalToAmerican(americanToDecimal(price))).toBe(price);
    }
  });

  it("reads the implied chance from a price", () => {
    expect(impliedProbability(-200)).toBeCloseTo(2 / 3);
    expect(impliedProbability(300)).toBeCloseTo(0.25);
  });

  it("pays winnings on top of the stake", () => {
    expect(profitCents(2500, -110)).toBe(2272);
    expect(payoutCents(2500, -110)).toBe(4772);
    expect(payoutCents(1000, 150)).toBe(2500);
  });

  it("doesn't lose a cent to floating point", () => {
    expect(profitCents(11000, -110)).toBe(10000);
    expect(profitCents(100, 115)).toBe(115);
    expect(profitCents(5500, -110)).toBe(5000);
  });
});
