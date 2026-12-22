import { beforeEach, describe, expect, it } from "vitest";
import { placeBet, settleGame } from "@/lib/bets";
import type { Db } from "@/lib/db";
import { bet, game } from "@/lib/db/schema";
import { acceptInvite } from "@/lib/friends";
import { sampleSource } from "@/lib/odds/sample";
import type { OddsSource } from "@/lib/odds/source";
import { refreshOdds } from "@/lib/odds/sync";
import { getBoard, getLeaderboard, getOddsStatus, getPicks, getProfile } from "@/lib/queries";
import { ALL_SPORTS } from "@/lib/sports";
import { addPlayer, chiefsBills, FakeSource, hoursFrom, NFL, START, testDb } from "./helpers";

const nfl = ALL_SPORTS[0];
const before = hoursFrom(START, -5);
const alex = { id: "alex", username: "alex" };

let db: Db;
let source: FakeSource;
beforeEach(async () => {
  db = await testDb();
  for (const id of ["alex", "sam", "stranger"]) await addPlayer(db, id);
  await acceptInvite(db, "alex", "invite-sam");
  source = new FakeSource();
  source.odds = [chiefsBills(), chiefsBills({ id: "g2", startsAt: hoursFrom(START, 24 * 20) })];
  await refreshOdds({ db, source, sports: [nfl], now: before }, nfl);
});

const pick = (userId: string, side: "home" | "away") =>
  placeBet(
    db,
    userId,
    { gameId: "g1", market: "spread", side, point: side === "home" ? -3.5 : 3.5, price: -110, stakeCents: 1000 },
    before,
  );

/** Adds graded picks without going through odds. */
async function addRecord(userId: string, sport: string, results: ("won" | "lost" | "push")[], fairProb = 0.5) {
  for (const [i, status] of results.entries()) {
    const gameId = `${userId}-${sport}-${i}`;
    await db.insert(game).values({
      id: gameId, sport, homeTeam: "A", awayTeam: "B", startsAt: before, status: "final", homeScore: 1, awayScore: 0,
    });
    await db.insert(bet).values({
      id: gameId, userId, gameId, market: "moneyline", side: "home", price: 100, fairProb, stakeCents: 1000, status,
      payoutCents: status === "won" ? 2000 : status === "push" ? 1000 : 0, settledAt: before,
    });
  }
}

describe("the board", () => {
  it("shows this week's games with your picks and friends' picks, but not strangers'", async () => {
    await pick("alex", "home");
    await pick("sam", "away");
    await pick("stranger", "away");
    const board = await getBoard(db, alex, NFL, source, before);
    expect(board.map((g) => g.id)).toEqual(["g1"]);
    expect(board[0].lines).toHaveLength(6);
    expect(board[0].yours.map((p) => p.side)).toEqual(["home"]);
    expect(board[0].friends.map((p) => p.person.username)).toEqual(["sam"]);
  });

  it("drops games once they start", async () => {
    expect(await getBoard(db, alex, NFL, source, START)).toEqual([]);
  });

  it("hides lines that are too old to bet on", async () => {
    expect(await getBoard(db, alex, NFL, source, hoursFrom(before, -1))).toHaveLength(1);
    source.odds = [chiefsBills({ id: "g3", startsAt: hoursFrom(START, 48) })];
    await refreshOdds({ db, source, sports: [nfl], now: hoursFrom(before, 2) }, nfl);
    expect(await getBoard(db, alex, NFL, source, hoursFrom(before, 40))).toEqual([]);
  });
});

describe("made-up games", () => {
  it("never appear next to real ones", async () => {
    const sample = sampleSource(() => before);
    expect(await getOddsStatus(db, NFL, sample)).toEqual({ fetchedAt: null, failed: false });
    await refreshOdds({ db, source: sample, sports: [nfl], now: before }, nfl);

    const madeUp = async (from: OddsSource) =>
      (await getBoard(db, alex, NFL, from, before)).map((g) => g.id.startsWith("sample-"));
    expect(new Set(await madeUp(sample))).toEqual(new Set([true]));
    expect(await madeUp(source)).toEqual([false]);

    // The last refresh wasn't for real games, so the page should say it's getting them.
    expect(await getOddsStatus(db, NFL, sample)).toEqual({ fetchedAt: before, failed: false });
    expect(await getOddsStatus(db, NFL, source)).toEqual({ fetchedAt: null, failed: false });
  });
});

describe("records", () => {
  it("counts wins, pushes and profit by sport", async () => {
    await addRecord("alex", NFL, ["won", "won", "lost", "push"]);
    await addRecord("alex", "basketball_nba", ["lost"], 0.25);
    const profile = await getProfile(db, "alex");
    expect(profile.overall).toMatchObject({ graded: 4, wins: 2, pushes: 1, profitCents: 0 });
    expect(profile.overall.expected).toBeCloseTo(1.75);
    expect(profile.overall.variance).toBeCloseTo(0.9375);
    expect(profile.bySport.map((s) => s.sport)).toEqual([NFL, "basketball_nba"]);
    expect(profile.bySport[0].record).toMatchObject({ graded: 3, wins: 2, profitCents: 1000 });
  });

  it("splits open and settled picks", async () => {
    await pick("alex", "home");
    expect(await getPicks(db, ["alex"], { limit: 10, open: true })).toHaveLength(1);
    expect((await getProfile(db, "alex")).openStakeCents).toBe(1000);
    await settleGame(db, "g1", { homeScore: 30, awayScore: 20 });
    expect(await getPicks(db, ["alex"], { limit: 10, open: true })).toHaveLength(0);
    const [settled] = await getPicks(db, ["alex"], { limit: 10, open: false });
    expect(settled).toMatchObject({ status: "won", game: { homeScore: 30 } });
  });
});

describe("the leaderboard", () => {
  it("only includes friends, and ranks people once they have 10 graded picks", async () => {
    await addRecord("alex", NFL, Array(3).fill("won"));
    await addRecord("sam", NFL, [...Array(6).fill("won"), ...Array(4).fill("lost")]);
    await addRecord("stranger", NFL, Array(20).fill("won"));
    const board = await getLeaderboard(db, alex, { by: "knowledge" });
    expect(board.map((s) => [s.person.username, s.rank])).toEqual([["sam", 1], ["alex", null]]);

    const profit = await getLeaderboard(db, alex, { by: "profit" });
    expect(profit.map((s) => [s.person.username, s.rank])).toEqual([["alex", 1], ["sam", 2]]);
  });

  it("shares a rank on a tie and filters by sport", async () => {
    await addRecord("alex", NFL, [...Array(5).fill("won"), ...Array(5).fill("lost")]);
    await addRecord("sam", NFL, [...Array(5).fill("won"), ...Array(5).fill("lost")]);
    const tied = await getLeaderboard(db, alex, { by: "knowledge", sport: NFL });
    expect(tied.map((s) => s.rank)).toEqual([1, 1]);
    const nba = await getLeaderboard(db, alex, { by: "knowledge", sport: "basketball_nba" });
    expect(nba.every((s) => s.rank === null && s.record.graded === 0)).toBe(true);
  });
});
