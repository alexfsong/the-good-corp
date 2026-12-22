/**
 * Ball knowledge.
 *
 * Every price implies a chance of winning. We add up those chances to get the
 * wins the odds expected from your picks, then compare that with your real wins.
 * Stake size never matters, and picking a heavy favorite earns little because
 * the odds already expected it to win.
 *
 * 50 means you did exactly what the odds predicted. Other scores are roughly the
 * share of people guessing at random whom you would beat.
 */
export type PickStats = {
  /** Picks that won or lost. Pushes and voids don't count. */
  graded: number;
  wins: number;
  /** Sum of fair win probabilities. */
  expected: number;
  /** Sum of p * (1 - p). */
  variance: number;
};

/** Everyone starts as if they'd made 20 average coin-flip picks, so one win can't top the table. */
const PRIOR_VARIANCE = 5;

/** Below this many graded picks, a score is mostly luck. */
export const MIN_RANKED_PICKS = 10;

export function ballKnowledge(stats: Omit<PickStats, "graded">): number {
  const z =
    (stats.wins - stats.expected) / Math.sqrt(stats.variance + PRIOR_VARIANCE);
  return Math.min(99, Math.max(1, Math.round(normalCdf(z) * 100)));
}

export function verdict(score: number, graded: number): string {
  if (graded === 0) return "No picks graded yet";
  if (graded < MIN_RANKED_PICKS) {
    const left = MIN_RANKED_PICKS - graded;
    return `${left} more graded ${left === 1 ? "pick" : "picks"} to get ranked`;
  }
  if (score >= 85) return "Knows ball";
  if (score >= 65) return "Might know ball";
  if (score >= 40) return "About as sharp as the odds";
  if (score >= 20) return "Shaky ball knowledge";
  return "Does not know ball";
}

/** Abramowitz and Stegun 7.1.26, accurate to about 1e-7. */
function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}
