import { describe, expect, it } from "vitest";
import {
  FRESH_FOR,
  HOUR,
  oddsInterval,
  questionInterval,
  scoresInterval,
  shouldCheckPrice,
  shouldFetchOdds,
  shouldFetchQuestion,
  shouldFetchScores,
  type Quota,
} from "@/lib/odds/pace";

const midMonth = new Date("2027-01-16T12:00:00Z");
const hoursBefore = (now: Date, hours: number) => new Date(now.getTime() - hours * HOUR);
const plan = (size: number, remaining: number, checkedAt = midMonth): Quota => ({
  remaining,
  used: size - remaining,
  checkedAt,
});

/**
 * Someone opens the app every 5 minutes all month, games finish for 6 hours
 * every day, and trades come 10 minutes apart, each wanting a fresh price.
 */
function simulateMonth(size: number, sports: number, tradesPerDay = 10) {
  const questions = 4;
  const start = Date.UTC(2027, 0, 1);
  const end = Date.UTC(2027, 1, 1);
  const lastOdds: (Date | null)[] = Array(sports).fill(null);
  const lastScores: (Date | null)[] = Array(sports).fill(null);
  const lastPrices: (Date | null)[] = Array(questions).fill(null);
  let quota: Quota | null = null;
  let used = 0;
  let priceChecks = 0;
  let longestOddsGap = 0;
  let longestGradingGap = 0;
  let longestPriceGap = 0;

  const spend = (cost: number, now: Date) => {
    used += cost;
    quota = plan(size, size - used, now);
  };

  for (let t = start; t < end; t += 5 * 60_000) {
    const now = new Date(t);
    for (let sport = 0; sport < sports; sport++) {
      if (now.getUTCHours() < 6) {
        if (shouldFetchScores({ quota, sports, questions, lastFetchedAt: lastScores[sport], now })) {
          spend(2, now);
          lastScores[sport] = now;
        } else {
          const since = t - (lastScores[sport]?.getTime() ?? start);
          if (since < 12 * HOUR) longestGradingGap = Math.max(longestGradingGap, since);
        }
      }
      if (shouldFetchOdds({ quota, sports, questions, lastFetchedAt: lastOdds[sport], now })) {
        spend(3, now);
        if (lastOdds[sport]) {
          longestOddsGap = Math.max(longestOddsGap, t - lastOdds[sport]!.getTime());
        }
        lastOdds[sport] = now;
      }
    }
    for (let q = 0; q < questions; q++) {
      const last = lastPrices[q];
      const input = { quota, sports, questions, lastFetchedAt: last, now };
      const minute = ((t - start) / 60_000) % (24 * 60);
      const isTrade = q === 0 && minute % 10 === 0 && minute < tradesPerDay * 10;
      const isCheck = isTrade && shouldCheckPrice(input);
      if (isCheck) priceChecks++;
      if (isCheck || shouldFetchQuestion(input)) {
        spend(1, now);
        if (last) longestPriceGap = Math.max(longestPriceGap, t - last.getTime());
        lastPrices[q] = now;
      }
    }
  }
  for (const last of lastOdds) longestOddsGap = Math.max(longestOddsGap, end - last!.getTime());
  for (const last of lastPrices) longestPriceGap = Math.max(longestPriceGap, end - last!.getTime());
  return { used, priceChecks, longestOddsGap, longestGradingGap, longestPriceGap };
}

describe("credit pacing", () => {
  it("spaces calls by what the remaining credits can afford", () => {
    const input = { sports: 2, now: midMonth };
    const rich = oddsInterval({ ...input, quota: plan(500, 450) });
    const poor = oddsInterval({ ...input, quota: plan(500, 150) });
    expect(rich).toBeLessThan(poor);
    expect(scoresInterval({ ...input, quota: plan(500, 450) })).toBeLessThan(rich);
  });

  it("never refreshes odds more than every 10 minutes or less than daily", () => {
    const input = { sports: 1, now: midMonth };
    expect(oddsInterval({ ...input, quota: plan(5_000_000, 5_000_000) })).toBe(HOUR / 6);
    expect(oddsInterval({ ...input, quota: plan(500, 1) })).toBe(24 * HOUR);
    expect(oddsInterval({ ...input, quota: plan(500, 0) })).toBe(24 * HOUR);
  });

  it("checks right away when it has never run or a new month has started", () => {
    const december = plan(500, 0, new Date("2026-12-31T23:00:00Z"));
    const now = new Date("2027-01-01T00:30:00Z");
    const input = { sports: 2, questions: 4, now };
    expect(shouldFetchOdds({ ...input, quota: null, lastFetchedAt: null })).toBe(true);
    expect(shouldFetchOdds({ ...input, quota: december, lastFetchedAt: hoursBefore(now, 1) })).toBe(true);
    expect(shouldFetchScores({ ...input, quota: december, lastFetchedAt: hoursBefore(now, 1) })).toBe(true);
  });

  it("keeps credits back for grading", () => {
    const input = { sports: 2, questions: 4, now: midMonth, lastFetchedAt: null };
    expect(shouldFetchOdds({ ...input, quota: plan(500, 22) })).toBe(false);
    expect(shouldFetchQuestion({ ...input, quota: plan(500, 22) })).toBe(false);
    expect(shouldFetchScores({ ...input, quota: plan(500, 22) })).toBe(true);
    expect(shouldFetchScores({ ...input, quota: plan(500, 1) })).toBe(false);
  });

  it("gives everything one update a day before anything gets a second one", () => {
    // Sixteen days left, at five credits a day for one sport and four for four questions.
    const enough = plan(500, 16 * 9 + 3);
    const short = plan(500, 16 * 9 + 2);
    const input = { sports: 1, questions: 4, now: midMonth };
    const early = { ...input, lastFetchedAt: hoursBefore(midMonth, 23) };
    const due = { ...input, lastFetchedAt: hoursBefore(midMonth, 24) };
    expect(shouldFetchOdds({ ...early, quota: enough })).toBe(true);
    expect(shouldFetchOdds({ ...early, quota: short })).toBe(false);
    expect(shouldFetchOdds({ ...due, quota: short })).toBe(true);
    expect(shouldFetchQuestion({ ...due, quota: short })).toBe(true);
    // When there isn't enough for everything, games come before questions.
    expect(shouldFetchQuestion({ ...due, quota: plan(500, 16 * 5) })).toBe(false);
    expect(shouldFetchOdds({ ...due, quota: plan(500, 16 * 5) })).toBe(true);
  });

  it("checks a price before a trade, unless it's fresh or credits are short", () => {
    const input = { sports: 2, questions: 4, now: midMonth };
    const old = { ...input, lastFetchedAt: hoursBefore(midMonth, 3) };
    expect(shouldCheckPrice({ ...old, quota: plan(500, 300) })).toBe(true);
    expect(shouldCheckPrice({ ...old, quota: null })).toBe(true);
    expect(shouldCheckPrice({ ...old, quota: plan(500, 16 * 14) })).toBe(false);
    const fresh = { ...input, lastFetchedAt: new Date(midMonth.getTime() - FRESH_FOR) };
    expect(shouldCheckPrice({ ...fresh, quota: plan(500, 300) })).toBe(false);
  });

  it("shares credits between more questions", () => {
    const input = { quota: plan(500, 250), now: midMonth };
    expect(questionInterval({ ...input, questions: 2 })).toBeLessThan(
      questionInterval({ ...input, questions: 4 }),
    );
  });

  it("lasts a busy month on the free plan with two sports and four questions", () => {
    for (const tradesPerDay of [0, 10, 100]) {
      const month = simulateMonth(500, 2, tradesPerDay);
      expect(month.used).toBeLessThanOrEqual(500);
      expect(month.used).toBeGreaterThan(450);
      expect(month.longestOddsGap).toBeLessThanOrEqual(24 * HOUR);
      expect(month.longestPriceGap).toBeLessThanOrEqual(24 * HOUR);
      expect(month.longestGradingGap).toBeLessThanOrEqual(6 * HOUR);
      if (tradesPerDay > 0) expect(month.priceChecks).toBeGreaterThan(60);
    }
  });

  it("keeps five sports fresh on the $30 plan, and checks every trade", () => {
    const month = simulateMonth(20_000, 5);
    expect(month.used).toBeLessThanOrEqual(20_000);
    expect(month.longestOddsGap).toBeLessThanOrEqual(1.5 * HOUR);
    expect(month.longestPriceGap).toBeLessThanOrEqual(HOUR);
    expect(month.longestGradingGap).toBeLessThanOrEqual(0.5 * HOUR);
    expect(month.priceChecks).toBeGreaterThan(290);
  });
});
