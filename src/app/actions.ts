"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { placeBet, startOver, type PlaceBetResult } from "@/lib/bets";
import { SHARE_SIDES } from "@/lib/betting/shares";
import { MARKETS, SIDES } from "@/lib/betting/types";
import { getDb } from "@/lib/db";
import {
  acceptInvite,
  acceptRequest,
  removeFriend,
  requestFriend,
  type RequestResult,
} from "@/lib/friends";
import { getLatestPrice } from "@/lib/odds";
import { findQuestion } from "@/lib/questions";
import { requireViewer } from "@/lib/session";
import { buyShares, sellShares, settleQuestion, type TradeResult } from "@/lib/trades";

// Anyone can send any data to these, so each one checks who's asking and what they sent.

const betSchema = z.object({
  gameId: z.string().min(1).max(100),
  market: z.enum(MARKETS),
  side: z.enum(SIDES),
  point: z.number().nullable(),
  price: z.number(),
  stakeCents: z.number(),
});

export async function placeBetAction(input: z.infer<typeof betSchema>): Promise<PlaceBetResult> {
  const viewer = await requireViewer();
  const parsed = betSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "unavailable" };
  const result = await placeBet(await getDb(), viewer.id, parsed.data);
  refresh();
  return result;
}

const tradeSchema = z.object({
  action: z.enum(["buy", "sell"]),
  outcomeId: z.string().min(1).max(200),
  side: z.enum(SHARE_SIDES),
  shares: z.number(),
  priceCents: z.number(),
});

export async function tradeAction(input: z.infer<typeof tradeSchema>): Promise<TradeResult> {
  const viewer = await requireViewer();
  const parsed = tradeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "unavailable" };
  const { action, ...order } = parsed.data;
  const db = await getDb();
  const trade = () => (action === "buy" ? buyShares : sellShares)(db, viewer.id, order);

  let result = await trade();
  const question = findQuestion(order.outcomeId);
  if (!result.ok && result.reason === "stale" && question && (await getLatestPrice(question))) {
    result = await trade();
  }
  refresh();
  return result;
}

const settleSchema = z.object({
  questionId: z.string().min(1).max(100),
  winnerId: z.string().min(1).max(200),
});

export async function settleAction(form: FormData): Promise<void> {
  const viewer = await requireViewer();
  if (!viewer.isAdmin) throw new Error("Only admins can say who won");
  const { questionId, winnerId } = settleSchema.parse(Object.fromEntries(form));
  await settleQuestion(await getDb(), questionId, winnerId);
  refresh();
}

export async function startOverAction(): Promise<void> {
  const viewer = await requireViewer();
  await startOver(await getDb(), viewer.id);
  refresh();
}

export type FriendRequestState = { result: RequestResult; username: string } | null;

export async function requestFriendAction(
  _previous: FriendRequestState,
  form: FormData,
): Promise<FriendRequestState> {
  const viewer = await requireViewer();
  const username = String(form.get("username") ?? "").slice(0, 100).trim();
  const { result, person } = await requestFriend(await getDb(), viewer.id, username);
  refresh();
  return { result, username: person?.username ?? username };
}

const idSchema = z.string().min(1).max(100);

export async function acceptRequestAction(fromId: string): Promise<void> {
  const viewer = await requireViewer();
  await acceptRequest(await getDb(), viewer.id, idSchema.parse(fromId));
  refresh();
}

export async function removeFriendAction(otherId: string): Promise<void> {
  const viewer = await requireViewer();
  await removeFriend(await getDb(), viewer.id, idSchema.parse(otherId));
  refresh();
}

export async function acceptInviteAction(code: string): Promise<void> {
  const viewer = await requireViewer();
  await acceptInvite(await getDb(), viewer.id, idSchema.parse(code));
  refresh();
}
