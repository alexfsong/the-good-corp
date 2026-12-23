/** Yes pays if it happens, no pays if it doesn't. */
export const SHARE_SIDES = ["yes", "no"] as const;
export type ShareSide = (typeof SHARE_SIDES)[number];

/** What a share pays when it's right. A wrong one pays nothing. */
export const PAYOUT_CENTS = 100;

export type SharePrice = { buy: number; sell: number };

/**
 * Prices in whole cents. You buy one cent above where you can sell, like the gap
 * between buyers and sellers on a real exchange. Null when it's too close to
 * certain to trade.
 */
export function sharePrices(chance: number | null): Record<ShareSide, SharePrice> | null {
  if (chance === null) return null;
  const yes = wholeCents(chance);
  if (yes < 1 || yes > 98) return null;
  return {
    yes: { buy: yes + 1, sell: yes },
    no: { buy: 100 - yes, sell: 99 - yes },
  };
}

/** What a share would fetch at this chance. */
export function shareWorthCents(side: ShareSide, chance: number): number {
  const yes = Math.min(99, wholeCents(chance));
  return side === "yes" ? yes : 99 - yes;
}

function wholeCents(chance: number): number {
  // The epsilon stops 29% from turning into 28.999….
  return Math.floor(chance * 100 + 1e-9);
}
