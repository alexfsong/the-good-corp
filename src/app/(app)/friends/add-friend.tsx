"use client";

import { useActionState } from "react";
import { requestFriendAction, type FriendRequestState } from "@/app/actions";
import { cx, plainButton } from "@/components/ui";
import type { RequestResult } from "@/lib/friends";

const MESSAGES: Record<RequestResult, (name: string) => string> = {
  sent: (name) => `Asked ${name} to be friends.`,
  accepted: (name) => `You and ${name} are friends now.`,
  already: (name) => `You and ${name} are already friends, or your request is waiting.`,
  self: () => "That's you.",
  not_found: (name) => `Nobody here is called ${name}. Check the spelling, or send the invite link.`,
};

export function AddFriendForm() {
  const [state, action, pending] = useActionState<FriendRequestState, FormData>(
    requestFriendAction,
    null,
  );
  const failed = state?.result === "not_found" || state?.result === "self";

  return (
    <form action={action}>
      <label htmlFor="friend-username" className="mb-1.5 block font-semibold">
        Already here? Add them by username
      </label>
      <div className="flex gap-2">
        <input
          id="friend-username"
          name="username"
          required
          maxLength={40}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="h-12 min-w-0 flex-1 rounded-lg border border-edge bg-card px-3"
        />
        <button type="submit" disabled={pending} className={cx(plainButton, "min-h-12 px-6")}>
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      <p role="status" className={cx("mt-2 min-h-6 text-sm", failed ? "font-medium text-red" : "text-soft")}>
        {state && MESSAGES[state.result](state.username)}
      </p>
    </form>
  );
}
