"use client";

import {
  createContext,
  use,
  useCallback,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { AmountField, SlipDialog, Toast, useToast } from "@/components/slip";
import { cx, plainButton, primaryButton } from "@/components/ui";
import type { ShareSide } from "@/lib/betting/shares";
import { CAUSE } from "@/lib/brand";
import { formatCents, formatMoney, formatShares } from "@/lib/format";
import type { Offer } from "@/lib/kalshi/exchange";
import { describeSide, receipt, sharesFor, type TradeKind } from "@/lib/kalshi/shares";
import { orderAction, type OrderResult } from "./actions";

export type Trade = {
  kind: TradeKind;
  side: ShareSide;
  ticker: string;
  /** The game or title, such as "Kansas City at Denver". */
  title: string;
  /** Who "yes" is on. */
  name: string;
  rules: string;
  offer: Offer;
  /** Shares they already have on this side. */
  held: number;
};

const QUICK_AMOUNTS = [10, 25, 50, 100].map((value) => ({ name: `$${value}`, value }));

const TradeContext = createContext<(trade: Trade) => void>(() => {});

export function OrderSlipProvider({
  code,
  cashCents,
  children,
}: {
  code: string;
  cashCents: number;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [trade, setTrade] = useState<Trade | null>(null);
  /** Dollars when buying, shares when selling. */
  const [amount, setAmount] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [toast, setToast] = useToast();
  const [pending, startTransition] = useTransition();

  const open = useCallback(
    (next: Trade) => {
      setTrade(next);
      setAmount(String(next.kind === "buy" ? 10 : Math.floor(next.held)));
      setNotice(null);
      setProblem(null);
      setToast("");
      dialog.current?.showModal();
    },
    [setToast],
  );

  const change = (value: string) => {
    setAmount(value);
    setProblem(null);
  };

  const buying = trade?.kind === "buy";
  const price = trade?.offer.priceCents ?? 0;
  const shares = !trade ? 0 : buying ? sharesFor(Number(amount) * 100, price) : Number(amount);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!trade || pending) return;
    if (shares < 1) {
      return setProblem(buying ? "That's not enough for one share." : "Enter at least 1 share.");
    }
    if (buying && Number(amount) * 100 > cashCents) return setProblem("You don't have that much left.");
    if (!buying && shares > trade.held) return setProblem("You don't have that many shares.");
    const { ticker, kind, side } = trade;

    startTransition(async () => {
      const result = await orderAction(code, { ticker, kind, side, shares, priceCents: price }).catch(
        (): OrderResult => ({ ok: false, reason: "unsure" }),
      );
      if (result.ok) {
        dialog.current?.close();
        setToast(describeFill(trade, shares, result.filled));
      } else if (result.reason === "moved" && result.offer) {
        setTrade({ ...trade, offer: result.offer });
        setNotice("Someone got there first. This is the price now, so check you still want it.");
        setProblem(null);
      } else {
        setProblem(describeProblem(result));
      }
    });
  }

  return (
    <TradeContext value={open}>
      {children}

      <Toast message={toast} />

      <SlipDialog ref={dialog} labelledBy="order-title">
        {trade && (
          <form onSubmit={submit} className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-4">
              <h2 id="order-title" className="text-2xl">
                {!buying && "Sell "}
                {describeSide(trade)}
              </h2>
              <p className="text-2xl font-bold">{formatCents(price)}</p>
            </div>
            <p className="mt-1 text-soft">{trade.title}</p>

            {notice && (
              <p role="alert" className="mt-4 rounded-lg bg-wash px-3 py-2.5 font-medium">
                {notice}
              </p>
            )}

            {buying ? (
              <AmountField
                id="order-amount"
                label="How much?"
                isMoney
                max={cashCents / 100}
                available={formatMoney(cashCents)}
                choices={QUICK_AMOUNTS}
                value={amount}
                onChange={change}
              />
            ) : (
              <AmountField
                id="order-amount"
                label="How many shares?"
                max={trade.held}
                available={trade.held.toLocaleString("en-US")}
                choices={[
                  { name: "Half", value: Math.floor(trade.held / 2) },
                  { name: "All", value: Math.floor(trade.held) },
                ]}
                value={amount}
                onChange={change}
              />
            )}

            {shares > 0 && <Receipt trade={trade} shares={shares} />}

            {problem && (
              <p role="alert" className="mt-4 rounded-lg bg-red-wash px-3 py-2.5 font-medium text-red">
                {problem}
              </p>
            )}

            <button
              type="submit"
              disabled={pending}
              className={cx(primaryButton, "mt-5 min-h-14 w-full text-lg")}
            >
              {pending
                ? "Sending it to Kalshi…"
                : shares > 0
                  ? `${buying ? "Buy" : "Sell"} ${formatShares(shares)}`
                  : "Enter an amount"}
            </button>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className={cx(plainButton, "mt-2 w-full")}
            >
              Cancel
            </button>

            {trade.rules && (
              <details className="mt-3 text-sm text-soft">
                <summary className="flex min-h-11 items-center font-semibold hover:text-ink">
                  When does it pay?
                </summary>
                <p className="pb-1">
                  {trade.side === "no" && "You have the other side of this, so you get paid if it doesn't happen. "}
                  {trade.rules}
                </p>
              </details>
            )}
          </form>
        )}
      </SlipDialog>
    </TradeContext>
  );
}

/** Every cent, including who gets it. */
function Receipt({ trade, shares }: { trade: Trade; shares: number }) {
  const { priceCents, shares: onOffer } = trade.offer;
  const { sharesCents, kalshiCents, oursCents, totalCents } = receipt(trade.kind, shares, priceCents);
  const buying = trade.kind === "buy";
  const fee = buying ? "" : "−";
  return (
    <>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-rule pt-4">
        <dt>
          {formatShares(shares)} at {formatCents(priceCents)}
        </dt>
        <dd className="text-right">{formatMoney(sharesCents)}</dd>
        <dt>Kalshi&apos;s fee, about</dt>
        <dd className="text-right">
          {fee}
          {formatMoney(kalshiCents)}
        </dd>
        <dt className="font-semibold text-green">Our fee, profits to {CAUSE}</dt>
        <dd className="text-right font-semibold text-green">
          {fee}
          {formatMoney(oursCents)}
        </dd>
        <dt className="border-t border-rule pt-1.5 font-bold">{buying ? "You pay" : "You get"}</dt>
        <dd className="border-t border-rule pt-1.5 text-right font-bold">{formatMoney(totalCents)}</dd>
        {buying && (
          <>
            <dt className="font-bold">If you&apos;re right, you get</dt>
            <dd className="text-right font-bold">{formatMoney(shares * 100)}</dd>
          </>
        )}
      </dl>
      {shares > onOffer && (
        <p className="mt-3 text-sm text-soft">
          Only {formatShares(onOffer)} {onOffer === 1 ? "is" : "are"} on offer at this price, so you may
          not get them all.
        </p>
      )}
    </>
  );
}

function describeFill(trade: Trade, asked: number, filled: Filled): string {
  const { shares, priceCents, kalshiCents } = filled;
  const buying = trade.kind === "buy";
  const oursCents = receipt(trade.kind, shares, priceCents).oursCents;
  const sharesCents = Math.round(shares * priceCents);
  const total = buying
    ? sharesCents + kalshiCents + oursCents
    : sharesCents - kalshiCents - oursCents;
  const count = shares < asked ? `${shares} of the ${formatShares(asked)}` : formatShares(shares);
  return `You ${buying ? "bought" : "sold"} ${count} on ${describeSide(trade)} for ${formatMoney(total)}. Our fee was ${formatMoney(oursCents)}.`;
}

type Filled = Extract<OrderResult, { ok: true }>["filled"];

function describeProblem(result: Extract<OrderResult, { ok: false }>): string {
  switch (result.reason) {
    case "moved":
      return "Nobody is offering a price on this right now.";
    case "refused":
      return `Kalshi turned this down: ${result.message}`;
    case "unsure":
      return "We didn't hear back, so this may have gone through. Check your shares before you try again.";
    case "unavailable":
      return "Can't reach Kalshi's test exchange right now. Nothing was traded.";
  }
}

/** Opens the slip for one trade. */
export function TradeButton({
  trade,
  children,
  className,
}: {
  trade: Trade;
  children: ReactNode;
  className: string;
}) {
  const open = use(TradeContext);
  return (
    <button type="button" onClick={() => open(trade)} className={className}>
      {children}
    </button>
  );
}
