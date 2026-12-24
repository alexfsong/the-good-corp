import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { More } from "@/app/(app)/markets/more";
import { TimeZone } from "@/components/live";
import { Brand, card, cx, Loading, Skeleton, Tabs } from "@/components/ui";
import type { ShareSide } from "@/lib/betting/shares";
import { CAUSE } from "@/lib/brand";
import { formatCents, formatDay, formatMoney, formatProfit, formatShares } from "@/lib/format";
import { connect, isDemoCode } from "@/lib/kalshi/access";
import { KalshiError, type Kalshi } from "@/lib/kalshi/client";
import {
  getAccount,
  getEvents,
  type Account,
  type Outcome,
  type Position,
  type SportsEvent,
} from "@/lib/kalshi/exchange";
import { describeSide, type TradeKind } from "@/lib/kalshi/shares";
import { DEMO_SPORTS } from "@/lib/kalshi/sports";
import { getTimeZone } from "@/lib/time-zone";
import { AutoRefresh } from "./auto-refresh";
import { OrderSlipProvider, TradeButton } from "./order-slip";

/** Rows to show before "Show more". */
const TOP = 6;
const MAX_EVENTS = 24;

export const metadata: Metadata = {
  title: "Private demo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = PageProps<"/demo/[code]">;

export default function DemoPage(props: Props) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 pt-20">
          <Skeleton className="mb-5 h-40" />
          <Loading rows={2} height="h-72" />
        </div>
      }
    >
      <Demo {...props} />
    </Suspense>
  );
}

async function Demo({ params, searchParams }: Props) {
  const [{ code }, search, timeZone] = await Promise.all([params, searchParams, getTimeZone()]);
  if (!isDemoCode(code)) notFound();
  const sport = DEMO_SPORTS.find((s) => s.slug === search.sport) ?? DEMO_SPORTS[0];
  // Kalshi's requests are signed with the time, which can't be read ahead of a visit.
  await connection();
  const now = new Date();
  const loaded = await load(sport.series, now);

  if ("problem" in loaded) {
    return (
      <Frame>
        <h1 className="text-4xl">{loaded.problem.title}</h1>
        <p className="mt-3 max-w-prose text-soft">{loaded.problem.text}</p>
        <AutoRefresh />
      </Frame>
    );
  }

  const { account, events } = loaded;
  return (
    <OrderSlipProvider code={code} cashCents={account.cashCents}>
      <Frame cashCents={account.cashCents}>
        <Raised account={account} />
        {account.positions.length > 0 && <YourShares positions={account.positions} />}

        <section aria-labelledby="sports-title" className="mt-10">
          <h2 id="sports-title" className="mb-3 text-2xl">
            Trade on sports
          </h2>
          <Tabs
            label="Sports"
            items={DEMO_SPORTS.map((s) => ({
              href: `/demo/${code}?sport=${s.slug}`,
              name: s.name,
              current: s === sport,
            }))}
          />
          {events.length === 0 && (
            <p className="mt-4 text-soft">
              Nobody is offering prices on {sport.name} on the test exchange right now. Try another
              sport.
            </p>
          )}
          <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
            {events.slice(0, MAX_EVENTS).map((event) => (
              <EventCard
                key={event.ticker}
                event={event}
                positions={account.positions}
                day={event.day ?? formatDay(event.endsAt, timeZone, now)}
              />
            ))}
          </div>
        </section>
      </Frame>
      <AutoRefresh />
      <TimeZone current={timeZone} />
    </OrderSlipProvider>
  );
}

type Loaded =
  | { account: Account; events: SportsEvent[] }
  | { problem: { title: string; text: string } };

async function load(series: string[], now: Date): Promise<Loaded> {
  let kalshi: Kalshi | null;
  try {
    kalshi = connect();
    if (!kalshi) {
      return {
        problem: {
          title: "One step left",
          text: "Add the Kalshi test key to this project's settings and deploy it again. The README has the steps.",
        },
      };
    }
    const [account, events] = await Promise.all([getAccount(kalshi), getEvents(kalshi, series, now)]);
    return { account, events };
  } catch (error) {
    console.error("Kalshi demo failed:", error);
    if (error instanceof KalshiError && error.kind === "key") {
      return {
        problem: {
          title: "Kalshi didn't accept the key",
          text: "Check that the key ID and private key belong together and come from the test exchange. Keys from the real one don't work here.",
        },
      };
    }
    return {
      problem: {
        title: "Can't reach the test exchange",
        text: "This page keeps trying, so you can leave it open.",
      },
    };
  }
}

function Frame({ cashCents, children }: { cashCents?: number; children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-rule bg-paper">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between gap-4 px-4">
          <Brand href="/" />
          {cashCents !== undefined && (
            <p className="flex items-center gap-3 text-sm text-soft">
              Test money
              <strong className="rounded-sm border border-green px-2.5 py-1 text-base font-extrabold text-green outline outline-offset-2 outline-green/50">
                {formatMoney(cashCents)}
              </strong>
            </p>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-6 pb-10">{children}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-10 text-sm text-soft">
        <p className="max-w-prose border-t border-rule pt-5">
          This is a private demo. Orders go to Kalshi&apos;s test exchange, where the money isn&apos;t
          real and prices can differ from the real one. The test exchange doesn&apos;t collect our 1¢,
          so this page keeps count of it. Everyone with this link shares one account.
        </p>
      </footer>
    </>
  );
}

function Raised({ account }: { account: Account }) {
  return (
    <section className="grid items-center gap-6 rounded-xl border border-green bg-card p-5 outline outline-offset-3 outline-green/40 sm:grid-cols-[1fr_auto] sm:p-7">
      <div>
        <h1 className="text-3xl sm:text-4xl">Every trade helps pay for {CAUSE}</h1>
        <p className="mt-3 max-w-[52ch] text-soft">
          We charge 1¢ a share. Once our bills are paid, every cent that&apos;s left goes to {CAUSE}.
          We keep none of it.
        </p>
      </div>
      <p className="sm:text-right">
        <span className="block text-5xl font-extrabold text-green font-stretch-[115%] sm:text-6xl">
          {formatMoney(account.feesCents)}
        </span>
        <span className="mt-1 block text-soft">in fees from {formatShares(account.sharesTraded)}</span>
      </p>
    </section>
  );
}

function YourShares({ positions }: { positions: Position[] }) {
  return (
    <section aria-labelledby="yours-title" className="mt-10">
      <h2 id="yours-title" className="mb-3 text-2xl">
        Your shares
      </h2>
      <ul className={cx(card, "px-4 [&>li:first-child]:border-t-0")}>
        {positions.map((position) => (
          <OutcomeRow
            key={position.outcome.ticker}
            outcome={position.outcome}
            title={position.title}
            position={position}
            showTitle
          />
        ))}
      </ul>
    </section>
  );
}

function EventCard({
  event,
  positions,
  day,
}: {
  event: SportsEvent;
  positions: Position[];
  day: string;
}) {
  const row = (outcome: Outcome) => (
    <OutcomeRow
      key={outcome.ticker}
      outcome={outcome}
      title={event.title}
      position={positions.find((p) => p.outcome.ticker === outcome.ticker)}
    />
  );
  const top = event.outcomes.slice(0, TOP);
  const rest = event.outcomes.slice(TOP);
  return (
    <article aria-labelledby={`${event.ticker}-title`} className={cx(card, "px-4 pt-4 pb-1")}>
      <h3 id={`${event.ticker}-title`} className="text-lg">
        {event.title}
      </h3>
      <p className="mt-1 mb-3 text-sm text-soft">{day}</p>
      <ul>
        {top.map(row)}
        {rest.length > 0 && <More count={rest.length}>{rest.map(row)}</More>}
      </ul>
    </article>
  );
}

const button = "min-h-11 rounded-lg text-sm font-bold transition-colors";
const LOOKS: Record<ShareSide, string> = {
  yes: "bg-wash text-green hover:bg-green hover:text-on-green",
  no: "bg-red-wash text-red hover:bg-red hover:text-card",
};

function OutcomeRow({
  outcome,
  title,
  position,
  showTitle,
}: {
  outcome: Outcome;
  title: string;
  position?: Position;
  showTitle?: boolean;
}) {
  const { ticker, name, rules, offers } = outcome;

  const choice = (kind: TradeKind, side: ShareSide) => {
    const offer = offers[side][kind];
    const label = position ? (kind === "buy" ? "Buy" : "Sell") : side === "yes" ? "Yes" : "No";
    const key = `${kind} ${side}`;
    if (!offer) {
      return (
        <p key={key} className="grid min-h-11 place-items-center text-sm text-soft">
          <span className="sr-only">{label}: no price</span>
          <span aria-hidden>–</span>
        </p>
      );
    }
    return (
      <TradeButton
        key={key}
        trade={{ kind, side, ticker, title, name, rules, offer, held: position?.shares ?? 0 }}
        className={cx(button, position ? "border border-edge hover:bg-wash" : LOOKS[side])}
      >
        <span className="sr-only">{position ? describeSide({ side, name }) : name}: </span>
        {label} {formatCents(offer.priceCents)}
      </TradeButton>
    );
  };

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_5.25rem_5.25rem] items-center gap-x-2 gap-y-1 border-t border-rule py-2">
      <div className="leading-tight">
        <p className="font-bold wrap-break-word">{name}</p>
        {showTitle && <p className="mt-0.5 text-sm text-soft">{title}</p>}
      </div>
      {position
        ? [choice("buy", position.side), choice("sell", position.side)]
        : [choice("buy", "yes"), choice("buy", "no")]}
      {position && <Worth position={position} />}
    </li>
  );
}

function Worth({ position: { outcome, side, shares, costCents } }: { position: Position }) {
  const price = outcome.offers[side].sell?.priceCents;
  return (
    <p className="col-span-full pb-1 text-sm">
      <strong className="font-semibold text-green">
        {formatShares(shares)} on {side}
      </strong>
      {price === undefined ? (
        `, bought for ${formatMoney(costCents)}`
      ) : (
        <>
          , worth {formatMoney(Math.round(shares * price))}{" "}
          <span className={shares * price < costCents ? "text-red" : "text-soft"}>
            ({formatProfit(Math.round(shares * price) - costCents)})
          </span>
        </>
      )}
    </p>
  );
}
