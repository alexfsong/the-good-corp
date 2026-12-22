/**
 * Decides when to spend odds credits.
 *
 * The Odds API sells a monthly credit allowance that resets on the 1st (UTC).
 * We space out calls by what the credits left can afford until then, so quiet
 * days buy more frequent updates later. It needs no setup and adapts to any
 * plan, from 500 free credits to millions.
 */
export type Quota = { remaining: number; used: number; checkedAt: Date };

type Input = {
  quota: Quota | null;
  /** How many sports share the credits. */
  sports: number;
  lastFetchedAt: Date | null;
  now: Date;
};

/** One credit per market, and we ask for three. */
export const ODDS_COST = 3;
export const SCORES_COST = 2;

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

/** Share of the credits that goes to odds. The rest pays for grading. */
const ODDS_SHARE = 0.6;
/** Games only finish during about this much of the day, so grading can run faster then. */
const GRADING_DUTY = 0.3;

/** Bets close on a line that hasn't been refreshed for this long. */
export const MAX_LINE_AGE = 30 * HOUR;

/** Milliseconds to leave between odds refreshes for one sport. */
export function oddsInterval({ quota, sports, now }: Omit<Input, "lastFetchedAt">): number {
  const rate = creditsPerMs(quota, now);
  return clamp((ODDS_COST * sports) / (rate * ODDS_SHARE), 10 * MINUTE, 24 * HOUR);
}

/** Milliseconds to leave between score checks for one sport. */
export function scoresInterval({ quota, sports, now }: Omit<Input, "lastFetchedAt">): number {
  const rate = creditsPerMs(quota, now);
  return clamp(
    ((SCORES_COST * sports) / (rate * (1 - ODDS_SHARE))) * GRADING_DUTY,
    15 * MINUTE,
    6 * HOUR,
  );
}

export function shouldFetchOdds(input: Input): boolean {
  const { quota, now, lastFetchedAt } = input;
  if (isCurrent(quota, now) && quota.remaining < ODDS_COST + gradingReserve(now)) return false;
  return lastFetchedAt === null || now.getTime() - lastFetchedAt.getTime() >= oddsInterval(input);
}

/** Only ask this when a game with open bets should have finished. */
export function shouldFetchScores(input: Input): boolean {
  const { quota, now, lastFetchedAt } = input;
  if (isCurrent(quota, now) && quota.remaining < SCORES_COST) return false;
  return lastFetchedAt === null || now.getTime() - lastFetchedAt.getTime() >= scoresInterval(input);
}

/** Odds stop before credits run out, so finished games can still be graded. */
function gradingReserve(now: Date): number {
  return Math.min(20, Math.ceil((msUntilReset(now) / (24 * HOUR)) * 2 * SCORES_COST));
}

/** Credits we can spend per millisecond from now until the reset. */
function creditsPerMs(quota: Quota | null, now: Date): number {
  // Last month's numbers say nothing about this month, so check in right away.
  if (!isCurrent(quota, now)) return Infinity;
  return quota.remaining / msUntilReset(now);
}

function msUntilReset(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - now.getTime();
}

function isCurrent(quota: Quota | null, now: Date): quota is Quota {
  return (
    quota !== null &&
    quota.checkedAt.getUTCFullYear() === now.getUTCFullYear() &&
    quota.checkedAt.getUTCMonth() === now.getUTCMonth()
  );
}

function clamp(value: number, min: number, max: number): number {
  // Zero credits left gives Infinity or NaN, which both mean "wait as long as possible".
  if (Number.isNaN(value)) return max;
  return Math.min(max, Math.max(min, value));
}
