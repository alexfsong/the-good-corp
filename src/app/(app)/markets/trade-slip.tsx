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
import { tradeAction } from "@/app/actions";
import { AmountField, SlipDialog, Toast, useToast } from "@/components/slip";
import { cx, plainButton, primaryButton } from "@/components/ui";
import { PAYOUT_CENTS, type ShareSide } from "@/lib/betting/shares";
import { describeShares, shareCondition, type Contender } from "@/lib/describe";
import { formatCents, formatMoney, formatPercent, formatShares } from "@/lib/format";

export type Trade = {
  action: "buy" | "sell";
  outcomeId: string;
  side: ShareSide;
  priceCents: number;
  /** The chance that this outcome wins, whichever side they're on. */
  chance: number;
  contender: Contender;
  /** Shares they already have on this side. */
  held?: { shares: number; costCents: number };
};

const QUICK_AMOUNTS = [10, 25, 50, 100].map((value) => ({ name: `$${value}`, value }));

const PROBLEMS = {
  shares: "You don't have that many shares.",
  closed: "Trading has closed on this one.",
  unavailable: "There's no price on this one right now. Try another.",
  stale: "This price is out of date, and we couldn't get a new one. Try again in a bit.",
  opposite: "You have shares on the other side of this. Sell those first.",
  funds: "You don't have that much paper money left.",
};

const TradeContext = createContext<(trade: Trade) => void>(() => {});

export function TradeSlipProvider({
  bankrollCents,
  children,
}: {
  bankrollCents: number;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [trade, setTrade] = useState<Trade | null>(null);
  /** Dollars when buying, shares when selling. */
  const [amount, setAmount] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const [toast, setToast] = useToast();
  const [pending, startTransition] = useTransition();

  const open = useCallback(
    (next: Trade) => {
      setTrade(next);
      setAmount(String(next.action === "buy" ? 25 : (next.held?.shares ?? 0)));
      setProblem(null);
      setMoved(false);
      setToast("");
      dialog.current?.showModal();
    },
    [setToast],
  );

  const change = (value: string) => {
    setAmount(value);
    setProblem(null);
  };

  const buying = trade?.action === "buy";
  const shares = !trade ? 0 : buying ? Math.floor((Number(amount) * 100) / trade.priceCents) : Number(amount);
  const cashCents = trade ? shares * trade.priceCents : 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!trade || pending) return;
    if (shares < 1) return setProblem(buying ? "Enter at least $1." : "Enter at least 1 share.");
    if (buying && cashCents > bankrollCents) return setProblem(PROBLEMS.funds);
    if (!buying && shares > (trade.held?.shares ?? 0)) return setProblem(PROBLEMS.shares);
    const { action, outcomeId, side, priceCents } = trade;

    startTransition(async () => {
      const result = await tradeAction({ action, outcomeId, side, shares, priceCents }).catch(
        () => null,
      );
      if (!result) {
        setProblem("Couldn't reach the server. Check your connection and try again.");
      } else if (result.ok) {
        dialog.current?.close();
        const what = `${formatShares(shares)} of ${describeShares(side, trade.contender)}`;
        setToast(`You ${buying ? "bought" : "sold"} ${what} for ${formatMoney(cashCents)}.`);
      } else if (result.reason === "moved") {
        setTrade({ ...trade, priceCents: result.priceCents, chance: result.chance });
        setMoved(true);
        setProblem(null);
      } else {
        setProblem(PROBLEMS[result.reason]);
      }
    });
  }

  return (
    <TradeContext value={open}>
      {children}

      <Toast message={toast} />

      <SlipDialog ref={dialog} labelledBy="trade-title">
        {trade && (
          <form onSubmit={submit} className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-4">
              <h2 id="trade-title" className="text-2xl">
                {!buying && "Sell "}
                {describeShares(trade.side, trade.contender)}
              </h2>
              <p className="text-2xl font-bold">{formatCents(trade.priceCents)}</p>
            </div>

            {moved && (
              <p role="alert" className="mt-4 rounded-lg bg-wash px-3 py-2.5 font-medium">
                The price just moved. This is the new one, so check you still want it.
              </p>
            )}

            <p className="mt-4">{buying ? <BuyFacts trade={trade} /> : <SellFacts trade={trade} />}</p>

            {buying ? (
              <AmountField
                id="trade-amount"
                label="How much?"
                isMoney
                max={bankrollCents / 100}
                available={formatMoney(bankrollCents)}
                choices={QUICK_AMOUNTS}
                value={amount}
                onChange={change}
              />
            ) : (
              <AmountField
                id="trade-amount"
                label="How many shares?"
                max={trade.held?.shares ?? 0}
                available={(trade.held?.shares ?? 0).toLocaleString("en-US")}
                choices={[
                  { name: "Half", value: Math.floor((trade.held?.shares ?? 0) / 2) },
                  { name: "All", value: trade.held?.shares ?? 0 },
                ]}
                value={amount}
                onChange={change}
              />
            )}

            {shares > 0 && (
              <p className="mt-4">
                {buying
                  ? `You get ${formatMoney(shares * PAYOUT_CENTS)} back if you're right.`
                  : describeGain(cashCents, soldCostCents(trade, shares))}
              </p>
            )}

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
                ? "Checking the price…"
                : shares > 0
                  ? `${buying ? "Buy" : "Sell"} ${formatShares(shares)} for ${formatMoney(cashCents)}`
                  : "Enter an amount"}
            </button>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className={cx(plainButton, "mt-2 w-full")}
            >
              Cancel
            </button>
            {buying && (
              <p className="mt-3 text-center text-sm text-soft">You can sell until trading closes.</p>
            )}
          </form>
        )}
      </SlipDialog>
    </TradeContext>
  );
}

function BuyFacts({ trade: { side, contender, chance } }: { trade: Trade }) {
  const likely = formatPercent(side === "yes" ? chance : 1 - chance);
  return `Each share pays $1 if ${shareCondition(side, contender)}. The odds put that at about ${likely}.`;
}

function SellFacts({ trade: { held, priceCents } }: { trade: Trade }) {
  if (!held) return null;
  const cost = formatMoney(held.costCents);
  return `You paid ${cost} for ${formatShares(held.shares)}. They sell for ${formatCents(priceCents)} each.`;
}

/** The part of what they paid that goes with the shares they're selling. */
function soldCostCents({ held }: Trade, shares: number): number {
  return held ? Math.round((held.costCents * shares) / held.shares) : 0;
}

function describeGain(cashCents: number, costCents: number): string {
  if (cashCents === costCents) return "That's exactly what you paid.";
  const difference = formatMoney(Math.abs(cashCents - costCents));
  return `That's ${difference} ${cashCents > costCents ? "more" : "less"} than you paid.`;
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
