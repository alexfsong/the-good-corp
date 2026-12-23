import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { acceptRequestAction, removeFriendAction } from "@/app/actions";
import { PickList } from "@/components/pick-row";
import { card, cx, Loading, plainButton, primaryButton } from "@/components/ui";
import { getDb } from "@/lib/db";
import { listFriends, listRequests, type Person } from "@/lib/friends";
import { getActivity } from "@/lib/queries";
import { requireViewer } from "@/lib/session";
import { getTimeZone } from "@/lib/time-zone";
import { AddFriendForm } from "./add-friend";
import { InviteLink } from "./invite-link";

export const metadata: Metadata = { title: "Friends" };

export default function FriendsPage() {
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl">Friends</h1>
        <a href="#invite" className={plainButton}>
          Invite
        </a>
      </div>
      <Suspense
        fallback={
          <div className="mt-6">
            <Loading />
          </div>
        }
      >
        <Friends />
      </Suspense>
    </>
  );
}

async function Friends() {
  const [viewer, timeZone] = await Promise.all([requireViewer(), getTimeZone()]);
  const now = new Date();
  const db = await getDb();
  const [friends, requests] = await Promise.all([
    listFriends(db, viewer.id),
    listRequests(db, viewer.id),
  ]);
  const picks = await getActivity(db, friends.map((f) => f.id), { limit: 20 });

  const invite = (
    <Section id="invite" title={friends.length ? "Invite more friends" : "Get your friends in here"}>
      <p className="mb-4 max-w-prose text-soft">
        Anyone who joins with your link becomes your friend, and you&apos;ll see each other&apos;s
        picks.
      </p>
      <InviteLink code={viewer.inviteCode} />
      <div className="mt-3">
        <AddFriendForm />
      </div>
    </Section>
  );

  return (
    <div className="mt-6 grid gap-10">
      {requests.received.length > 0 && (
        <Section title="Wants to be friends">
          <PeopleList people={requests.received}>
            {(person) => (
              <>
                <form action={removeFriendAction.bind(null, person.id)}>
                  <button type="submit" aria-label={`Ignore ${person.username}`} className={plainButton}>
                    Ignore
                  </button>
                </form>
                <form action={acceptRequestAction.bind(null, person.id)}>
                  <button type="submit" aria-label={`Accept ${person.username}`} className={primaryButton}>
                    Accept
                  </button>
                </form>
              </>
            )}
          </PeopleList>
        </Section>
      )}

      {friends.length === 0 && invite}

      {friends.length > 0 && (
        <Section title="Latest picks">
          {picks.length > 0 ? (
            <PickList picks={picks} label="Friends' latest picks" timeZone={timeZone} now={now} showPerson />
          ) : (
            <p className="text-soft">Your friends haven&apos;t picked anything yet.</p>
          )}
        </Section>
      )}

      {friends.length > 0 && (
        <Section title="Your friends">
          <PeopleList people={friends}>
            {(person) => (
              <details className="relative">
                <summary className="flex min-h-11 list-none items-center rounded-lg px-3 font-semibold text-soft hover:bg-wash">
                  Remove<span className="sr-only"> {person.username}</span>
                </summary>
                <form
                  action={removeFriendAction.bind(null, person.id)}
                  className="absolute top-full right-0 z-10 mt-1 w-64 rounded-xl border border-edge bg-card p-3 shadow-lg"
                >
                  <p className="mb-3 text-sm">
                    You and {person.username} won&apos;t see each other&apos;s picks anymore.
                  </p>
                  <button type="submit" className={cx(plainButton, "w-full")}>
                    Remove {person.username}
                  </button>
                </form>
              </details>
            )}
          </PeopleList>
        </Section>
      )}

      {requests.sent.length > 0 && (
        <Section title="Waiting for an answer">
          <PeopleList people={requests.sent}>
            {(person) => (
              <form action={removeFriendAction.bind(null, person.id)}>
                <button
                  type="submit"
                  aria-label={`Cancel your request to ${person.username}`}
                  className={plainButton}
                >
                  Cancel
                </button>
              </form>
            )}
          </PeopleList>
        </Section>
      )}

      {friends.length > 0 && invite}
    </div>
  );
}

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id}>
      <h2 className="mb-3 text-xl">{title}</h2>
      {children}
    </section>
  );
}

function PeopleList({
  people,
  children,
}: {
  people: Person[];
  children: (person: Person) => ReactNode;
}) {
  return (
    <ul className={cx(card, "divide-y divide-rule")}>
      {people.map((person) => (
        <li key={person.id} className="flex min-h-15 items-center justify-between gap-3 py-2 pr-2 pl-4">
          <Link href={`/u/${person.username}`} className="min-w-0 truncate font-bold hover:underline">
            {person.username}
          </Link>
          <div className="flex shrink-0 gap-2">{children(person)}</div>
        </li>
      ))}
    </ul>
  );
}
