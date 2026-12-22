import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "@/lib/auth";
import type { Db } from "@/lib/db";
import { account, player, user } from "@/lib/db/schema";
import { testDb } from "./helpers";

let db: Db;
beforeEach(async () => {
  db = await testDb();
});

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return createAuth(db).handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000", ...headers },
      body: JSON.stringify(body),
    }),
  );
}
const riley = { email: "riley@example.com", password: "correct horse", name: "Riley", username: "Riley" };

describe("accounts", () => {
  it("signs up with $1,000 of paper money and an invite link", async () => {
    const response = await post("/sign-up/email", riley);
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    const [row] = await db.select().from(user).innerJoin(player, eq(player.userId, user.id));
    expect(row.user).toMatchObject({ username: "riley", displayUsername: "Riley" });
    expect(row.player.bankrollCents).toBe(100_000);
    expect(row.player.inviteCode).toHaveLength(12);
    const [stored] = await db.select().from(account);
    expect(stored.password).not.toContain("correct horse");
  });

  it("requires a free, valid username", async () => {
    expect((await post("/sign-up/email", { ...riley, username: undefined })).status).toBe(400);
    expect((await post("/sign-up/email", { ...riley, username: "a b" })).status).toBeGreaterThanOrEqual(400);
    await post("/sign-up/email", riley);
    const taken = await post("/sign-up/email", { ...riley, email: "other@example.com", username: "RILEY" });
    expect(taken.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(user)).toHaveLength(1);
  });

  it("logs in by username or email, and rejects a wrong password", async () => {
    await post("/sign-up/email", riley);
    expect((await post("/sign-in/username", { username: "riley", password: riley.password })).status).toBe(200);
    expect((await post("/sign-in/email", { email: riley.email, password: riley.password })).status).toBe(200);
    expect((await post("/sign-in/username", { username: "riley", password: "wrong password" })).status).toBe(401);
  });

  it("refuses requests from other sites", async () => {
    await post("/sign-up/email", riley);
    const response = await post(
      "/sign-in/email",
      { email: riley.email, password: riley.password },
      { origin: "https://evil.example", cookie: "x=1" },
    );
    expect(response.status).toBe(403);
  });

  it("doesn't let the account API change paper money", async () => {
    const signUp = await post("/sign-up/email", { ...riley, bankrollCents: 99_999_999 });
    const cookie = signUp.headers.get("set-cookie")!.split(/,(?=[^;]+=)/).map((c) => c.split(";")[0]).join("; ");
    await post("/update-user", { bankrollCents: 99_999_999, name: "R" }, { cookie });
    expect((await db.select().from(player))[0].bankrollCents).toBe(100_000);
  });
});
