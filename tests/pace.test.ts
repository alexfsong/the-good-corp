import { describe, expect, it } from "vitest";
import {
  HOUR,
  oddsInterval,
  scoresInterval,
  shouldFetchOdds,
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

/** Someone opens the app every 5 minutes all month, and games finish for 6 hours every day. */
function simulateMonth(size: number, sports: number) {
  const start = Date.UTC(2027, 0, 1);
  const end = Date.UTC(2027, 1, 1);
  const lastOdds: (Date | null)[] = Array(sports).fill(null);
  const lastScores: (Date | null)[] = Array(sports).fill(null);
  let quota: Quota | null = null;
  let used = 0;
  let longestOddsGap = 0;
  let longestGradingGap = 0;

  const spend = (cost: number, now: Date) => {
    used += cost;
    quota = plan(size, size - used, now);
  };

  for (let t = start; t < end; t += 5 * 60_000) {
    const now = new Date(t);
    for (let sport = 0; sport < sports; sport++) {
      if (now.getUTCHours() < 6) {
        if (shouldFetchScores({ quota, sports, lastFetchedAt: lastScores[sport], now })) {
          spend(2, now);
          lastScores[sport] = now;
        } else {
          const since = t - (lastScores[sport]?.getTime() ?? start);
          if (since < 12 * HOUR) longestGradingGap = Math.max(longestGradingGap, since);
        }
      }
      if (shouldFetchOdds({ quota, sports, lastFetchedAt: lastOdds[sport], now })) {
        spend(3, now);
        if (lastOdds[sport]) {
          longestOddsGap = Math.max(longestOddsGap, t - lastOdds[sport]!.getTime());
        }
        lastOdds[sport] = now;
      }
    }
  }
  for (const last of lastOdds) longestOddsGap = Math.max(longestOddsGap, end - last!.getTime());
  return { used, longestOddsGap, longestGradingGap };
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
    const input = { sports: 2, now };
    expect(shouldFetchOdds({ ...input, quota: null, lastFetchedAt: null })).toBe(true);
    expect(shouldFetchOdds({ ...input, quota: december, lastFetchedAt: hoursBefore(now, 1) })).toBe(true);
    expect(shouldFetchScores({ ...input, quota: december, lastFetchedAt: hoursBefore(now, 1) })).toBe(true);
  });

  it("keeps credits back for grading", () => {
    const input = { sports: 2, now: midMonth, lastFetchedAt: null };
    expect(shouldFetchOdds({ ...input, quota: plan(500, 22) })).toBe(false);
    expect(shouldFetchScores({ ...input, quota: plan(500, 22) })).toBe(true);
    expect(shouldFetchScores({ ...input, quota: plan(500, 1) })).toBe(false);
  });

  it("lasts a busy month on the free plan with two sports", () => {
    const { used, longestOddsGap, longestGradingGap } = simulateMonth(500, 2);
    expect(used).toBeLessThanOrEqual(500);
    expect(used).toBeGreaterThan(350);
    expect(longestOddsGap).toBeLessThanOrEqual(25 * HOUR);
    expect(longestGradingGap).toBeLessThanOrEqual(6 * HOUR);
  });

  it("keeps five sports fresh on the $30 plan", () => {
    const { used, longestOddsGap, longestGradingGap } = simulateMonth(20_000, 5);
    expect(used).toBeLessThanOrEqual(20_000);
    expect(longestOddsGap).toBeLessThanOrEqual(1.25 * HOUR);
    expect(longestGradingGap).toBeLessThanOrEqual(0.5 * HOUR);
  });
});
