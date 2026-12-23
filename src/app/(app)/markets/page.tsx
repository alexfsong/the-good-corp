import type { Metadata } from "next";
import { Suspense } from "react";
import { StartOver } from "@/components/start-over";
import { Loading } from "@/components/ui";
import { getDb } from "@/lib/db";
import { getOddsSource } from "@/lib/odds";
import { getQuestions } from "@/lib/queries";
import { requireViewer } from "@/lib/session";
import { getTimeZone } from "@/lib/time-zone";
import { QuestionBox } from "./question";
import { TradeSlipProvider } from "./trade-slip";

export const metadata: Metadata = { title: "Markets" };

export default function MarketsPage() {
  return (
    <>
      <h1 className="text-4xl">Markets</h1>
      <p className="mt-3 max-w-prose text-soft">
        Buy shares in who you think will win. Each one pays $1 if you&apos;re right and nothing if
        you&apos;re wrong. Prices move all season, and you can sell early.
      </p>
      <Suspense
        fallback={
          <div className="mt-5">
            <Loading rows={2} height="h-96" />
          </div>
        }
      >
        <Markets />
      </Suspense>
    </>
  );
}

async function Markets() {
  const [viewer, timeZone] = await Promise.all([requireViewer(), getTimeZone()]);
  const now = new Date();
  const source = getOddsSource();
  const items = await getQuestions(await getDb(), viewer, source, now);

  return (
    <div className="mt-5 grid gap-5">
      {source.isSample && (
        <p className="rounded-xl bg-wash px-4 py-3">
          <strong>These prices are made up.</strong> Real ones show up once an odds key is set.
        </p>
      )}

      <StartOver viewer={viewer} />

      <TradeSlipProvider bankrollCents={viewer.bankrollCents}>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {items.map((item) => (
            <QuestionBox
              key={item.id}
              item={item}
              isAdmin={viewer.isAdmin}
              timeZone={timeZone}
              now={now}
            />
          ))}
        </div>
      </TradeSlipProvider>
    </div>
  );
}
