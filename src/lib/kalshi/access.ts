import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { kalshi, type Kalshi } from "./client";

/**
 * The demo sits behind a link with a code in it. Anyone with the link gets in, and
 * without a code set nobody does.
 */
export function isDemoCode(code: string): boolean {
  const expected = process.env.DEMO_CODE;
  if (!expected) return false;
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(code), digest(expected));
}

/** Null until there's a key. Throws a KalshiError if the key can't be read. */
export function connect(): Kalshi | null {
  const id = process.env.KALSHI_DEMO_KEY_ID;
  const privateKey = process.env.KALSHI_DEMO_PRIVATE_KEY;
  return id && privateKey ? kalshi({ id: id.trim(), privateKey }) : null;
}
