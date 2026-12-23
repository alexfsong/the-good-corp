import Link from "next/link";
import { settleAction } from "@/app/actions";
import { card, cx, personLink, plainButton, Skeleton } from "@/components/ui";
import { sharePrices, shareWorthCents, type ShareSide } from "@/lib/betting/shares";
import { contenderName } from "@/lib/describe";
import {
  formatAgo,
  formatCents,
  formatDeadline,
  formatMoney,
  formatPercent,
  formatProfit,
  formatShares,
} from "@/lib/format";
import type { QuestionCard, Shares } from "@/lib/queries";
import { More } from "./more";
import { TradeButton, type Trade } from "./trade-slip";

/** Rows to show before "Show more". */
const TOP = 5;

type Row = QuestionCard["outcomes"][number];

export function QuestionBox({
  item,
  isAdmin,
  timeZone,
  now,
}: {
  item: QuestionCard;
  isAdmin: boolean;
  timeZone: string;
  now: Date;
}) {
  const { question, outcomes, updatedAt, failed } = item;
  const isOpen = item.status === "open";
  const isTrading = isOpen && now < question.closesAt;
  // Under 1% there's nothing to trade, so only show the ones they have shares in.
  const rows = isOpen ? outcomes.filter((o) => o.chance >= 0.01 || o.yours) : [];
  const top = rows.filter((row, place) => place < TOP || row.yours);
  const rest = rows.filter((row) => !top.includes(row));
  const titleId = `${item.id}-title`;

  return (
    <article id={item.id} aria-labelledby={titleId} className={cx(card, "scroll-mt-20 px-4 pt-4 pb-1")}>
      <h2 id={titleId} className="text-xl">
        Who wins {question.prize}?
      </h2>
      <p className="mt-1.5 mb-3 text-sm text-soft">
        {isTrading
          ? `${updatedAt ? `Prices from ${formatAgo(updatedAt, now)}. ` : ""}Closes ${formatDeadline(question.closesAt, timeZone, now)}.`
          : describeEnd(item)}
      </p>

      {isTrading && rows.length === 0 && <NoPrices failed={failed} />}

      {rows.length > 0 && (
        <ul>
          {top.map((row) => (
            <OutcomeRow key={row.id} row={row} question={question} isTrading={isTrading} />
          ))}
          {rest.length > 0 && (
            <More count={rest.length}>
              {rest.map((row) => (
                <OutcomeRow key={row.id} row={row} question={question} isTrading={isTrading} />
              ))}
            </More>
          )}
        </ul>
      )}

      {item.friends.length > 0 && <FriendsShares shares={item.friends} />}
      {isAdmin && isOpen && outcomes.length > 0 && <Settle item={item} />}
    </article>
  );
}

function describeEnd({ status, question, winner }: QuestionCard): string {
  if (status === "void") return "This one was called off, and everyone got their money back.";
  if (status === "settled" && winner) {
    return `${contenderName({ name: winner, question })} won, and every share has been paid out.`;
  }
  return "Trading has closed. Shares pay out once the result is in.";
}

function NoPrices({ failed }: { failed: boolean }) {
  // Only the first visitor sees this, for the second or two the prices take to arrive.
  if (!failed) {
    return (
      <div className="grid gap-2 pb-3">
        <span className="sr-only">Getting the prices…</span>
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
      </div>
    );
  }
  return (
    <p className="pb-3 text-soft">
      Couldn&apos;t get the prices. This page tries again every few minutes.
    </p>
  );
}

const button = "min-h-11 rounded-lg text-sm font-bold transition-colors";

function OutcomeRow({
  row,
  question,
  isTrading,
}: {
  row: Row;
  question: QuestionCard["question"];
  isTrading: boolean;
}) {
  const { id, name, chance, yours } = row;
  const contender = { name, question: { prize: question.prize, sport: question.sport } };
  const prices = isTrading ? sharePrices(chance) : null;
  const trade = (action: Trade["action"], side: ShareSide): Trade => ({
    action,
    outcomeId: id,
    side,
    priceCents: prices![side][action],
    chance,
    contender,
    held: yours?.side === side ? { shares: yours.shares, costCents: yours.costCents } : undefined,
  });

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] items-center gap-x-2 gap-y-1 border-t border-rule py-2">
      <div className={cx("leading-tight", !prices && "col-span-full py-1")}>
        <p className="font-bold wrap-break-word">{contenderName(contender)}</p>
        <p className="mt-0.5 text-sm text-soft">
          {chance > 0 ? `${formatPercent(chance)} chance` : "Off the board"}
        </p>
      </div>

      {prices && !yours && (
        <>
          <TradeButton
            trade={trade("buy", "yes")}
            className={cx(button, "bg-wash text-green hover:bg-green hover:text-on-green")}
          >
            <span className="sr-only">{contenderName(contender)} to win: </span>
            Yes {formatCents(prices.yes.buy)}
          </TradeButton>
          <TradeButton
            trade={trade("buy", "no")}
            className={cx(button, "bg-red-wash text-red hover:bg-red hover:text-card")}
          >
            <span className="sr-only">{contenderName(contender)} to win: </span>
            No {formatCents(prices.no.buy)}
          </TradeButton>
        </>
      )}
      {prices && yours && (
        <>
          {(["buy", "sell"] as const).map((action) => (
            <TradeButton
              key={action}
              trade={trade(action, yours.side)}
              className={cx(button, "border border-edge hover:bg-wash")}
            >
              {action === "buy" ? "Buy" : "Sell"} {formatCents(prices[yours.side][action])}
              <span className="sr-only">
                , {contenderName(contender)} {yours.side === "yes" ? "to win" : "not to win"}
              </span>
            </TradeButton>
          ))}
        </>
      )}
      {yours && <YourShares shares={yours} />}
    </li>
  );
}

function YourShares({ shares: { side, shares, costCents, chance } }: { shares: Shares }) {
  const worth = shares * shareWorthCents(side, chance);
  return (
    <p className="col-span-full pb-1 text-sm">
      <strong className="font-semibold text-green">
        {formatShares(shares)} on {side}
      </strong>
      {chance > 0 && (
        <>
          , worth {formatMoney(worth)}{" "}
          <span className={cx(worth < costCents ? "text-red" : "text-soft")}>
            ({formatProfit(worth - costCents)})
          </span>
        </>
      )}
    </p>
  );
}

function FriendsShares({ shares }: { shares: Shares[] }) {
  return (
    <ul
      aria-label="Friends' shares"
      className="flex flex-wrap gap-x-4 gap-y-1 border-t border-rule py-3 text-sm"
    >
      {shares.map((s) => (
        <li key={`${s.person.id} ${s.outcomeId} ${s.side}`}>
          <Link href={`/u/${s.person.username}`} className={personLink}>
            {s.person.username}
          </Link>{" "}
          <strong className="font-semibold">
            {contenderName(s)} {s.side === "yes" ? "to win" : "not to win"}
          </strong>
        </li>
      ))}
    </ul>
  );
}

/** Only admins see this. It pays everyone, so it takes a few deliberate steps. */
function Settle({ item: { id, question, outcomes } }: { item: QuestionCard }) {
  return (
    <details className="border-t border-rule">
      <summary className="flex min-h-11 items-center text-sm font-semibold text-soft hover:text-ink">
        Say who won
      </summary>
      <form action={settleAction} className="grid gap-3 pt-1 pb-4">
        <input type="hidden" name="questionId" value={id} />
        <select
          name="winnerId"
          required
          defaultValue=""
          aria-label={`Who won ${question.prize}`}
          className="h-12 w-full rounded-lg border border-edge bg-card px-3"
        >
          <option value="" disabled>
            Pick the winner
          </option>
          {outcomes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
          <option value="void">Nobody. Give everyone their money back</option>
        </select>
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" required className="mt-0.5 size-5 shrink-0 accent-green" />
          It&apos;s official. This pays everyone&apos;s shares and can&apos;t be undone.
        </label>
        <button type="submit" className={plainButton}>
          Pay everyone
        </button>
      </form>
    </details>
  );
}
