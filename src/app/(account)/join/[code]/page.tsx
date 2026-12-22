import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { acceptInviteAction } from "@/app/actions";
import { cx, Loading, primaryButton, textLink } from "@/components/ui";
import { getDb } from "@/lib/db";
import { areFriends, findByInvite } from "@/lib/friends";
import { getViewer } from "@/lib/session";
import { SignUpForm } from "../../forms";

type Props = PageProps<"/join/[code]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const inviter = await findByInvite(await getDb(), code);
  return {
    title: inviter ? `${inviter.username} wants to know if you know ball` : "Invite",
    robots: { index: false },
  };
}

export default function JoinPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading rows={1} height="h-96" />}>
      <Join params={params} />
    </Suspense>
  );
}

async function Join({ params }: { params: Props["params"] }) {
  const { code } = await params;
  const db = await getDb();
  const [viewer, inviter] = await Promise.all([getViewer(), findByInvite(db, code)]);

  if (!inviter) {
    return (
      <>
        <h1 className="text-4xl">This invite link doesn&apos;t work</h1>
        <p className="mt-3 text-soft">Ask your friend to send it again, or start without it.</p>
        <Link href={viewer ? "/games" : "/signup"} className={cx(primaryButton, "mt-7")}>
          {viewer ? "Go to games" : "Create an account"}
        </Link>
      </>
    );
  }

  if (!viewer) {
    return (
      <>
        <h1 className="text-4xl">{inviter.username} wants to know if you know ball</h1>
        <p className="mt-3 text-soft">
          Join to bet on real games with $1,000 in paper money. You and {inviter.username} will see
          each other&apos;s picks.
        </p>
        <SignUpForm invite={code} />
        <p className="mt-6 text-soft">
          Already have an account?{" "}
          <Link href={`/login?invite=${encodeURIComponent(code)}`} className={textLink}>
            Log in
          </Link>
        </p>
      </>
    );
  }

  if (viewer.id === inviter.id) {
    return (
      <>
        <h1 className="text-4xl">This is your own invite link</h1>
        <p className="mt-3 text-soft">Send it to your friends. You&apos;re friends once they join.</p>
        <Link href="/friends" className={cx(primaryButton, "mt-7")}>
          Go to friends
        </Link>
      </>
    );
  }

  if (await areFriends(db, viewer.id, inviter.id)) redirect("/friends");

  return (
    <>
      <h1 className="text-4xl">Add {inviter.username} as a friend?</h1>
      <p className="mt-3 text-soft">You&apos;ll see each other&apos;s picks and records.</p>
      <form action={acceptInviteAction.bind(null, code)}>
        <button type="submit" className={cx(primaryButton, "mt-7 min-h-13 px-6 text-lg")}>
          Add {inviter.username}
        </button>
      </form>
    </>
  );
}
