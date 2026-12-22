import Link from "next/link";
import { payoutCents, profitCents } from "@/lib/betting/odds";
import { describeGame, describePick, describeScore } from "@/lib/describe";
import { formatDate, formatDay, formatMoney, formatPrice, formatTime } from "@/lib/format";
import type { PickWithGame } from "@/lib/queries";
import { cx } from "./ui";

type Props = { pick: PickWithGame; timeZone: string; now: Date; showPerson?: boolean };

export function PickList({
  picks,
  label,
  ...row
}: { picks: PickWithGame[]; label: string } & Omit<Props, "pick">) {
  return (
    <ul aria-label={label} className="divide-y divide-rule rounded-xl border border-rule bg-card">
      {picks.map((pick) => (
        <PickRow key={pick.id} pick={pick} {...row} />
      ))}
    </ul>
  );
}

function PickRow({ pick, timeZone, now, showPerson }: Props) {
  const { game } = pick;
  const { amount, note, tone } = outcome(pick);
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="font-bold">
          {showPerson && (
            <>
              <Link href={`/u/${pick.person.username}`} className="text-green hover:underline">
                {pick.person.username}
              </Link>{" "}
            </>
          )}
          {describePick(pick, game)}{" "}
          <span className="font-normal text-soft">{formatPrice(pick.price)}</span>
        </p>
        <p className="mt-0.5 text-sm text-soft">{gameLine(pick, timeZone, now)}</p>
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

function outcome({ status, stakeCents, price }: PickWithGame): {
  amount: string;
  note: string;
  tone?: "good" | "bad";
} {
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
