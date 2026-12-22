import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { placeBet } from "@/lib/bets";
import type { Db } from "@/lib/db";
import { bet, feed, game, line, player, quota } from "@/lib/db/schema";
import { sampleSource } from "@/lib/odds/sample";
import type { OddsSource } from "@/lib/odds/source";
import { refreshOdds, refreshScores } from "@/lib/odds/sync";
import { OddsApiError } from "@/lib/odds/the-odds-api";
import { ALL_SPORTS } from "@/lib/sports";
import { addPlayer, bookmaker, chiefsBills, FakeSource, hoursFrom, START, testDb } from "./helpers";

const nfl = ALL_SPORTS[0];
const nba = ALL_SPORTS[1];
const before = hoursFrom(START, -20);

let db: Db;
let source: FakeSource;
beforeEach(async () => {
  db = await testDb();
  source = new FakeSource();
  await addPlayer(db, "alex");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const odds = (now: Date, sport = nfl) => refreshOdds({ db, source, sports: [nfl], now }, sport);
const scores = (now: Date) => refreshScores({ db, source, sports: [nfl, nba], now }, nfl);
const betChiefs = (now = before) =>
  placeBet(
    db,
    "alex",
    { gameId: "g1", market: "spread", side: "home", point: -3.5, price: -110, stakeCents: 1000 },
    now,
  );
const bankroll = async () => (await db.select().from(player))[0].bankrollCents;

describe("refreshing odds", () => {
  it("stores games and all three markets, and remembers the credits", async () => {
    source.odds = [chiefsBills()];
    expect(await odds(before)).toBe("updated");
    expect(await db.select().from(game)).toHaveLength(1);
    expect(await db.select().from(line)).toHaveLength(6);
    expect((await db.select().from(quota))[0]).toMatchObject({ remaining: 19_000, used: 1_000 });
  });

  it("doesn't pay again until the next refresh is due", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    expect(await odds(hoursFrom(before, 0.05))).toBe("skipped");
    expect(source.oddsCalls).toBe(1);
    expect(await odds(hoursFrom(before, 2))).toBe("updated");
    expect(source.oddsCalls).toBe(2);
  });

  it("pays once when many people arrive together", async () => {
    source.odds = [chiefsBills()];
    const ran = await Promise.all(Array.from({ length: 8 }, () => odds(before)));
    expect(ran.filter((result) => result === "updated")).toHaveLength(1);
    expect(source.oddsCalls).toBe(1);
  });

  it("moves lines and kickoff times, and takes down markets the books pulled", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    const later = hoursFrom(START, 3);
    const teams = chiefsBills();
    const onlySpread = bookmaker(teams, { spread: -4.5 });
    onlySpread.markets = onlySpread.markets.filter((m) => m.key === "spreads");
    source.odds = [chiefsBills({ startsAt: later, bookmakers: [onlySpread] })];
    await odds(hoursFrom(before, 2));

    expect((await db.select().from(game))[0].startsAt).toEqual(later);
    const lines = await db.select().from(line);
    expect(lines.map((l) => l.market)).toEqual(["spread", "spread"]);
    expect(lines.find((l) => l.side === "home")?.point).toBe(-4.5);
  });

  it("keeps the closing line once a game starts", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    source.odds = [chiefsBills({ bookmakers: [bookmaker(chiefsBills(), { spread: -14.5 })] })];
    await odds(hoursFrom(START, 1));
    const home = (await db.select().from(line)).find((l) => l.market === "spread" && l.side === "home");
    expect(home?.point).toBe(-3.5);
  });

  it("backs off after a failure and keeps the old lines", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    source.error = new OddsApiError("unavailable", "down");
    const later = hoursFrom(before, 2);
    expect(await odds(later)).toBe("failed");
    expect(await odds(hoursFrom(later, 0.02))).toBe("skipped");
    expect(source.oddsCalls).toBe(2);
    expect(await db.select().from(line)).toHaveLength(6);
    expect((await db.select().from(feed))[0].error).toBe("down");

    source.error = null;
    expect(await odds(hoursFrom(later, 0.1))).toBe("updated");
    expect((await db.select().from(feed))[0].error).toBeNull();
  });

  it("stops asking for odds when credits run out", async () => {
    source.error = new OddsApiError("credits", "out");
    await odds(before);
    source.error = null;
    expect(await odds(hoursFrom(before, 1))).toBe("skipped");
    expect(source.oddsCalls).toBe(1);
  });
});

describe("grading from scores", () => {
  it("doesn't spend credits unless a game with bets should be over", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    await scores(hoursFrom(START, 5));
    expect(source.scoreCalls).toBe(0);

    await betChiefs();
    await scores(hoursFrom(START, 2));
    expect(source.scoreCalls).toBe(0);
    source.finish(chiefsBills(), 31, 24);
    await scores(hoursFrom(START, 4));
    expect(source.scoreCalls).toBe(1);
    expect(await bankroll()).toBe(100_000 + 909);
    await scores(hoursFrom(START, 8));
    expect(source.scoreCalls).toBe(1);
  });

  it("waits for a game that runs long", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    await betChiefs();
    source.scores = [
      {
        id: "g1",
        homeTeam: "Kansas City Chiefs",
        awayTeam: "Buffalo Bills",
        completed: false,
        scores: { "Kansas City Chiefs": 24, "Buffalo Bills": 24 },
      },
    ];
    await scores(hoursFrom(START, 4));
    expect((await db.select().from(bet))[0].status).toBe("open");
    source.scores = [];
    source.finish(chiefsBills(), 27, 24);
    await scores(hoursFrom(START, 5));
    expect((await db.select().from(bet))[0].status).toBe("lost");
  });

  it("grades by team name even if home and away are swapped later", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    await betChiefs();
    const swapped = chiefsBills({ homeTeam: "Buffalo Bills", awayTeam: "Kansas City Chiefs" });
    swapped.bookmakers = [bookmaker(swapped, { spread: 3.5 })];
    source.odds = [swapped];
    await odds(hoursFrom(before, 2));
    const home = (await db.select().from(line)).find((l) => l.market === "spread" && l.side === "home");
    expect(home?.point).toBe(-3.5);

    source.finish(swapped, 10, 30);
    await scores(hoursFrom(START, 4));
    expect((await db.select().from(bet))[0].status).toBe("won");
    expect((await db.select().from(game))[0]).toMatchObject({ homeScore: 30, awayScore: 10 });
  });

  it("refunds a game that never gets a result", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    await betChiefs();
    await scores(hoursFrom(START, 4));
    expect(await bankroll()).toBe(99_000);
    await scores(hoursFrom(START, 97));
    expect(await bankroll()).toBe(100_000);
    expect((await db.select().from(bet))[0].status).toBe("void");
  });

  it("doesn't refund anything while the scores feed is down", async () => {
    source.odds = [chiefsBills()];
    await odds(before);
    await betChiefs();
    source.error = new OddsApiError("unavailable", "down");
    await scores(hoursFrom(START, 97));
    expect((await db.select().from(bet))[0].status).toBe("open");
  });
});

describe("sample games", () => {
  it("offers games, grades them, and refunds them once real odds are connected", async () => {
    let now = new Date("2027-01-05T15:00:00Z");
    const sample = sampleSource(() => now);
    const context = { db, source: sample, sports: [nfl], now };
    expect(await refreshOdds(context, nfl)).toBe("updated");
    const games = (await db.select().from(game)).sort((a, b) => +a.startsAt - +b.startsAt);
    expect(games.length).toBeGreaterThan(10);

    for (const g of [games[0], games.at(-1)!]) {
      const [l] = await db.select().from(line).where(eq(line.gameId, g.id));
      const placed = await placeBet(db, "alex", { ...l, stakeCents: 1000 }, now);
      expect(placed.ok).toBe(true);
    }
    now = hoursFrom(games[0].startsAt, 4);
    expect(await refreshScores({ ...context, now }, nfl)).toBe("updated");
    const first = (await db.select().from(bet).where(eq(bet.gameId, games[0].id)))[0];
    expect(["won", "lost", "push"]).toContain(first.status);

    source.odds = [];
    await refreshOdds({ db, source, sports: [nfl], now: hoursFrom(now, 30) }, nfl);
    const last = (await db.select().from(bet).where(eq(bet.gameId, games.at(-1)!.id)))[0];
    expect(last.status).toBe("void");
  });

  it("switches every sport as soon as a key is added or removed, however slow the usual pace", async () => {
    const sample = sampleSource(() => before);
    const sports = [nfl, nba];
    const refreshAll = async (from: OddsSource, now: Date) => {
      const results = [];
      for (const sport of sports) results.push(await refreshOdds({ db, source: from, sports, now }, sport));
      return results;
    };
    source.credits = { remaining: 400, used: 100 };

    expect(await refreshAll(sample, before)).toEqual(["updated", "updated"]);
    expect(await refreshAll(source, hoursFrom(before, 0.25))).toEqual(["updated", "updated"]);
    expect(await refreshAll(source, hoursFrom(before, 0.5))).toEqual(["skipped", "skipped"]);
    expect(await refreshAll(sample, hoursFrom(before, 0.75))).toEqual(["updated", "updated"]);
  });
});
