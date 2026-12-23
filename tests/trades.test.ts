import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { startOver } from "@/lib/bets";
import type { ShareSide } from "@/lib/betting/shares";
import type { Db } from "@/lib/db";
import { game, holding, player } from "@/lib/db/schema";
import { refreshQuestion } from "@/lib/odds/sync";
import { QUESTIONS, type Question } from "@/lib/questions";
import { ALL_SPORTS } from "@/lib/sports";
import { buyShares, sellShares, settleQuestion, sharesWorthCents } from "@/lib/trades";
import { addPlayer, FakeSource, hoursFrom, NFL, outrights, START, testDb } from "./helpers";

const [superBowl, , collegeFootball, president] = QUESTIONS;
const now = hoursFrom(START, -5);
const CHIEFS = "super-bowl-2027:kansascitychiefs";
const BILLS = "super-bowl-2027:buffalobills";
/** Buy yes at 41¢ and sell at 40¢. Buy no at 60¢ and sell at 59¢. */
const field = { "Kansas City Chiefs": 0.405, "Buffalo Bills": 0.305, "Detroit Lions": 0.185, "New York Jets": 0.105 };

let db: Db;
let source: FakeSource;
beforeEach(async () => {
  db = await testDb();
  source = new FakeSource();
  for (const id of ["alex", "sam"]) await addPlayer(db, id);
  await price(superBowl, field);
});

/** Bookmakers' prices come in. */
async function price(question: Question, chances: { [name: string]: number }, at = now) {
  source.outrights = [outrights(chances)];
  const result = await refreshQuestion({ db, source, sports: [ALL_SPORTS[0]], now: at }, question);
  expect(result).toBe("updated");
}
const order = (shares: number, priceCents: number, side: ShareSide = "yes", outcomeId = CHIEFS) => ({
  outcomeId,
  side,
  shares,
  priceCents,
});
const bankroll = async (id = "alex") =>
  (await db.select().from(player).where(eq(player.userId, id)))[0].bankrollCents;
const holdings = (id = "alex") => db.select().from(holding).where(eq(holding.userId, id));

describe("buying shares", () => {
  it("takes the money and adds up what they cost", async () => {
    expect(await buyShares(db, "alex", order(100, 41), now)).toEqual({ ok: true, bankrollCents: 95_900 });
    await price(superBowl, { ...field, "Kansas City Chiefs": 0.505, "Buffalo Bills": 0.205 }, hoursFrom(now, 1));
    const later = hoursFrom(now, 1);
    expect(await buyShares(db, "alex", order(10, 51), later)).toMatchObject({ ok: true });
    expect(await bankroll()).toBe(95_390);
    expect(await holdings()).toEqual([
      {
        userId: "alex", outcomeId: CHIEFS, side: "yes",
        shares: 110, costCents: 4_610, profitCents: 0, boughtAt: later, closedAt: null,
      },
    ]);
  });

  it("works on either side, but not both at once", async () => {
    expect(await buyShares(db, "alex", order(10, 60, "no"), now)).toMatchObject({ ok: true });
    const other = await buyShares(db, "alex", order(10, 41), now);
    expect(other).toEqual({ ok: false, reason: "opposite" });
    expect(await bankroll()).toBe(99_400);
    // Once they're sold, the other side is fine.
    await sellShares(db, "alex", order(10, 59, "no"), now);
    expect(await buyShares(db, "alex", order(10, 41), now)).toMatchObject({ ok: true });
    expect(await buyShares(db, "alex", order(10, 70, "no", BILLS), now)).toMatchObject({ ok: true });
  });

  it("refuses to spend more than they have", async () => {
    expect(await buyShares(db, "alex", order(2_440, 41), now)).toEqual({ ok: false, reason: "funds" });
    expect(await holdings()).toEqual([]);
    expect(await buyShares(db, "alex", order(2_439, 41), now)).toEqual({ ok: true, bankrollCents: 1 });
  });

  it("can't spend the same money twice at once", async () => {
    const results = await Promise.all(
      [CHIEFS, CHIEFS, CHIEFS].map((id) => buyShares(db, "alex", order(1_500, 41, "yes", id), now)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await bankroll()).toBe(38_500);
    expect((await holdings())[0].shares).toBe(1_500);
  });

  it("needs a whole number of shares", async () => {
    for (const shares of [0, -5, 1.5, NaN, Infinity, 1e300]) {
      const refused = { ok: false, reason: "shares" };
      expect(await buyShares(db, "alex", order(shares, 41), now)).toEqual(refused);
      expect(await sellShares(db, "alex", order(shares, 40), now)).toEqual(refused);
    }
    expect(await bankroll()).toBe(100_000);
  });
});

describe("selling shares", () => {
  it("books the profit on the part that's sold", async () => {
    await buyShares(db, "alex", order(100, 41), now);
    const later = hoursFrom(now, 1);
    await price(superBowl, { ...field, "Kansas City Chiefs": 0.505, "Buffalo Bills": 0.205 }, later);
    expect(await sellShares(db, "alex", order(40, 50), later)).toEqual({ ok: true, bankrollCents: 97_900 });
    expect((await holdings())[0]).toMatchObject({ shares: 60, costCents: 2_460, profitCents: 360, closedAt: null });

    await sellShares(db, "alex", order(60, 50), later);
    expect(await bankroll()).toBe(100_900);
    expect((await holdings())[0]).toMatchObject({ shares: 0, costCents: 0, profitCents: 900, closedAt: later });
  });

  it("loses the gap between buying and selling, and nothing else", async () => {
    for (const [side, buy, sell] of [["yes", 41, 40], ["no", 60, 59]] as const) {
      const start = await bankroll();
      await buyShares(db, "alex", order(7, buy, side), now);
      await sellShares(db, "alex", order(7, sell, side), now);
      expect(await bankroll()).toBe(start - 7);
    }
  });

  it("only sells what they have, even twice at once", async () => {
    const refused = { ok: false, reason: "shares" };
    expect(await sellShares(db, "alex", order(1, 40), now)).toEqual(refused);
    await buyShares(db, "alex", order(10, 41), now);
    await buyShares(db, "sam", order(10, 41), now);
    expect(await sellShares(db, "alex", order(11, 40), now)).toEqual(refused);
    expect(await sellShares(db, "alex", order(10, 59, "no"), now)).toEqual(refused);
    const results = await Promise.all([1, 2, 3].map(() => sellShares(db, "alex", order(10, 40), now)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await bankroll()).toBe(99_990);
    expect((await holdings("sam"))[0].shares).toBe(10);
  });
});

describe("prices", () => {
  it("never fill a trade at one the player didn't see", async () => {
    const moved = { ok: false, reason: "moved", chance: expect.closeTo(0.405, 2) };
    // Paying more than the price isn't fine either.
    for (const seen of [40, 42]) {
      expect(await buyShares(db, "alex", order(10, seen), now)).toEqual({ ...moved, priceCents: 41 });
    }
    expect(await sellShares(db, "alex", order(10, 41), now)).toEqual({ ...moved, priceCents: 40 });
    expect(await bankroll()).toBe(100_000);
  });

  it("don't exist for unknown or eliminated teams", async () => {
    const none = { ok: false, reason: "unavailable" };
    expect(await buyShares(db, "alex", order(1, 41, "yes", "super-bowl-2027:nobody"), now)).toEqual(none);
    expect(await buyShares(db, "alex", order(1, 41, "yes", "nonsense"), now)).toEqual(none);
    const later = hoursFrom(now, 1);
    await price(superBowl, { "Buffalo Bills": 0.6, "Detroit Lions": 0.4 }, later);
    expect(await buyShares(db, "alex", order(1, 1), later)).toEqual(none);
  });

  it("stop at the deadline", async () => {
    const deadline = superBowl.closesAt;
    await price(superBowl, field, hoursFrom(deadline, -0.01));
    expect(await buyShares(db, "alex", order(1, 41), hoursFrom(deadline, -0.001))).toMatchObject({ ok: true });
    expect(await buyShares(db, "alex", order(1, 41), deadline)).toEqual({ ok: false, reason: "closed" });
    expect(await sellShares(db, "alex", order(1, 40), deadline)).toEqual({ ok: false, reason: "closed" });
  });
});

describe("old prices", () => {
  const stale = { ok: false, reason: "stale" };
  const buy = (at: Date) => buyShares(db, "alex", order(1, 41), at);
  const addGame = (startsAt: Date) =>
    db.insert(game).values({ id: "g1", sport: NFL, homeTeam: "A", awayTeam: "B", startsAt });

  it("are fine for 30 hours if nobody has played", async () => {
    await addGame(hoursFrom(now, 40));
    expect(await buy(hoursFrom(now, 30))).toMatchObject({ ok: true });
    expect(await buy(hoursFrom(now, 30.1))).toEqual(stale);
  });

  it("stop counting when a game starts, until there's one from after the game", async () => {
    await addGame(START);
    expect(await buy(hoursFrom(START, -0.1))).toMatchObject({ ok: true });
    expect(await buy(hoursFrom(START, 0.1))).toEqual(stale);

    // A price from during the game only counts for a few minutes.
    await price(superBowl, field, hoursFrom(START, 2));
    expect(await buy(hoursFrom(START, 2.05))).toMatchObject({ ok: true });
    expect(await buy(hoursFrom(START, 2.5))).toEqual(stale);

    await price(superBowl, field, hoursFrom(START, 4.5));
    expect(await buy(hoursFrom(START, 20))).toMatchObject({ ok: true });
  });

  it("only count for minutes in a league whose schedule we don't have", async () => {
    await price(collegeFootball, { "Georgia Bulldogs": 0.605, "Texas Longhorns": 0.395 });
    const georgia = order(1, 61, "yes", "college-football-2027:georgiabulldogs");
    expect(await buyShares(db, "alex", georgia, hoursFrom(now, 0.05))).toMatchObject({ ok: true });
    expect(await buyShares(db, "alex", georgia, hoursFrom(now, 0.5))).toEqual(stale);
  });

  it("don't depend on games for an election", async () => {
    await addGame(START);
    await price(president, { "Candidate A": 0.605, "Candidate B": 0.395 });
    const candidate = order(1, 61, "yes", "president-2028:candidatea");
    expect(await buyShares(db, "alex", candidate, hoursFrom(START, 1))).toMatchObject({ ok: true });
  });
});

describe("settling a question", () => {
  it("pays $1 for every share that was right, and only once", async () => {
    await buyShares(db, "alex", order(100, 41), now);
    await buyShares(db, "alex", order(50, 31, "yes", BILLS), now);
    await buyShares(db, "sam", order(100, 60, "no"), now);
    await buyShares(db, "sam", order(10, 70, "no", BILLS), now);

    const later = hoursFrom(now, 24 * 40);
    expect(await settleQuestion(db, superBowl.id, CHIEFS, later)).toBe(true);
    expect(await settleQuestion(db, superBowl.id, CHIEFS, later)).toBe(false);
    expect(await settleQuestion(db, superBowl.id, BILLS, later)).toBe(false);

    expect(await bankroll("alex")).toBe(100_000 - 4_100 - 1_550 + 10_000);
    expect(await bankroll("sam")).toBe(100_000 - 6_000 - 700 + 1_000);
    const profits = Object.fromEntries((await holdings()).map((h) => [h.outcomeId, h.profitCents]));
    expect(profits).toEqual({ [CHIEFS]: 5_900, [BILLS]: -1_550 });
    for (const held of [...(await holdings()), ...(await holdings("sam"))]) {
      expect(held).toMatchObject({ shares: 0, costCents: 0, closedAt: later });
    }
    expect(await buyShares(db, "alex", order(1, 41), now)).toEqual({ ok: false, reason: "closed" });
  });

  it("keeps what they made on shares they sold earlier", async () => {
    await buyShares(db, "alex", order(100, 41), now);
    await sellShares(db, "alex", order(50, 40), now);
    await settleQuestion(db, superBowl.id, CHIEFS, now);
    expect((await holdings())[0].profitCents).toBe(-50 + 50 * 59);
    expect(await bankroll()).toBe(100_000 - 50 + 50 * 59);
  });

  it("hands back what the shares cost when it's called off", async () => {
    await buyShares(db, "alex", order(100, 41), now);
    await buyShares(db, "sam", order(10, 60, "no"), now);
    expect(await settleQuestion(db, superBowl.id, "void", now)).toBe(true);
    expect(await bankroll("alex")).toBe(100_000);
    expect(await bankroll("sam")).toBe(100_000);
    expect((await holdings())[0]).toMatchObject({ shares: 0, profitCents: 0, closedAt: now });
  });

  it("needs a winner from the same question", async () => {
    await price(president, { "Candidate A": 0.605, "Candidate B": 0.395 });
    expect(await settleQuestion(db, superBowl.id, "president-2028:candidatea", now)).toBe(false);
    expect(await settleQuestion(db, superBowl.id, "nobody", now)).toBe(false);
    expect(await settleQuestion(db, "nothing", "void", now)).toBe(false);
    expect(await buyShares(db, "alex", order(1, 41), now)).toMatchObject({ ok: true });
  });

  it("pays every share exactly once, whatever else is going on", async () => {
    await buyShares(db, "alex", order(100, 41), now);
    await buyShares(db, "sam", order(100, 41), now);
    const [, , bought, sold] = await Promise.all([
      settleQuestion(db, superBowl.id, CHIEFS, now),
      settleQuestion(db, superBowl.id, CHIEFS, now),
      buyShares(db, "alex", order(50, 41), now),
      sellShares(db, "sam", order(100, 40), now),
    ]);
    expect(await bankroll("alex")).toBe(100_000 + 100 * 59 + (bought.ok ? 50 * 59 : 0));
    expect(await bankroll("sam")).toBe(sold.ok ? 100_000 - 100 : 100_000 + 100 * 59);
    for (const held of [...(await holdings()), ...(await holdings("sam"))]) expect(held.shares).toBe(0);
  });
});

describe("starting over", () => {
  it("counts what their shares would sell for", async () => {
    await buyShares(db, "alex", order(2_400, 41), now);
    expect(await bankroll()).toBe(1_600);
    expect(await sharesWorthCents(db, "alex")).toBe(96_000);
    expect(await startOver(db, "alex")).toBe(false);

    await price(superBowl, { "Buffalo Bills": 0.6, "Detroit Lions": 0.4 }, hoursFrom(now, 1));
    expect(await sharesWorthCents(db, "alex")).toBe(0);
    expect(await startOver(db, "alex")).toBe(true);
    expect(await bankroll()).toBe(100_000);
  });
});
