import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { acceptRequestAction, requestFriendAction } from "@/app/actions";
import { cx, Loading, primaryButton, Skeleton } from "@/components/ui";
import { getDb } from "@/lib/db";
import { findByUsername, getFriendStatus, type FriendStatus, type Person } from "@/lib/friends";
import { gradeFinishedGames } from "@/lib/odds";
import { requireViewer } from "@/lib/session";
import { getTimeZone } from "@/lib/time-zone";
import { Profile } from "../../profile";

type Props = PageProps<"/u/[username]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: decodeURIComponent((await params).username), robots: { index: false } };
}

export default function PersonPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <div className="grid gap-6">
          <Skeleton className="h-10 w-48" />
          <Loading />
        </div>
      }
    >
      <PersonProfile params={params} />
    </Suspense>
  );
}

async function PersonProfile({ params }: { params: Props["params"] }) {
  const [viewer, timeZone, { username }] = await Promise.all([
    requireViewer(),
    getTimeZone(),
    params,
  ]);
  const db = await getDb();
  const person = await findByUsername(db, decodeURIComponent(username));
  if (!person) notFound();
  if (person.id === viewer.id) redirect("/you");
  after(gradeFinishedGames);

  const status = await getFriendStatus(db, viewer.id, person.id);
  return (
    <>
      <h1 className="truncate text-4xl">{person.username}</h1>
      {status === "friends" ? (
        <Profile person={person} isViewer={false} timeZone={timeZone} />
      ) : (
        <NotFriends person={person} status={status} />
      )}
    </>
  );
}

function NotFriends({ person, status }: { person: Person; status: Exclude<FriendStatus, "friends"> }) {
  async function ask() {
    "use server";
    const form = new FormData();
    form.set("username", person.username);
    await requestFriendAction(null, form);
  }

  return (
    <div className="mt-4">
      <p className="max-w-prose text-soft">
        {status === "sent"
          ? `You asked ${person.username} to be friends. You'll see their picks once they accept.`
          : "Only friends can see each other's picks and records."}
      </p>
      {status === "none" && (
        <form action={ask}>
          <button type="submit" className={cx(primaryButton, "mt-5")}>
            Ask to be friends
          </button>
        </form>
      )}
      {status === "received" && (
        <form action={acceptRequestAction.bind(null, person.id)}>
          <button type="submit" className={cx(primaryButton, "mt-5")}>
            Accept {person.username}&apos;s request
          </button>
        </form>
      )}
    </div>
  );
}
