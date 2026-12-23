import { startOverAction } from "@/app/actions";
import { isBroke } from "@/lib/bets";
import { getDb } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import type { Viewer } from "@/lib/session";
import { plainButton } from "./ui";

/** Offers a fresh bankroll to someone who's nearly out. */
export async function StartOver({ viewer }: { viewer: Viewer }) {
  if (!(await isBroke(await getDb(), viewer.id, viewer.bankrollCents))) return null;
  return (
    <form action={startOverAction} className="flex flex-wrap items-center gap-3 rounded-xl bg-wash px-4 py-3">
      <p className="flex-1 basis-60">
        You&apos;re down to {formatMoney(viewer.bankrollCents)}. You can start over with $1,000. Your
        record stays, and your profile will show the restart.
      </p>
      <button type="submit" className={plainButton}>
        Start over
      </button>
    </form>
  );
}
