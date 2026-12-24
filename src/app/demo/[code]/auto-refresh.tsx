"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const INTERVAL = 15_000;

/** Prices move all the time, so get new ones while someone is looking. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, INTERVAL);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
