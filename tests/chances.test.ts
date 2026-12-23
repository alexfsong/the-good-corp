import { describe, expect, it } from "vitest";
import { impliedProbability } from "@/lib/betting/odds";
import { consensusChances } from "@/lib/odds/chances";

const book = (prices: { [name: string]: number }) => ({
  key: "book",
  markets: [
    { key: "outrights", outcomes: Object.entries(prices).map(([name, price]) => ({ name, price })) },
  ],
});
const field = { Chiefs: 150, Bills: 200, Eagles: 300, Jets: 900 };
const names = (chances: { name: string }[]) => chances.map((c) => c.name);

describe("chances from bookmakers' prices", () => {
  it("add up to 100%, likeliest first", () => {
    const chances = consensusChances([book(field), book(field)]);
    expect(names(chances)).toEqual(["Chiefs", "Bills", "Eagles", "Jets"]);
    expect(chances.reduce((sum, c) => sum + c.chance, 0)).toBeCloseTo(1);
  });

  it("take more of the bookmaker's cut off longshots", () => {
    const chances = consensusChances([book(field), book(field)]);
    const kept = chances.map((c) => c.chance / impliedProbability(field[c.name as keyof typeof field]));
    expect(kept[0]).toBeLessThan(1);
    expect(kept).toEqual([...kept].sort((a, b) => b - a));
  });

  it("use the middle price, so one odd bookmaker doesn't move them much", () => {
    const usual = consensusChances([book(field), book(field), book(field)]);
    const odd = { Chiefs: 900, Bills: 200, Eagles: 300, Jets: 150 };
    const withOdd = consensusChances([book(field), book(field), book(odd)]);
    expect(withOdd[0].chance).toBeCloseTo(usual[0].chance, 2);
  });

  it("skip bookmakers that only list some of the names", () => {
    const favorites = { Chiefs: 150, Bills: 200 };
    const chances = consensusChances([book(field), book(field), book(favorites)]);
    expect(names(chances)).toHaveLength(4);
    expect(chances[0].chance).toBeCloseTo(consensusChances([book(field), book(field)])[0].chance);
  });

  it("drop a name once most bookmakers have", () => {
    const withoutJets = { Chiefs: 140, Bills: 190, Eagles: 280 };
    const chances = consensusChances([book(withoutJets), book(withoutJets), book(field)]);
    expect(names(chances)).toEqual(["Chiefs", "Bills", "Eagles"]);
    expect(chances.reduce((sum, c) => sum + c.chance, 0)).toBeCloseTo(1);
  });

  it("match names that bookmakers write differently", () => {
    const chances = consensusChances([
      book({ "J.D. Vance": 100, "José Ruiz": 100 }),
      book({ "J. D. Vance": 100, "Jose Ruiz": 100 }),
    ]);
    expect(names(chances)).toEqual(["J.D. Vance", "José Ruiz"]);
  });

  it("need two bookmakers with full lists", () => {
    expect(consensusChances([])).toEqual([]);
    expect(consensusChances([book(field)])).toEqual([]);
    expect(consensusChances([book(field), book({ Chiefs: 150 })])).toEqual([]);
    expect(consensusChances([{ key: "book", markets: [] }, book(field)])).toEqual([]);
  });
});
