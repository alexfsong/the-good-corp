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
import { placeBetAction } from "@/app/actions";
import { AmountField, SlipDialog, Toast, useToast } from "@/components/slip";
import { cx, plainButton, primaryButton } from "@/components/ui";
import { profitCents } from "@/lib/betting/odds";
import type { Line } from "@/lib/betting/types";
import { describeGame, describePick, winCondition } from "@/lib/describe";
import { formatMoney, formatPercent, formatPrice } from "@/lib/format";

export type SlipGame = {
  id: string;
  sport: string;
  homeTeam: string;
  awayTeam: string;
  /** Already in the viewer's time zone. */
  when: string;
};

type Selection = { game: SlipGame; line: Line };

const QUICK_STAKES = [10, 25, 50, 100].map((value) => ({ name: `$${value}`, value }));

const PROBLEMS = {
  stake: "Enter a whole number of dollars, at least $1.",
  started: "This game has started, so betting is closed.",
  unavailable: "These odds were just taken down. Try another pick.",
  duplicate: "You already have a pick on this. It's one per market for each game.",
  funds: "You don't have that much paper money left.",
};

const SlipContext = createContext<(selection: Selection) => void>(() => {});

export function BetSlipProvider({
  bankrollCents,
  children,
}: {
  bankrollCents: number;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [stake, setStake] = useState("25");
  const [problem, setProblem] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const [toast, setToast] = useToast();
  const [pending, startTransition] = useTransition();

  const open = useCallback(
    (next: Selection) => {
      setSelection(next);
      setProblem(null);
      setMoved(false);
      setToast("");
      dialog.current?.showModal();
    },
    [setToast],
  );

  const stakeCents = /^\d+$/.test(stake) ? Number(stake) * 100 : 0;
  const tooMuch = stakeCents > bankrollCents;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!selection || pending) return;
    if (stakeCents < 100) return setProblem(PROBLEMS.stake);
    if (tooMuch) return setProblem(PROBLEMS.funds);
    const { game, line } = selection;

    startTransition(async () => {
      const result = await placeBetAction({
        gameId: game.id,
        market: line.market,
        side: line.side,
        point: line.point,
        price: line.price,
        stakeCents,
      }).catch(() => null);

      if (!result) {
        setProblem("Couldn't reach the server. Check your connection and try again.");
      } else if (result.ok) {
        dialog.current?.close();
        setToast(
          `You're in: ${describePick(line, game)}, ${formatMoney(stakeCents)} to win ${formatMoney(profitCents(stakeCents, line.price))}.`,
        );
      } else if (result.reason === "moved") {
        const { point, price, fairProb } = result;
        setSelection({ game, line: { ...line, point, price, fairProb } });
        setMoved(true);
        setProblem(null);
      } else {
        setProblem(PROBLEMS[result.reason]);
      }
    });
  }

  return (
    <SlipContext value={open}>
      {children}

      <Toast message={toast} />

      <SlipDialog ref={dialog} labelledBy="slip-title">
        {selection && (
          <form onSubmit={submit} className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="slip-title" className="text-2xl">
                  {describePick(selection.line, selection.game)}
                </h2>
                <p className="mt-1.5 text-soft">
                  {describeGame(selection.game)}, {selection.game.when}
                </p>
              </div>
              <p className="text-2xl font-bold">{formatPrice(selection.line.price)}</p>
            </div>

            {moved && (
              <p role="alert" className="mt-4 rounded-lg bg-wash px-3 py-2.5 font-medium">
                The odds just moved. These are the new ones, so check you still want it.
              </p>
            )}

            <p className="mt-4">
              {winCondition(selection.line, selection.game)} The odds put that at about{" "}
              {formatPercent(selection.line.fairProb)}.
            </p>

            <AmountField
              id="slip-stake"
              label="How much?"
              isMoney
              max={bankrollCents / 100}
              available={formatMoney(bankrollCents)}
              choices={QUICK_STAKES}
              value={stake}
              onChange={(value) => {
                setStake(value);
                setProblem(null);
              }}
            />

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
                ? "Placing your bet…"
                : stakeCents > 0
                  ? `Bet ${formatMoney(stakeCents)} to win ${formatMoney(profitCents(stakeCents, selection.line.price))}`
                  : "Enter an amount"}
            </button>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className={cx(plainButton, "mt-2 w-full")}
            >
              Cancel
            </button>
            <p className="mt-3 text-center text-sm text-soft">Bets are final once you place them.</p>
          </form>
        )}
      </SlipDialog>
    </SlipContext>
  );
}

/** One price on the board. */
export function OddsButton({
  game,
  line,
  children,
  ...button
}: Selection & { children: ReactNode; className: string }) {
  const open = use(SlipContext);
  return (
    <button type="button" onClick={() => open({ game, line })} {...button}>
      {children}
    </button>
  );
}
