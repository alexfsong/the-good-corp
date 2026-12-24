import type { ShareSide } from "../betting/shares";

/** What we charge on every share bought or sold. */
export const OUR_FEE_CENTS = 1;

export type TradeKind = "buy" | "sell";

/**
 * About what Kalshi charges: 7% of the price times the chance of losing, rounded
 * up to a cent. A few markets have their own rate, so the receipt says "about".
 */
export function kalshiFeeCents(shares: number, priceCents: number): number {
  const fee = (7 * shares * priceCents * (100 - priceCents)) / 10_000;
  // Rounding first keeps something like 7.000000000001 from becoming 8.
  return Math.ceil(Number(fee.toFixed(6)));
}

export type Receipt = {
  sharesCents: number;
  kalshiCents: number;
  oursCents: number;
  /** What leaves your balance when buying, or lands in it when selling. */
  totalCents: number;
};

export function receipt(kind: TradeKind, shares: number, priceCents: number): Receipt {
  const sharesCents = Math.round(shares * priceCents);
  const kalshiCents = kalshiFeeCents(shares, priceCents);
  const oursCents = shares * OUR_FEE_CENTS;
  const fees = kalshiCents + oursCents;
  return {
    sharesCents,
    kalshiCents,
    oursCents,
    totalCents: kind === "buy" ? sharesCents + fees : sharesCents - fees,
  };
}

/** The most shares an amount buys with every fee included. */
export function sharesFor(amountCents: number, priceCents: number): number {
  let shares = Math.floor(amountCents / (priceCents + OUR_FEE_CENTS));
  while (shares > 0 && receipt("buy", shares, priceCents).totalCents > amountCents) shares--;
  return shares;
}

/**
 * Kalshi keeps one list of offers per market, all in terms of "yes". Buying "no"
 * at 40¢ is the same as selling "yes" at 60¢.
 */
export function toBook(kind: TradeKind, side: ShareSide, priceCents: number) {
  return {
    side: (kind === "buy") === (side === "yes") ? ("bid" as const) : ("ask" as const),
    priceCents: side === "yes" ? priceCents : 100 - priceCents,
  };
}

/** "Denver" or "Not Denver" */
export function describeSide({ side, name }: { side: ShareSide; name: string }): string {
  return side === "yes" ? name : `Not ${name}`;
}
