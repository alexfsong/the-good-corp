import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { placeBet, settleGame, startOver, type Offer } from "@/lib/bets";
import type { Db } from "@/lib/db";
import { bet, line, player } from "@/lib/db/schema";
import { refreshOdds } from "@/lib/odds/sync";
import { ALL_SPORTS } from "@/lib/sports";
import { addPlayer, chiefsBills, FakeSource, hoursFrom, START, testDb } from "./helpers";

const nfl = ALL_SPORTS[0];
const before = hoursFrom(START, -5);
const chiefsSpread: Offer = { gameId: "g1", market: "spread", side: "home", point: -3.5, price: -110 };

let db: Db;
beforeEach(async () => {
  db = await testDb();
  await addPlayer(db, "alex");
  await addPlayer(db, "sam");
  const source = new FakeSource();
  source.odds = [chiefsBills()];
  await refreshOdds({ db, source, sports: [nfl], now: before }, nfl);
});

const bankroll = async (id: string) =>
  (await db.select().from(player).where(eq(player.userId, id)))[0].bankrollCents;
const bets = (id: string) => db.select().from(bet).where(eq(bet.userId, id));

describe("placing a bet", () => {
  it("takes the stake and records the odds shown", async () => {
    const result = await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 2500 }, before);
    expect(result).toEqual({ ok: true, bankrollCents: 97_500 });
    expect(await bankroll("alex")).toBe(97_500);
    const [placed] = await bets("alex");
    expect(placed).toMatchObject({ point: -3.5, price: -110, stakeCents: 2500, status: "open" });
    expect(placed.fairProb).toBeCloseTo(0.5);
  });

  it("rejects stakes that aren't whole dollars of at least $1", async () => {
    for (const stakeCents of [0, -500, 50, 150, 2500.5, NaN, Infinity]) {
      const result = await placeBet(db, "alex", { ...chiefsSpread, stakeCents }, before);
      expect(result).toEqual({ ok: false, reason: "stake" });
    }
    expect(await bankroll("alex")).toBe(100_000);
  });

  it("rejects a stake bigger than the bankroll and leaves nothing behind", async () => {
    const result = await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 100_100 }, before);
    expect(result).toEqual({ ok: false, reason: "funds" });
    expect(await bets("alex")).toHaveLength(0);
    expect(await bankroll("alex")).toBe(100_000);
  });

  it("allows one pick per market, on either side", async () => {
    await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 1000 }, before);
    const again = await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 1000 }, before);
    expect(again).toEqual({ ok: false, reason: "duplicate" });
    const hedge = await placeBet(
      db,
      "alex",
      { ...chiefsSpread, side: "away", point: 3.5, stakeCents: 1000 },
      before,
    );
    expect(hedge).toEqual({ ok: false, reason: "duplicate" });
    const total = await placeBet(
      db,
      "alex",
      { gameId: "g1", market: "total", side: "over", point: 47.5, price: -110, stakeCents: 1000 },
      before,
    );
    expect(total.ok).toBe(true);
    expect(await bankroll("alex")).toBe(98_000);
  });

  it("shows the new line instead of filling at a price the player didn't see", async () => {
    await db.update(line).set({ point: -4.5, price: -105 }).where(eq(line.side, "home"));
    const result = await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 1000 }, before);
    expect(result).toEqual({
      ok: false,
      reason: "moved",
      point: -4.5,
      price: -105,
      fairProb: expect.closeTo(0.5),
    });
    expect(await bankroll("alex")).toBe(100_000);
  });

  it("closes at the start and when odds go stale", async () => {
    const atStart = await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 1000 }, START);
    expect(atStart).toEqual({ ok: false, reason: "started" });

    await db.update(line).set({ updatedAt: hoursFrom(before, -31) });
    const stale = await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 1000 }, before);
    expect(stale).toEqual({ ok: false, reason: "unavailable" });

    const missing = await placeBet(db, "alex", { ...chiefsSpread, gameId: "nope", stakeCents: 1000 }, before);
    expect(missing).toEqual({ ok: false, reason: "unavailable" });
  });

  it("can't spend the same money twice at once", async () => {
    const offers: Offer[] = [
      chiefsSpread,
      { gameId: "g1", market: "total", side: "over", point: 47.5, price: -110 },
      { gameId: "g1", market: "moneyline", side: "home", point: null, price: -180 },
    ];
    const results = await Promise.all(
      offers.map((offer) => placeBet(db, "alex", { ...offer, stakeCents: 60_000 }, before)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await bankroll("alex")).toBe(40_000);
    expect(await bets("alex")).toHaveLength(1);
  });
});

describe("settling a game", () => {
  it("pays winners, keeps losing stakes, and only runs once", async () => {
    await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 11_000 }, before);
    await placeBet(
      db,
      "alex",
      { gameId: "g1", market: "total", side: "under", point: 47.5, price: -110, stakeCents: 1000 },
      before,
    );
    await placeBet(
      db,
      "sam",
      { gameId: "g1", market: "moneyline", side: "away", point: null, price: 150, stakeCents: 2000 },
      before,
    );

    const final = { homeScore: 31, awayScore: 24 };
    expect(await settleGame(db, "g1", final)).toBe(3);
    expect(await settleGame(db, "g1", final)).toBe(0);

    // Alex: +$100 on the spread, -$10 on the under.
    expect(await bankroll("alex")).toBe(100_000 + 10_000 - 1_000);
    expect(await bankroll("sam")).toBe(98_000);
    const byMarket = Object.fromEntries((await bets("alex")).map((b) => [b.market, b]));
    expect(byMarket.spread).toMatchObject({ status: "won", payoutCents: 21_000 });
    expect(byMarket.total).toMatchObject({ status: "lost", payoutCents: 0 });
  });

  it("returns every stake when a game is called off", async () => {
    await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 5000 }, before);
    await settleGame(db, "g1", "void");
    expect(await bankroll("alex")).toBe(100_000);
    expect((await bets("alex"))[0]).toMatchObject({ status: "void", payoutCents: 5000 });
  });

  it("pays once when two runs overlap", async () => {
    await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 11_000 }, before);
    const final = { homeScore: 31, awayScore: 24 };
    await Promise.all([settleGame(db, "g1", final), settleGame(db, "g1", final)]);
    expect(await bankroll("alex")).toBe(110_000);
  });
});

describe("starting over", () => {
  it("only helps someone who is nearly out, counting open bets", async () => {
    expect(await startOver(db, "alex")).toBe(false);
    await placeBet(db, "alex", { ...chiefsSpread, stakeCents: 95_000 }, before);
    expect(await startOver(db, "alex")).toBe(false);

    await settleGame(db, "g1", { homeScore: 20, awayScore: 24 });
    expect(await bankroll("alex")).toBe(5_000);
    expect(await startOver(db, "alex")).toBe(true);
    const [row] = await db.select().from(player).where(eq(player.userId, "alex"));
    expect(row).toMatchObject({ bankrollCents: 100_000, restarts: 1 });
    expect(await startOver(db, "alex")).toBe(false);
  });
});
