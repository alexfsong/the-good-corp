"use client";

import { useState } from "react";
import { plainButton } from "@/components/ui";
import { authClient, leaveTo } from "@/lib/auth-client";

export function LogOutButton() {
  const [state, setState] = useState<"idle" | "pending" | "failed">("idle");

  async function logOut() {
    setState("pending");
    const { error } = await authClient.signOut().catch(() => ({ error: true }));
    if (error) setState("failed");
    else leaveTo("/");
  }

  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={logOut} disabled={state === "pending"} className={plainButton}>
        Log out
      </button>
      {state === "failed" && (
        <p role="alert" className="text-red">
          That didn&apos;t work. Try again.
        </p>
      )}
    </div>
  );
}
