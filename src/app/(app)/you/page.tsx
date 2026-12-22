import type { Metadata } from "next";
import { after } from "next/server";
import { Suspense } from "react";
import { Loading, Skeleton } from "@/components/ui";
import { gradeFinishedGames } from "@/lib/odds";
import { requireViewer } from "@/lib/session";
import { getTimeZone } from "@/lib/time-zone";
import { Profile } from "../profile";
import { LogOutButton } from "./log-out";

export const metadata: Metadata = { title: "You" };

export default function YouPage() {
  return (
    <Suspense
      fallback={
        <div className="grid gap-6">
          <Skeleton className="h-10 w-48" />
          <Loading />
        </div>
      }
    >
      <You />
    </Suspense>
  );
}

async function You() {
  const [viewer, timeZone] = await Promise.all([requireViewer(), getTimeZone()]);
  after(gradeFinishedGames);
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="min-w-0 truncate text-4xl">{viewer.username}</h1>
        <LogOutButton />
      </div>
      <Profile person={viewer} isViewer timeZone={timeZone} />
    </>
  );
}
