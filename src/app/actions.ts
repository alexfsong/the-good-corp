"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { placeBet, startOver, type PlaceBetResult } from "@/lib/bets";
import { MARKETS, SIDES } from "@/lib/betting/types";
import { getDb } from "@/lib/db";
import {
  acceptInvite,
  acceptRequest,
  removeFriend,
  requestFriend,
  type RequestResult,
} from "@/lib/friends";
import { requireViewer } from "@/lib/session";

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
