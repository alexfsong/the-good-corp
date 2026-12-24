import { z } from "zod";
import type { ShareSide } from "../betting/shares";
import type { Kalshi } from "./client";
import { OUR_FEE_CENTS, toBook, type TradeKind } from "./shares";

/** Something you can do right now, and how many shares are on offer at that price. */
export type Offer = { priceCents: number; shares: number };
export type Offers = Record<ShareSide, Record<TradeKind, Offer | null>>;

export type Outcome = {
  ticker: string;
  name: string;
  /** The exchange's own wording of when "yes" pays. */
  rules: string;
  offers: Offers;
};

export type SportsEvent = {
  ticker: string;
  title: string;
  /** The day of a game, such as "Dec 27". */
  day: string | null;
  /** About when it's decided. */
  endsAt: Date;
  outcomes: Outcome[];
};

export type Position = {
  outcome: Outcome;
  title: string;
  side: ShareSide;
  shares: number;
  costCents: number;
};

export type Account = {
  /** What's left to trade with, after our fees. */
  cashCents: number;
  positions: Position[];
  /** Every share this account has ever bought or sold, which is what our fee counts. */
  sharesTraded: number;
  feesCents: number;
};

// Kalshi sends money and share counts as text, such as "0.5600" and "10.00".
const amount = z.string().transform(Number).pipe(z.number());
const cents = amount.transform((dollars) => Math.round(dollars * 10_000) / 100);

const marketSchema = z.object({
  ticker: z.string(),
  event_ticker: z.string(),
  yes_sub_title: z.string(),
  status: z.string(),
  rules_primary: z.string().nullish(),
  close_time: z.iso.datetime({ offset: true }),
  expected_expiration_time: z.iso.datetime({ offset: true }).nullish(),
  occurrence_datetime: z.iso.datetime({ offset: true }).nullish(),
  yes_bid_dollars: cents,
  yes_ask_dollars: cents,
  yes_bid_size_fp: amount.nullish(),
  yes_ask_size_fp: amount.nullish(),
});
type Market = z.infer<typeof marketSchema>;

const eventsResponse = z.object({
  events: z.array(
    z.object({
      event_ticker: z.string(),
      title: z.string(),
      sub_title: z.string().nullish(),
      markets: z.array(marketSchema).nullish(),
    }),
  ),
});
const marketsResponse = z.object({ markets: z.array(marketSchema) });
const marketResponse = z.object({ market: marketSchema });
const balanceResponse = z.object({ balance_dollars: cents });
const positionsResponse = z.object({
  market_positions: z.array(
    z.object({ ticker: z.string(), position_fp: amount, market_exposure_dollars: cents }),
  ),
});
const fillsResponse = z.object({
  fills: z.array(z.object({ count_fp: amount })),
  cursor: z.string().nullish(),
});
const orderResponse = z.object({
  fill_count: amount,
  average_fill_price: cents.nullish(),
  /** Per share, in dollars. Often a fraction of a cent. */
  average_fee_paid: amount.nullish(),
});

/** Kalshi shows an empty side of the market as 0¢ or $1. */
function offer(priceCents: number, shares: number | null | undefined): Offer | null {
  if (priceCents <= 0 || priceCents >= 100) return null;
  return { priceCents, shares: Math.floor(shares ?? 0) };
}

function readOffers(market: Market): Offers {
  const { yes_bid_dollars: bid, yes_ask_dollars: ask } = market;
  const { yes_bid_size_fp: bidSize, yes_ask_size_fp: askSize } = market;
  if (market.status !== "active") {
    return { yes: { buy: null, sell: null }, no: { buy: null, sell: null } };
  }
  const opposite = (price: number) => Math.round((100 - price) * 100) / 100;
  return {
    yes: { buy: offer(ask, askSize), sell: offer(bid, bidSize) },
    no: { buy: offer(opposite(bid), bidSize), sell: offer(opposite(ask), askSize) },
  };
}

function readOutcome(market: Market): Outcome {
  return {
    ticker: market.ticker,
    name: market.yes_sub_title,
    rules: market.rules_primary ?? "",
    offers: readOffers(market),
  };
}

const canBuy = ({ offers }: Outcome) => Boolean(offers.yes.buy || offers.no.buy);
const canTradeBothWays = ({ offers }: Outcome) => Boolean(offers.yes.buy && offers.yes.sell);

/** The test exchange leaves some old games open for years. A live one is over by now. */
const LONGEST_OVERRUN = 6 * 3_600_000;

/** Upcoming events people are trading, soonest first. Favorites come first in each. */
export async function getEvents(
  kalshi: Kalshi,
  series: string[],
  now: Date,
): Promise<SportsEvent[]> {
  const responses = await Promise.all(
    series.map((ticker) =>
      kalshi.get("/events", {
        series_ticker: ticker,
        status: "open",
        with_nested_markets: "true",
        limit: "200",
      }),
    ),
  );
  return responses
    .flatMap((response) => eventsResponse.parse(response).events)
    .map(({ event_ticker, title, sub_title, markets }) => ({
      ticker: event_ticker,
      title,
      // Games have it at the end, as in "KC vs DEN (Dec 27)".
      day: sub_title?.match(/\(([A-Z][a-z]{2} \d{1,2})\)$/)?.[1] ?? null,
      endsAt: endOf(markets ?? []),
      outcomes: (markets ?? []).map(readOutcome).filter(canBuy).sort(byChance),
    }))
    .filter((event) => event.endsAt.getTime() > now.getTime() - LONGEST_OVERRUN)
    .filter((event) => event.outcomes.some(canTradeBothWays))
    .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime());
}

function endOf(markets: Market[]): Date {
  const [first] = markets;
  return new Date(
    first?.occurrence_datetime ?? first?.expected_expiration_time ?? first?.close_time ?? 0,
  );
}

function byChance(a: Outcome, b: Outcome): number {
  const likely = ({ offers }: Outcome) =>
    offers.yes.sell?.priceCents ?? (offers.yes.buy ? offers.yes.buy.priceCents / 100 : 0);
  return likely(b) - likely(a);
}

export async function getAccount(kalshi: Kalshi): Promise<Account> {
  const [balance, positions, sharesTraded] = await Promise.all([
    kalshi.get("/portfolio/balance").then((r) => balanceResponse.parse(r).balance_dollars),
    getPositions(kalshi),
    countShares(kalshi),
  ]);
  const feesCents = Math.round(sharesTraded * OUR_FEE_CENTS);
  return { cashCents: Math.floor(balance) - feesCents, positions, sharesTraded, feesCents };
}

async function getPositions(kalshi: Kalshi): Promise<Position[]> {
  const response = await kalshi.get("/portfolio/positions", {
    count_filter: "position",
    limit: "100",
  });
  const held = positionsResponse.parse(response).market_positions.filter((p) => p.position_fp !== 0);
  if (held.length === 0) return [];
  const { markets } = marketsResponse.parse(
    await kalshi.get("/markets", { tickers: held.map((p) => p.ticker).join(","), limit: "1000" }),
  );
  const { events } = eventsResponse.parse(
    await kalshi.get("/events", { tickers: [...new Set(markets.map((m) => m.event_ticker))].join(",") }),
  );
  return held.flatMap((p) => {
    const market = markets.find((m) => m.ticker === p.ticker);
    if (!market) return [];
    return {
      outcome: readOutcome(market),
      title: events.find((e) => e.event_ticker === market.event_ticker)?.title ?? "",
      side: p.position_fp > 0 ? "yes" : "no",
      shares: Math.abs(p.position_fp),
      costCents: Math.round(p.market_exposure_dollars),
    };
  });
}

/** Adds up the account's trades. Kalshi hands them over a page at a time. */
async function countShares(kalshi: Kalshi): Promise<number> {
  let shares = 0;
  let cursor: string | undefined;
  do {
    const page = fillsResponse.parse(await kalshi.get("/portfolio/fills", { limit: "500", cursor }));
    shares += page.fills.reduce((sum, fill) => sum + fill.count_fp, 0);
    cursor = page.cursor || undefined;
  } while (cursor);
  return shares;
}

export type Order = {
  ticker: string;
  kind: TradeKind;
  side: ShareSide;
  shares: number;
  priceCents: number;
};

export type Filled = { shares: number; priceCents: number; kalshiCents: number };

/**
 * Trades right away at this price or better, for as many shares as are on offer.
 * Null means nobody was offering that price any more.
 */
export async function placeOrder(kalshi: Kalshi, order: Order): Promise<Filled | null> {
  const { ticker, kind, side, shares, priceCents } = order;
  const book = toBook(kind, side, priceCents);
  const response = orderResponse.parse(
    await kalshi.post("/portfolio/events/orders", {
      ticker,
      side: book.side,
      count: shares.toFixed(2),
      price: (book.priceCents / 100).toFixed(4),
      time_in_force: "immediate_or_cancel",
      self_trade_prevention_type: "taker_at_cross",
      // Selling can never go past what you have and turn into a bet the other way.
      reduce_only: kind === "sell",
    }),
  );
  if (response.fill_count === 0) return null;
  const paid = response.average_fill_price ?? book.priceCents;
  return {
    shares: response.fill_count,
    priceCents: side === "yes" ? paid : 100 - paid,
    kalshiCents: Math.round((response.average_fee_paid ?? 0) * response.fill_count * 100),
  };
}

export async function getOffers(kalshi: Kalshi, ticker: string): Promise<Offers> {
  const response = await kalshi.get(`/markets/${encodeURIComponent(ticker)}`);
  return readOffers(marketResponse.parse(response).market);
}
