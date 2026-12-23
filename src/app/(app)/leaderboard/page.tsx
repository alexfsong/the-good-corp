import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { card, cx, Loading, Tabs, textLink } from "@/components/ui";
import { verdict } from "@/lib/betting/score";
import { getDb } from "@/lib/db";
import { formatProfit } from "@/lib/format";
import { getLeaderboard, type Record } from "@/lib/queries";
import { requireViewer } from "@/lib/session";
import { enabledSports } from "@/lib/sports";

export const metadata: Metadata = { title: "Leaderboard" };

type Props = PageProps<"/leaderboard">;

export default function LeaderboardPage({ searchParams }: Props) {
  return (
    <>
      <h1 className="text-4xl">Leaderboard</h1>
      <Suspense
        fallback={
          <div className="mt-6">
            <Loading rows={5} height="h-16" />
          </div>
        }
      >
        <Leaderboard searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Leaderboard({ searchParams }: { searchParams: Props["searchParams"] }) {
  const [viewer, query] = await Promise.all([requireViewer(), searchParams]);

  const by = query.by === "profit" ? "profit" : "knowledge";
  const sports = enabledSports();
  const sport = sports.find((s) => s.slug === query.sport);
  const href = (next: { by?: string; sport?: string }) => {
    const params = new URLSearchParams();
    if (next.by === "profit") params.set("by", "profit");
    if (next.sport) params.set("sport", next.sport);
    return params.size ? `/leaderboard?${params}` : "/leaderboard";
  };

  const standings = await getLeaderboard(await getDb(), viewer, { by, sport: sport?.key });

  return (
    <div className="mt-3 grid gap-5">
      <div className="grid gap-2">
        <Tabs
          label="Rank by"
          joined
          items={[
            { name: "Ball knowledge", href: href({ sport: sport?.slug }), current: by === "knowledge" },
            { name: "Profit", href: href({ by: "profit", sport: sport?.slug }), current: by === "profit" },
          ]}
        />
        {sports.length > 1 && (
          <Tabs
            label="Sport"
            items={[undefined, ...sports].map((s) => ({
              name: s?.name ?? "All sports",
              href: href({ by, sport: s?.slug }),
              current: s === sport,
            }))}
          />
        )}
      </div>

      <p className="max-w-prose text-soft">
        {by === "knowledge"
          ? "A score of 50 means your picks won as often as the odds predicted. Win more than that and it climbs. Bet size doesn't matter."
          : `Paper money won or lost on finished picks${sport ? "" : ", and on shares sold or paid out"}. Starting over doesn't reset it.`}
      </p>

      <ol className={cx(card, "divide-y divide-rule overflow-hidden")}>
        {standings.map(({ person, record, rank }) => {
          const isViewer = person.id === viewer.id;
          return (
            <li key={person.id} className={cx("flex items-center gap-4 px-4 py-3", isViewer && "bg-wash")}>
              <span className="w-6 text-center text-lg font-bold text-soft">
                {rank ?? <span aria-label="Not ranked yet">–</span>}
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  href={isViewer ? "/you" : `/u/${person.username}`}
                  className="block truncate font-bold hover:underline"
                >
                  {person.username}
                  {isViewer && <span className="font-normal text-soft"> (you)</span>}
                </Link>
                <p className="text-sm text-soft">
                  {record.graded === 0 && rank !== null ? "All from shares" : describeRecord(record, by)}
                </p>
              </div>
              {rank !== null && (
                <p
                  className={cx(
                    "text-2xl font-extrabold",
                    by === "profit" && record.profitCents < 0 && "text-red",
                  )}
                >
                  {by === "knowledge" ? record.score : formatProfit(record.profitCents)}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {standings.length === 1 && (
        <p>
          It&apos;s just you so far.{" "}
          <Link href="/friends" className={textLink}>
            Invite some friends
          </Link>{" "}
          to have someone to beat.
        </p>
      )}
    </div>
  );
}

function describeRecord(record: Record, by: "knowledge" | "profit"): string {
  if (record.graded === 0) return "No picks graded yet";
  const wonLost = `${record.wins} won, ${record.graded - record.wins} lost`;
  return by === "knowledge" ? `${verdict(record.score, record.graded)}. ${wonLost}` : wonLost;
}
