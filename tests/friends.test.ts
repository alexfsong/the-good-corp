import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import {
  acceptInvite,
  acceptRequest,
  areFriends,
  getFriendStatus,
  listFriends,
  listRequests,
  removeFriend,
  requestFriend,
} from "@/lib/friends";
import { addPlayer, testDb } from "./helpers";

let db: Db;
beforeEach(async () => {
  db = await testDb();
  for (const id of ["Alex", "Sam", "Zoe"]) await addPlayer(db, id);
});
const names = (people: { username: string }[]) => people.map((p) => p.username);

describe("friends", () => {
  it("needs the other person to accept a request", async () => {
    expect((await requestFriend(db, "Alex", "@SAM ")).result).toBe("sent");
    expect(await areFriends(db, "Alex", "Sam")).toBe(false);
    expect(names((await listRequests(db, "Sam")).received)).toEqual(["Alex"]);
    expect(names((await listRequests(db, "Alex")).sent)).toEqual(["Sam"]);
    expect(await getFriendStatus(db, "Alex", "Sam")).toBe("sent");
    expect(await getFriendStatus(db, "Sam", "Alex")).toBe("received");
    expect(await getFriendStatus(db, "Sam", "Zoe")).toBe("none");

    expect(await acceptRequest(db, "Alex", "Sam")).toBe(false);
    expect(await acceptRequest(db, "Zoe", "Alex")).toBe(false);
    expect(await acceptRequest(db, "Sam", "Alex")).toBe(true);
    expect(await areFriends(db, "Sam", "Alex")).toBe(true);
    expect(names(await listFriends(db, "Alex"))).toEqual(["Sam"]);
    expect(names(await listFriends(db, "Zoe"))).toEqual([]);
  });

  it("treats asking someone who already asked you as a yes", async () => {
    await requestFriend(db, "Zoe", "alex");
    expect((await requestFriend(db, "Alex", "zoe")).result).toBe("accepted");
    expect(await areFriends(db, "Alex", "Zoe")).toBe(true);
  });

  it("handles unknown names, yourself and repeats", async () => {
    expect((await requestFriend(db, "Alex", "nobody")).result).toBe("not_found");
    expect((await requestFriend(db, "Alex", "alex")).result).toBe("self");
    await requestFriend(db, "Alex", "sam");
    expect((await requestFriend(db, "Alex", "sam")).result).toBe("already");
    expect(await areFriends(db, "Alex", "Sam")).toBe(false);
  });

  it("makes friends instantly from an invite link, even over a pending request", async () => {
    await requestFriend(db, "Alex", "sam");
    expect((await acceptInvite(db, "Alex", "invite-Sam"))?.username).toBe("Sam");
    expect(await areFriends(db, "Alex", "Sam")).toBe(true);
    expect(await acceptInvite(db, "Alex", "invite-Alex")).toBeNull();
    expect(await acceptInvite(db, "Alex", "wrong")).toBeNull();
  });

  it("lets either side end it", async () => {
    await acceptInvite(db, "Alex", "invite-Sam");
    await removeFriend(db, "Sam", "Alex");
    expect(await listFriends(db, "Alex")).toEqual([]);
  });
});
