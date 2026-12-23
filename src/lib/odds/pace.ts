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
  /** How many sports and questions share the credits. */
  sports: number;
  questions: number;
  lastFetchedAt: Date | null;
  now: Date;
};

/** One credit per market, and we ask for three. */
export const ODDS_COST = 3;
export const SCORES_COST = 2;
export const QUESTION_COST = 1;

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How the credits are split. The rest pays for price checks right before trades. */
const ODDS_SHARE = 0.4;
const SCORES_SHARE = 0.25;
const QUESTIONS_SHARE = 0.25;
/** Games only finish during about this much of the day, so grading can run faster then. */
const GRADING_DUTY = 0.3;

/** Nobody can bet or trade on a price that hasn't been refreshed for this long. */
export const MAX_LINE_AGE = 30 * HOUR;
/** A price this recent is as good as new. */
export const FRESH_FOR = 5 * MINUTE;

/** Milliseconds to leave between odds refreshes for one sport. */
export function oddsInterval({ quota, sports, now }: Pick<Input, "quota" | "sports" | "now">): number {
  const rate = creditsPerMs(quota, now);
  return clamp((ODDS_COST * sports) / (rate * ODDS_SHARE), 10 * MINUTE, DAY);
}

/** Milliseconds to leave between score checks for one sport. */
export function scoresInterval({ quota, sports, now }: Pick<Input, "quota" | "sports" | "now">): number {
  const rate = creditsPerMs(quota, now);
  return clamp(
    ((SCORES_COST * sports) / (rate * SCORES_SHARE)) * GRADING_DUTY,
    15 * MINUTE,
    6 * HOUR,
  );
}

/** Milliseconds to leave between price updates for one question. */
export function questionInterval({ quota, questions, now }: Pick<Input, "quota" | "questions" | "now">): number {
  const rate = creditsPerMs(quota, now);
  return clamp((QUESTION_COST * questions) / (rate * QUESTIONS_SHARE), 10 * MINUTE, DAY);
}

export function shouldFetchOdds(input: Input): boolean {
  return isDue(input, oddsInterval(input)) && canSpend(input, ODDS_COST, gradingReserve(input.now));
}

/** Only ask this when a game with open bets should have finished. */
export function shouldFetchScores(input: Input): boolean {
  const { quota, now } = input;
  if (isCurrent(quota, now) && quota.remaining < SCORES_COST) return false;
  return isDue(input, scoresInterval(input));
}

export function shouldFetchQuestion(input: Input): boolean {
  return isDue(input, questionInterval(input)) && canSpend(input, QUESTION_COST, gamesCost(input));
}

/** Whether to get a fresh price right before a trade. */
export function shouldCheckPrice(input: Input): boolean {
  return isDue(input, FRESH_FOR + 1) && canSpend(input, QUESTION_COST, gamesCost(input));
}

function isDue({ lastFetchedAt, now }: Input, interval: number): boolean {
  return lastFetchedAt === null || now.getTime() - lastFetchedAt.getTime() >= interval;
}

/**
 * Everything gets one update a day before anything gets a second one. When the
 * credits can't cover that, `reserve` is what still comes first.
 */
function canSpend(input: Input, cost: number, reserve: number): boolean {
  const { quota, questions, now } = input;
  if (!isCurrent(quota, now)) return true;
  const everything = gamesCost(input) + daysUntilReset(now) * questions * QUESTION_COST;
  return quota.remaining >= cost + (isDue(input, DAY) ? reserve : everything);
}

/** Odds stop before credits run out, so finished games can still be graded. */
function gradingReserve(now: Date): number {
  return Math.min(20, daysUntilReset(now) * 2 * SCORES_COST);
}

/** Daily odds and results for every sport until the reset. */
function gamesCost({ sports, now }: Input): number {
  return daysUntilReset(now) * sports * (ODDS_COST + SCORES_COST);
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

function daysUntilReset(now: Date): number {
  return Math.ceil(msUntilReset(now) / DAY);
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
