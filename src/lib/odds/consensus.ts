import { americanToDecimal, decimalToAmerican, isValidAmerican } from "../betting/odds";
import type { Line, Market, Side } from "../betting/types";

export type Bookmaker = {
  key: string;
  markets: {
    key: string;
    outcomes: { name: string; price: number; point?: number | null }[];
  }[];
};

type Quote = {
  /** Groups quotes at the same number. The home spread, the total, or 0 for a moneyline. */
  number: number;
  prices: [number, number];
};

const MARKET_KEYS: Record<Market, string> = {
  spread: "spreads",
  total: "totals",
  moneyline: "h2h",
};

/**
 * Turns many bookmakers' prices into one line per market: the number most books
 * are using, at the median price among those books.
 */
export function consensusLines(event: {
  homeTeam: string;
  awayTeam: string;
  bookmakers: Bookmaker[];
}): Line[] {
  return (["spread", "total", "moneyline"] as const).flatMap((market) => {
    const quotes = event.bookmakers.flatMap((book) => {
      const quote = readQuote(market, book, event.homeTeam, event.awayTeam);
      return quote ? [quote] : [];
    });
    return linesFromQuotes(market, quotes);
  });
}

function readQuote(
  market: Market,
  book: Bookmaker,
  homeTeam: string,
  awayTeam: string,
): Quote | null {
  const outcomes = book.markets.find((m) => m.key === MARKET_KEYS[market])?.outcomes;
  // Anything but two outcomes, such as a soccer draw, isn't a market we can grade.
  if (!outcomes || outcomes.length !== 2) return null;

  const [firstName, secondName] =
    market === "total" ? ["Over", "Under"] : [homeTeam, awayTeam];
  const first = outcomes.find((o) => o.name === firstName);
  const second = outcomes.find((o) => o.name === secondName);
  if (!first || !second) return null;
  if (!isValidAmerican(first.price) || !isValidAmerican(second.price)) return null;

  if (market === "moneyline") {
    return { number: 0, prices: [first.price, second.price] };
  }

  if (typeof first.point !== "number" || typeof second.point !== "number") return null;
  const matches =
    market === "total" ? first.point === second.point : first.point === -second.point;
  if (!matches) return null;
  return { number: first.point, prices: [first.price, second.price] };
}

function linesFromQuotes(market: Market, quotes: Quote[]): Line[] {
  if (quotes.length === 0) return [];

  const byNumber = new Map<number, Quote[]>();
  for (const quote of quotes) {
    byNumber.set(quote.number, [...(byNumber.get(quote.number) ?? []), quote]);
  }

  const candidates = [...byNumber.entries()].map(([number, group]) => {
    const first = median(group.map((q) => americanToDecimal(q.prices[0])));
    const second = median(group.map((q) => americanToDecimal(q.prices[1])));
    return { number, books: group.length, first, second };
  });
  // Most books wins. On a tie, take the number priced closest to even.
  candidates.sort(
    (a, b) =>
      b.books - a.books ||
      Math.abs(1 / a.first - 1 / a.second) - Math.abs(1 / b.first - 1 / b.second) ||
      a.number - b.number,
  );
  const best = candidates[0];

  const impliedFirst = 1 / best.first;
  const impliedSecond = 1 / best.second;
  const total = impliedFirst + impliedSecond;
  // Both chances should add up to a little over 100%. Far outside that is bad data.
  if (total < 0.9 || total > 1.3) return [];

  const sides: [Side, Side] = market === "total" ? ["over", "under"] : ["home", "away"];
  const points: [number | null, number | null] =
    market === "moneyline"
      ? [null, null]
      : market === "total"
        ? [best.number, best.number]
        : // Adding 0 turns -0 into 0 for a pick'em.
          [best.number + 0, -best.number + 0];

  return [
    {
      market,
      side: sides[0],
      point: points[0],
      price: decimalToAmerican(best.first),
      fairProb: impliedFirst / total,
    },
    {
      market,
      side: sides[1],
      point: points[1],
      price: decimalToAmerican(best.second),
      fairProb: impliedSecond / total,
    },
  ];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}
