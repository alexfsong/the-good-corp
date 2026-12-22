/** Decimal odds are the total returned per 1 staked, so -110 is 1.909 and +150 is 2.5. */
export function americanToDecimal(american: number): number {
  return american > 0 ? 1 + american / 100 : 1 + 100 / -american;
}

export function decimalToAmerican(decimal: number): number {
  return decimal >= 2
    ? Math.round((decimal - 1) * 100)
    : Math.round(-100 / (decimal - 1));
}

export function isValidAmerican(price: number): boolean {
  return Number.isFinite(price) && Math.abs(price) >= 100;
}

/** Chance of winning implied by a price, before removing the house's cut. */
export function impliedProbability(american: number): number {
  return 1 / americanToDecimal(american);
}

/** Winnings on top of the stake, rounded down to the cent. */
export function profitCents(stakeCents: number, american: number): number {
  const profit =
    american > 0 ? (stakeCents * american) / 100 : (stakeCents * 100) / -american;
  // The epsilon stops results like 9999.999999 from losing a cent.
  return Math.floor(profit + 1e-6);
}

/** Total returned for a winning bet: stake plus winnings. */
export function payoutCents(stakeCents: number, american: number): number {
  return stakeCents + profitCents(stakeCents, american);
}
