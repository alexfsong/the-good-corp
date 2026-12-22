"use client";

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { placeBetAction } from "@/app/actions";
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

const QUICK_STAKES = [10, 25, 50, 100];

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
  const [placed, setPlaced] = useState("");
  const [pending, startTransition] = useTransition();

  const open = useCallback((next: Selection) => {
    setSelection(next);
    setProblem(null);
    setMoved(false);
    setPlaced("");
    dialog.current?.showModal();
  }, []);

  // Pages stay mounted after you leave them, so close the slip on the way out.
  useLayoutEffect(() => {
    const element = dialog.current;
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (!placed) return;
    const timer = setTimeout(() => setPlaced(""), 6_000);
    return () => clearTimeout(timer);
  }, [placed]);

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
        setPlaced(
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

      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-md md:bottom-6"
      >
        {placed && (
          <p className="rounded-xl bg-green px-4 py-3 font-semibold text-on-green shadow-lg">{placed}</p>
        )}
      </div>

      <dialog
        ref={dialog}
        aria-labelledby="slip-title"
        onClick={(event) => {
          // A click on the dialog itself is a click on the backdrop.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-card p-0 text-ink sm:m-auto sm:max-w-md sm:rounded-2xl"
      >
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
              {winCondition(selection.line, selection.game)} The odds give that about a{" "}
              {formatPercent(selection.line.fairProb)} chance.
            </p>

            <label htmlFor="slip-stake" className="mt-5 mb-1.5 block font-semibold">
              How much?
            </label>
            <div className="flex items-center rounded-lg border border-edge bg-paper focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-green">
              <span aria-hidden className="pl-3 text-xl font-bold text-soft">
                $
              </span>
              <input
                id="slip-stake"
                value={stake}
                onChange={(event) => {
                  setStake(event.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9));
                  setProblem(null);
                }}
                inputMode="numeric"
                autoComplete="off"
                aria-describedby="slip-bankroll"
                className="h-13 w-full min-w-0 bg-transparent px-1.5 text-xl font-bold outline-none"
              />
              <span id="slip-bankroll" className="shrink-0 pr-3 text-sm text-soft">
                of {formatMoney(bankrollCents)}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {QUICK_STAKES.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  disabled={amount * 100 > bankrollCents}
                  aria-pressed={stake === String(amount)}
                  onClick={() => {
                    setStake(String(amount));
                    setProblem(null);
                  }}
                  className={cx(
                    "min-h-11 rounded-lg border font-semibold disabled:opacity-40",
                    stake === String(amount)
                      ? "border-green bg-wash"
                      : "border-edge hover:not-disabled:bg-wash",
                  )}
                >
                  ${amount}
                </button>
              ))}
            </div>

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
      </dialog>
    </SlipContext>
  );
}

/** One price on the board. */
export function OddsButton({
  game,
  line,
  children,
  ...button
}: Selection & { children: ReactNode; className: string; "aria-label": string }) {
  const open = use(SlipContext);
  return (
    <button type="button" onClick={() => open({ game, line })} {...button}>
      {children}
    </button>
  );
}
