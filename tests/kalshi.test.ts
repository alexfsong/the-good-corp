import { constants, generateKeyPairSync, verify } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isDemoCode } from "@/lib/kalshi/access";
import { kalshi, KalshiError } from "@/lib/kalshi/client";
import { getAccount, getEvents, placeOrder, type Order } from "@/lib/kalshi/exchange";
import { kalshiFeeCents, receipt, sharesFor, toBook } from "@/lib/kalshi/shares";

const pem = { type: "pkcs8", format: "pem" } as const;
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
// Kalshi hands out RSA keys in this older format.
const KEY = { id: "key-1", privateKey: rsa.privateKey.export({ type: "pkcs1", format: "pem" }) as string };
const NOW = new Date("2027-01-09T12:00:00Z");

type Call = { url: URL; method: string; headers: Headers; body: Record<string, unknown> | null };

/** A client whose answers the test writes, by path. */
function setUp(answers: Record<string, unknown | ((call: Call) => unknown)>, key = KEY) {
  const calls: Call[] = [];
  const fetcher = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const call = {
      url,
      method: init.method!,
      headers: new Headers(init.headers),
      body: init.body ? JSON.parse(String(init.body)) : null,
    };
    calls.push(call);
    const answer = answers[url.pathname.replace("/trade-api/v2", "")];
    const value = typeof answer === "function" ? await answer(call) : answer;
    return value instanceof Response ? value : Response.json(value);
  }) as unknown as typeof fetch;
  return { client: kalshi(key, fetcher), calls };
}

const market = (ticker: string, bid: string, ask: string, more = {}) => ({
  ticker,
  event_ticker: "G",
  yes_sub_title: ticker,
  status: "active",
  rules_primary: "If it happens, this pays.",
  close_time: "2027-01-24T18:00:00Z",
  expected_expiration_time: "2027-01-10T21:00:00Z",
  yes_bid_dollars: bid,
  yes_ask_dollars: ask,
  yes_bid_size_fp: "40.00",
  yes_ask_size_fp: "25.50",
  ...more,
});

describe("talking to Kalshi", () => {
  it("only ever calls the test exchange", async () => {
    const { client, calls } = setUp({ "/markets": {} });
    await client.get("/markets");
    expect(calls[0].url.host).toBe("demo-api.kalshi.co");
  });

  it("signs the time, method and path, without what comes after the question mark", async () => {
    const { client, calls } = setUp({ "/portfolio/fills": {} });
    await client.get("/portfolio/fills", { limit: "500", cursor: undefined });
    const { headers, url } = calls[0];
    expect(url.search).toBe("?limit=500");
    expect(headers.get("KALSHI-ACCESS-KEY")).toBe("key-1");
    const text = `${headers.get("KALSHI-ACCESS-TIMESTAMP")}GET/trade-api/v2/portfolio/fills`;
    const signature = Buffer.from(headers.get("KALSHI-ACCESS-SIGNATURE")!, "base64");
    const options = {
      key: rsa.publicKey,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
    };
    expect(verify("sha256", Buffer.from(text), options, signature)).toBe(true);
  });

  it("takes the newer kind of key, and keys whose line breaks got flattened", async () => {
    const pair = generateKeyPairSync("ed25519");
    const flat = (pair.privateKey.export(pem) as string).replace(/\n/g, "\\n");
    const { client, calls } = setUp({ "/markets": {} }, { id: "key-2", privateKey: flat });
    await client.get("/markets");
    const { headers } = calls[0];
    const text = `${headers.get("KALSHI-ACCESS-TIMESTAMP")}GET/trade-api/v2/markets`;
    const signature = Buffer.from(headers.get("KALSHI-ACCESS-SIGNATURE")!, "base64");
    expect(verify(null, Buffer.from(text), pair.publicKey, signature)).toBe(true);
  });

  it("says when the key can't be read, without repeating it", () => {
    expect(() => kalshi({ id: "x", privateKey: "secret-stuff" })).toThrow(KalshiError);
    expect(() => kalshi({ id: "x", privateKey: "secret-stuff" })).not.toThrow(/secret-stuff/);
  });

  it("treats a lost answer to an order as unsure, and to anything else as unavailable", async () => {
    const lost = () => {
      throw new DOMException("Too slow", "TimeoutError");
    };
    const { client } = setUp({ "/x": lost });
    await expect(client.post("/x", {})).rejects.toMatchObject({ kind: "unsure" });
    await expect(client.get("/x")).rejects.toMatchObject({ kind: "unavailable" });
  });

  it.each([
    [401, "key", "key"],
    [400, "refused", "refused"],
    [429, "unavailable", "unavailable"],
    [408, "unsure", "unavailable"],
    [403, "refused", "key"],
    [500, "unsure", "unavailable"],
  ])("sorts out status %i", async (status, forOrder, forReading) => {
    const { client } = setUp({
      "/x": () => Response.json({ error: { message: "invalid order", details: "bad price" } }, { status }),
    });
    await expect(client.post("/x", {})).rejects.toMatchObject({ kind: forOrder });
    await expect(client.get("/x")).rejects.toMatchObject({ kind: forReading });
    await expect(client.get("/x")).rejects.toThrow(/invalid order: bad price/);
  });
});

describe("fees", () => {
  it.each([
    // Kalshi's own fee table: 100 shares cost $1.75 at 50¢, 63¢ at 10¢ and 7¢ at 1¢.
    [100, 50, 175],
    [100, 10, 63],
    [100, 90, 63],
    [100, 1, 7],
    [1, 50, 2],
    [1, 99, 1],
  ])("estimates what Kalshi charges for %i shares at %i¢", (shares, price, fee) => {
    expect(kalshiFeeCents(shares, price)).toBe(fee);
  });

  it("adds fees when buying and takes them off when selling", () => {
    expect(receipt("buy", 100, 50)).toEqual({
      sharesCents: 5_000,
      kalshiCents: 175,
      oursCents: 100,
      totalCents: 5_275,
    });
    expect(receipt("sell", 100, 50).totalCents).toBe(4_725);
  });

  it("never spends more than the amount, and never leaves out a share that fits", () => {
    for (const price of [1, 2.5, 13, 50, 76, 99]) {
      for (const amount of [0, 1, 100, 999, 2_500, 100_000]) {
        const shares = sharesFor(amount, price);
        if (shares > 0) expect(receipt("buy", shares, price).totalCents).toBeLessThanOrEqual(amount);
        expect(receipt("buy", shares + 1, price).totalCents).toBeGreaterThan(amount);
      }
    }
  });
});

describe("offers", () => {
  it("turns one list of yes prices into prices for both sides", async () => {
    const { client, calls } = setUp({
      "/events": { events: [{ event_ticker: "G", title: "A at B", markets: [market("A", "0.4100", "0.4350")] }] },
    });
    const [event] = await getEvents(client, ["GAME"], NOW);
    expect(Object.fromEntries(calls[0].url.searchParams)).toEqual({
      series_ticker: "GAME",
      status: "open",
      with_nested_markets: "true",
      limit: "200",
    });
    expect(event.outcomes[0].offers).toEqual({
      yes: { buy: { priceCents: 43.5, shares: 25 }, sell: { priceCents: 41, shares: 40 } },
      no: { buy: { priceCents: 59, shares: 40 }, sell: { priceCents: 56.5, shares: 25 } },
    });
  });

  it("reads the day of a game, and leaves out ones that ended long ago", async () => {
    const at = (time: string) => [market("A", "0.4000", "0.5000", { expected_expiration_time: time })];
    const { client } = setUp({
      "/events": {
        events: [
          { event_ticker: "OLD", title: "x", sub_title: "DAL at PHI (Sep 4)", markets: at("2025-09-05T03:20:00Z") },
          { event_ticker: "LATE", title: "x", sub_title: "KC vs DEN (Jan 9)", markets: at("2027-01-09T09:00:00Z") },
          { event_ticker: "TITLE", title: "x", sub_title: "2026-27", markets: at("2027-02-14T23:30:00Z") },
        ],
      },
    });
    const events = await getEvents(client, ["GAME"], NOW);
    expect(events.map((e) => [e.ticker, e.day])).toEqual([["LATE", "Jan 9"], ["TITLE", null]]);
  });

  it("leaves out sides with no offers and events nobody is trading", async () => {
    const { client } = setUp({
      "/events": {
        events: [
          { event_ticker: "EMPTY", title: "x", markets: [market("A", "0.0000", "1.0000")] },
          { event_ticker: "SHUT", title: "x", markets: [market("A", "0.4000", "0.5000", { status: "closed" })] },
          { event_ticker: "NONE", title: "x" },
          { event_ticker: "ONE-WAY", title: "x", markets: [market("A", "0.0000", "0.9900")] },
          { event_ticker: "HALF", title: "x", markets: [market("A", "0.0000", "0.0500"), market("B", "0.6000", "0.6200")] },
        ],
      },
    });
    const events = await getEvents(client, ["GAME"], NOW);
    expect(events.map((e) => e.ticker)).toEqual(["HALF"]);
    expect(events[0].outcomes.map((o) => o.ticker)).toEqual(["B", "A"]);
    expect(events[0].outcomes[1].offers.no.buy).toBeNull();
    expect(events[0].outcomes[1].offers.yes.sell).toBeNull();
  });

  it("puts the soonest event and the favorite first", async () => {
    const game = (id: string, day: string) => ({
      event_ticker: id,
      title: id,
      markets: ["0.3000", "0.6000"].map((bid, i) =>
        market(`${id}${i}`, bid, "0.9000", { expected_expiration_time: `2027-01-${day}T00:00:00Z` }),
      ),
    });
    const { client } = setUp({
      "/events": ({ url }: Call) => ({
        events: url.searchParams.get("series_ticker") === "ONE" ? [game("LATE", "20")] : [game("SOON", "11")],
      }),
    });
    const events = await getEvents(client, ["ONE", "TWO"], NOW);
    expect(events.map((e) => e.ticker)).toEqual(["SOON", "LATE"]);
    expect(events[0].outcomes.map((o) => o.ticker)).toEqual(["SOON1", "SOON0"]);
  });
});

describe("the account", () => {
  it("takes our 1¢ a share off the balance and reads both kinds of position", async () => {
    const { client, calls } = setUp({
      "/portfolio/balance": { balance: 10_000, balance_dollars: "100.0000" },
      "/portfolio/positions": {
        market_positions: [
          { ticker: "A", position_fp: "30.00", market_exposure_dollars: "12.900000" },
          { ticker: "B", position_fp: "-10.00", market_exposure_dollars: "5.500000" },
        ],
      },
      "/markets": { markets: [market("B", "0.4000", "0.4200"), market("A", "0.4100", "0.4300")] },
      "/events": { events: [{ event_ticker: "G", title: "Kansas City vs Denver" }] },
      // Two pages of trades.
      "/portfolio/fills": ({ url }: Call) =>
        url.searchParams.get("cursor") === "next"
          ? { fills: [{ count_fp: "10.00" }], cursor: "" }
          : { fills: [{ count_fp: "30.00" }, { count_fp: "20.00" }], cursor: "next" },
    });
    const account = await getAccount(client);
    expect(account).toMatchObject({ sharesTraded: 60, feesCents: 60, cashCents: 9_940 });
    expect(account.positions.map(({ outcome, side, shares, costCents }) => [outcome.ticker, side, shares, costCents])).toEqual([
      ["A", "yes", 30, 1_290],
      ["B", "no", 10, 550],
    ]);
    expect(account.positions[0].title).toBe("Kansas City vs Denver");
    const asked = (path: string) => calls.find((c) => c.url.pathname.endsWith(path))!.url.searchParams.get("tickers");
    expect(asked("/markets")).toBe("A,B");
    expect(asked("/events")).toBe("G");
  });

  it("doesn't look up markets for an empty account", async () => {
    const { client, calls } = setUp({
      "/portfolio/balance": { balance_dollars: "0.0000" },
      "/portfolio/positions": { market_positions: [] },
      "/portfolio/fills": { fills: [], cursor: "" },
    });
    expect(await getAccount(client)).toEqual({ cashCents: 0, positions: [], sharesTraded: 0, feesCents: 0 });
    expect(calls).toHaveLength(3);
  });
});

describe("orders", () => {
  const order: Order = { ticker: "A", kind: "buy", side: "yes", shares: 12, priceCents: 43 };
  const filled = { fill_count: "12.00", remaining_count: "0.00", average_fill_price: "0.4200", average_fee_paid: "0.0171" };

  it.each([
    ["buy", "yes", 43, "bid", "0.4300", false],
    ["sell", "yes", 41, "ask", "0.4100", true],
    ["buy", "no", 59, "ask", "0.4100", false],
    ["sell", "no", 56.5, "bid", "0.4350", true],
  ] as const)("sends a %s of %s at %d¢ as a %s at %s", async (kind, side, priceCents, bookSide, price, reduceOnly) => {
    const { client, calls } = setUp({ "/portfolio/events/orders": filled });
    await placeOrder(client, { ...order, kind, side, priceCents });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body).toEqual({
      ticker: "A",
      side: bookSide,
      count: "12.00",
      price,
      time_in_force: "immediate_or_cancel",
      self_trade_prevention_type: "taker_at_cross",
      reduce_only: reduceOnly,
    });
    expect(toBook(kind, side, priceCents).side).toBe(bookSide);
  });

  it("reports what was traded, at the price and fee Kalshi gave", async () => {
    const { client } = setUp({ "/portfolio/events/orders": filled });
    expect(await placeOrder(client, order)).toEqual({ shares: 12, priceCents: 42, kalshiCents: 21 });
    expect(await placeOrder(client, { ...order, side: "no", priceCents: 59 })).toMatchObject({ priceCents: 58 });
  });

  it("says so when only some or none of it went through", async () => {
    const some = setUp({ "/portfolio/events/orders": { ...filled, fill_count: "5.00", remaining_count: "0.00" } });
    expect(await placeOrder(some.client, order)).toMatchObject({ shares: 5 });
    const none = setUp({ "/portfolio/events/orders": { fill_count: "0.00", remaining_count: "0.00" } });
    expect(await placeOrder(none.client, order)).toBeNull();
  });
});

describe("the private link", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("lets nobody in until there's a code, then only that code", () => {
    vi.stubEnv("DEMO_CODE", "");
    expect(isDemoCode("")).toBe(false);
    vi.stubEnv("DEMO_CODE", "long-random-code");
    expect(isDemoCode("long-random-code")).toBe(true);
    expect(isDemoCode("long-random-cod")).toBe(false);
    expect(isDemoCode("")).toBe(false);
  });
});
