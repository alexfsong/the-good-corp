"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { SHARE_SIDES } from "@/lib/betting/shares";
import { connect, isDemoCode } from "@/lib/kalshi/access";
import { KalshiError } from "@/lib/kalshi/client";
import { getOffers, placeOrder, type Filled, type Offer } from "@/lib/kalshi/exchange";

const orderSchema = z.object({
  ticker: z.string().min(1).max(200),
  kind: z.enum(["buy", "sell"]),
  side: z.enum(SHARE_SIDES),
  shares: z.number().int().min(1).max(100_000),
  priceCents: z.number().gt(0).lt(100),
});

export type OrderResult =
  | { ok: true; filled: Filled }
  /** Nobody offers that price any more. Comes with what they offer now, if anything. */
  | { ok: false; reason: "moved"; offer: Offer | null }
  | { ok: false; reason: "refused"; message: string }
  | { ok: false; reason: "unsure" | "unavailable" };

/** Anyone can send anything here, so this checks the code again and what they sent. */
export async function orderAction(
  code: string,
  input: z.infer<typeof orderSchema>,
): Promise<OrderResult> {
  const parsed = orderSchema.safeParse(input);
  if (typeof code !== "string" || !isDemoCode(code) || !parsed.success) {
    return { ok: false, reason: "unavailable" };
  }
  const order = parsed.data;
  try {
    const kalshi = connect();
    if (!kalshi) return { ok: false, reason: "unavailable" };
    const filled = await placeOrder(kalshi, order);
    if (filled) return { ok: true, filled };
    const offers = await getOffers(kalshi, order.ticker);
    return { ok: false, reason: "moved", offer: offers[order.side][order.kind] };
  } catch (error) {
    console.error("Kalshi order failed:", error);
    if (!(error instanceof KalshiError)) return { ok: false, reason: "unsure" };
    if (error.kind === "refused") return { ok: false, reason: "refused", message: error.message };
    return { ok: false, reason: error.kind === "unsure" ? "unsure" : "unavailable" };
  } finally {
    refresh();
  }
}
