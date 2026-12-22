"use client";

import { useState, useSyncExternalStore } from "react";
import { cx, primaryButton } from "@/components/ui";

const noUpdates = () => () => {};
const canShare = () => window.matchMedia("(pointer: coarse)").matches && "share" in navigator;

export function InviteLink({ code }: { code: string }) {
  const origin = useSyncExternalStore(noUpdates, () => window.location.origin, () => "");
  const shares = useSyncExternalStore(noUpdates, canShare, () => false);
  const [message, setMessage] = useState("");
  const link = `${origin}/join/${code}`;

  async function send() {
    try {
      if (shares) {
        await navigator.share({ title: "Do you know ball?", url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setMessage("Copied. Now paste it to a friend.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage("Couldn't copy it. Press and hold the link to copy it yourself.");
    }
  }

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          readOnly
          aria-label="Your invite link"
          value={link}
          onFocus={(event) => event.currentTarget.select()}
          className="h-12 min-w-0 rounded-lg border border-edge bg-card px-3 sm:flex-1"
        />
        <button type="button" onClick={send} className={cx(primaryButton, "min-h-12 px-6")}>
          {shares ? "Send invite link" : "Copy invite link"}
        </button>
      </div>
      <p role="status" className="mt-2 min-h-6 text-sm text-soft">
        {message}
      </p>
    </div>
  );
}
