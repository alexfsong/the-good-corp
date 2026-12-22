import { and, eq, ne, or } from "drizzle-orm";
import type { Db } from "./db";
import { friendship, player, user } from "./db/schema";

export type Person = { id: string; username: string };

const person = { id: user.id, username: user.username, displayUsername: user.displayUsername };

export function toPerson(row: {
  id: string;
  username: string | null;
  displayUsername: string | null;
}): Person {
  return { id: row.id, username: row.displayUsername ?? row.username ?? "Player" };
}

/** The table stores each pair once, lower id first. */
function pair(a: string, b: string) {
  const [userA, userB] = a < b ? [a, b] : [b, a];
  return { userA, userB };
}

function isPair(a: string, b: string) {
  const { userA, userB } = pair(a, b);
  return and(eq(friendship.userA, userA), eq(friendship.userB, userB));
}

export async function findByUsername(db: Db, username: string): Promise<Person | null> {
  const [row] = await db
    .select(person)
    .from(user)
    .where(eq(user.username, username.trim().replace(/^@/, "").toLowerCase()));
  return row ? toPerson(row) : null;
}

export async function findByInvite(db: Db, code: string): Promise<Person | null> {
  const [row] = await db
    .select(person)
    .from(player)
    .innerJoin(user, eq(user.id, player.userId))
    .where(eq(player.inviteCode, code));
  return row ? toPerson(row) : null;
}

export async function listFriends(db: Db, userId: string): Promise<Person[]> {
  const rows = await db
    .select(person)
    .from(friendship)
    .innerJoin(user, and(ne(user.id, userId), or(eq(user.id, friendship.userA), eq(user.id, friendship.userB))))
    .where(
      and(
        eq(friendship.status, "accepted"),
        or(eq(friendship.userA, userId), eq(friendship.userB, userId)),
      ),
    )
    .orderBy(user.username);
  return rows.map(toPerson);
}

export async function listRequests(
  db: Db,
  userId: string,
): Promise<{ received: Person[]; sent: Person[] }> {
  const rows = await db
    .select({ ...person, requestedBy: friendship.requestedBy })
    .from(friendship)
    .innerJoin(user, and(ne(user.id, userId), or(eq(user.id, friendship.userA), eq(user.id, friendship.userB))))
    .where(
      and(
        eq(friendship.status, "pending"),
        or(eq(friendship.userA, userId), eq(friendship.userB, userId)),
      ),
    )
    .orderBy(friendship.createdAt);
  return {
    received: rows.filter((r) => r.requestedBy !== userId).map(toPerson),
    sent: rows.filter((r) => r.requestedBy === userId).map(toPerson),
  };
}

export type FriendStatus = "friends" | "sent" | "received" | "none";

export async function getFriendStatus(
  db: Db,
  userId: string,
  otherId: string,
): Promise<FriendStatus> {
  const [row] = await db.select().from(friendship).where(isPair(userId, otherId));
  if (!row) return "none";
  if (row.status === "accepted") return "friends";
  return row.requestedBy === userId ? "sent" : "received";
}

export async function areFriends(db: Db, a: string, b: string): Promise<boolean> {
  return (await getFriendStatus(db, a, b)) === "friends";
}

export type RequestResult = "sent" | "accepted" | "already" | "self" | "not_found";

/** Asks someone to be friends. If they already asked you, this accepts. */
export async function requestFriend(
  db: Db,
  userId: string,
  username: string,
): Promise<{ result: RequestResult; person: Person | null }> {
  const target = await findByUsername(db, username);
  if (!target) return { result: "not_found", person: null };
  if (target.id === userId) return { result: "self", person: target };

  const [created] = await db
    .insert(friendship)
    .values({ ...pair(userId, target.id), requestedBy: userId, status: "pending" })
    .onConflictDoNothing()
    .returning();
  if (created) return { result: "sent", person: target };

  if (await acceptRequest(db, userId, target.id)) return { result: "accepted", person: target };
  return { result: "already", person: target };
}

/** Accepts a request this person sent you. You can't accept your own. */
export async function acceptRequest(db: Db, userId: string, fromId: string): Promise<boolean> {
  const accepted = await db
    .update(friendship)
    .set({ status: "accepted" })
    .where(
      and(isPair(userId, fromId), eq(friendship.requestedBy, fromId), eq(friendship.status, "pending")),
    )
    .returning();
  return accepted.length > 0;
}

/** Declines a request, cancels one you sent, or ends a friendship. */
export async function removeFriend(db: Db, userId: string, otherId: string): Promise<void> {
  await db.delete(friendship).where(isPair(userId, otherId));
}

/** Sharing an invite link is consent, so opening one makes you friends right away. */
export async function acceptInvite(db: Db, userId: string, code: string): Promise<Person | null> {
  const inviter = await findByInvite(db, code);
  if (!inviter || inviter.id === userId) return null;
  await db
    .insert(friendship)
    .values({ ...pair(userId, inviter.id), requestedBy: inviter.id, status: "accepted" })
    .onConflictDoUpdate({
      target: [friendship.userA, friendship.userB],
      set: { status: "accepted" },
    });
  return inviter;
}
