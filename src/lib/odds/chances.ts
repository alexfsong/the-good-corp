import { impliedProbability, isValidAmerican } from "../betting/odds";
import type { Bookmaker } from "./consensus";

export type Chance = {
  /** The name without spaces, dots or accents, so "J.D. Vance" and "J. D. Vance" match. */
  key: string;
  name: string;
  chance: number;
};

/**
 * Turns many bookmakers' prices on who wins something into one chance each,
 * adding up to 100%. Likeliest first. Empty without at least two full lists,
 * since one bookmaker alone could be out of date.
 */
export function consensusChances(bookmakers: Bookmaker[]): Chance[] {
  const names = new Map<string, string>();
  const lists = bookmakers.flatMap((book) => {
    const implied = new Map<string, number>();
    for (const { name, price } of book.markets.find((m) => m.key === "outrights")?.outcomes ?? []) {
      if (!isValidAmerican(price)) continue;
      const key = nameKey(name);
      implied.set(key, impliedProbability(price));
      if (!names.has(key)) names.set(key, name);
    }
    const chances = removeCut(implied);
    return chances ? [chances] : [];
  });
  if (lists.length < 2) return [];

  const result = [...names].flatMap(([key, name]) => {
    const found = lists.flatMap((list) => list.get(key) ?? []);
    // At least half of them have to offer it. One slow bookmaker shouldn't keep a team alive.
    return found.length * 2 >= lists.length
      ? [{ key, name, chance: median(found) }]
      : [];
  });
  const total = sum(result.map((r) => r.chance));
  return result
    .map((r) => ({ ...r, chance: r.chance / total }))
    .sort((a, b) => b.chance - a.chance || a.key.localeCompare(b.key));
}

/**
 * Bookmakers take a bigger cut on longshots than on favorites. Raising every
 * price to the same power allows for that, and comes closer to what real
 * exchanges say than dividing them all by the same number.
 */
function removeCut(implied: Map<string, number>): Map<string, number> | null {
  const total = sum([...implied.values()]);
  // A full list adds up to a bit over 100%. Under that, some names are missing.
  if (total < 0.98 || total > 1.6) return null;
  let [low, high] = [0.5, 5];
  for (let i = 0; i < 40; i++) {
    const power = (low + high) / 2;
    if (sum([...implied.values()].map((p) => p ** power)) > 1) low = power;
    else high = power;
  }
  return new Map([...implied].map(([key, p]) => [key, p ** high]));
}

function nameKey(name: string): string {
  return name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
