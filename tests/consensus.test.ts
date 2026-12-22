import { describe, expect, it } from "vitest";
import { consensusLines, type Bookmaker } from "@/lib/odds/consensus";

const home = "Kansas City Chiefs";
const away = "Buffalo Bills";

function book(
  key: string,
  input: { ml?: [number, number]; spread?: [number, number, number]; total?: [number, number, number] },
): Bookmaker {
  const markets: Bookmaker["markets"] = [];
  if (input.ml) {
    markets.push({
      key: "h2h",
      outcomes: [
        { name: away, price: input.ml[1] },
        { name: home, price: input.ml[0] },
      ],
    });
  }
  if (input.spread) {
    const [point, homePrice, awayPrice] = input.spread;
    markets.push({
      key: "spreads",
      outcomes: [
        { name: home, price: homePrice, point },
        { name: away, price: awayPrice, point: -point },
      ],
    });
  }
  if (input.total) {
    const [point, over, under] = input.total;
    markets.push({
      key: "totals",
      outcomes: [
        { name: "Over", price: over, point },
        { name: "Under", price: under, point },
      ],
    });
  }
  return { key, markets };
}

const lines = (bookmakers: Bookmaker[]) =>
  consensusLines({ homeTeam: home, awayTeam: away, bookmakers });
const find = (result: ReturnType<typeof lines>, market: string, side: string) =>
  result.find((l) => l.market === market && l.side === side);

describe("consensus lines", () => {
  it("uses the number most books agree on, at the median price", () => {
    const result = lines([
      book("a", { spread: [-3.5, -110, -110] }),
      book("b", { spread: [-3.5, -115, -105] }),
      book("c", { spread: [-3.5, -112, -108] }),
      book("d", { spread: [-3, -125, 105] }),
    ]);
    expect(find(result, "spread", "home")).toMatchObject({ point: -3.5, price: -112 });
    expect(find(result, "spread", "away")).toMatchObject({ point: 3.5, price: -108 });
  });

  it("breaks a tie toward the evenly priced number", () => {
    const result = lines([
      book("a", { total: [47.5, -110, -110] }),
      book("b", { total: [48.5, 120, -140] }),
    ]);
    expect(find(result, "total", "over")).toMatchObject({ point: 47.5, price: -110 });
  });

  it("removes the house's cut from the win chance", () => {
    const result = lines([book("a", { spread: [-3.5, -110, -110] })]);
    expect(find(result, "spread", "home")?.fairProb).toBeCloseTo(0.5);
    const ml = lines([book("a", { ml: [-200, 170] })]);
    const homeProb = find(ml, "moneyline", "home")!.fairProb;
    const awayProb = find(ml, "moneyline", "away")!.fairProb;
    expect(homeProb + awayProb).toBeCloseTo(1);
    expect(homeProb).toBeCloseTo(0.6429, 3);
  });

  it("handles a pick'em without producing -0", () => {
    const result = lines([book("a", { spread: [0, -110, -110] })]);
    expect(Object.is(find(result, "spread", "away")?.point, 0)).toBe(true);
    expect(Object.is(find(result, "spread", "home")?.point, 0)).toBe(true);
  });

  it("skips markets it can't grade or trust", () => {
    const withDraw: Bookmaker = {
      key: "soccer",
      markets: [
        {
          key: "h2h",
          outcomes: [
            { name: home, price: 150 },
            { name: away, price: 180 },
            { name: "Draw", price: 220 },
          ],
        },
      ],
    };
    expect(lines([withDraw])).toEqual([]);
    expect(lines([book("bad", { ml: [50, -20] })])).toEqual([]);
    expect(lines([book("suspended", { ml: [-10000, -10000] })])).toEqual([]);
    expect(lines([])).toEqual([]);
  });

  it("averages the middle two prices when an even number of books agree", () => {
    const result = lines([
      book("a", { ml: [-150, 130] }),
      book("b", { ml: [-170, 140] }),
    ]);
    const price = find(result, "moneyline", "home")!.price;
    expect(price).toBeLessThan(-150);
    expect(price).toBeGreaterThan(-170);
  });
});
