import Link from "next/link";
import type { ReactNode } from "react";
import { payoutCents, profitCents } from "@/lib/betting/odds";
import { shareWorthCents } from "@/lib/betting/shares";
import { describeGame, describePick, describeScore, describeShares } from "@/lib/describe";
import {
  formatCents,
  formatDate,
  formatDay,
  formatMoney,
  formatPrice,
  formatProfit,
  formatShares,
  formatTime,
} from "@/lib/format";
import type { Person } from "@/lib/friends";
import type { PickWithGame, Shares } from "@/lib/queries";
import { cx, personLink } from "./ui";

type Result = { amount: string; note: string; tone?: "good" | "bad" };

/** Bets on games, shares in markets, or both. */
export function PickList({
  picks,
  label,
  timeZone,
  now,
  showPerson,
}: {
  picks: (PickWithGame | Shares)[];
  label: string;
  timeZone: string;
  now: Date;
  showPerson?: boolean;
}) {
  return (
    <ul aria-label={label} className="divide-y divide-rule rounded-xl border border-rule bg-card">
      {picks.map((pick) =>
        "game" in pick ? (
          <Row
            key={pick.id}
            person={showPerson && pick.person}
            result={outcome(pick)}
            detail={gameLine(pick, timeZone, now)}
          >
            {describePick(pick, pick.game)}{" "}
            <span className="font-normal text-soft">{formatPrice(pick.price)}</span>
          </Row>
        ) : (
          <Row
            key={`${pick.person.id} ${pick.outcomeId} ${pick.side}`}
            person={showPerson && pick.person}
            result={sharesResult(pick)}
            detail={sharesLine(pick, timeZone)}
          >
            {describeShares(pick.side, pick)}
          </Row>
        ),
      )}
    </ul>
  );
}

function Row({
  person,
  result: { amount, note, tone },
  detail,
  children,
}: {
  person?: Person | false;
  result: Result;
  detail: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="font-bold">
          {person && (
            <>
              <Link href={`/u/${person.username}`} className={personLink}>
                {person.username}
              </Link>{" "}
            </>
          )}
          {children}
        </p>
        <p className="mt-0.5 text-sm text-soft">{detail}</p>
      </div>
      <div className="shrink-0 text-right">
        <p
          className={cx(
            "font-bold",
            tone === "good" && "text-green",
            tone === "bad" && "text-red",
          )}
        >
          {amount}
        </p>
        <p className="mt-0.5 text-sm text-soft">{note}</p>
      </div>
    </li>
  );
}

function gameLine({ game }: PickWithGame, timeZone: string, now: Date): string {
  if (game.homeScore !== null && game.awayScore !== null) {
    return `${describeScore(game)}, ${formatDate(game.startsAt, timeZone)}`;
  }
  if (game.startsAt <= now) return `${describeGame(game)}, started ${formatTime(game.startsAt, timeZone)}`;
  const day = formatDay(game.startsAt, timeZone, now);
  return `${describeGame(game)}, ${day} ${formatTime(game.startsAt, timeZone)}`;
}

const ENDINGS = { sold: "Sold", paid: "Paid out", void: "Called off" };

function sharesLine({ shares, costCents, closedAt, ending }: Shares, timeZone: string): string {
  if (closedAt && ending) return `${ENDINGS[ending]}, ${formatDate(closedAt, timeZone)}`;
  return `${formatShares(shares)} at ${formatCents(Math.round(costCents / shares))}`;
}

function sharesResult(item: Shares): Result {
  const { side, shares, chance, costCents, profitCents: made, ending } = item;
  if (!ending) {
    const worth = shares * shareWorthCents(side, chance);
    const gain = worth - costCents;
    return { amount: formatMoney(worth), note: `${formatProfit(gain)} so far` };
  }
  if (made === 0) return { amount: ending === "void" ? "Money back" : "Broke even", note: "" };
  return made > 0
    ? { amount: `${ending === "sold" ? "Made" : "Won"} ${formatMoney(made)}`, note: "", tone: "good" }
    : { amount: `Lost ${formatMoney(-made)}`, note: "", tone: "bad" };
}

function outcome({ status, stakeCents, price }: PickWithGame): Result {
  const stake = formatMoney(stakeCents);
  switch (status) {
    case "open":
      return { amount: stake, note: `to win ${formatMoney(profitCents(stakeCents, price))}` };
    case "won":
      return {
        amount: `Won ${formatMoney(profitCents(stakeCents, price))}`,
        note: `${formatMoney(payoutCents(stakeCents, price))} back`,
        tone: "good",
      };
    case "lost":
      return { amount: `Lost ${stake}`, note: "", tone: "bad" };
    case "push":
      return { amount: "Push", note: `${stake} back` };
    case "void":
      return { amount: "Called off", note: `${stake} back` };
  }
}
