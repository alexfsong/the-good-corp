import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { username } from "better-auth/plugins/username";
import { APP_NAME } from "./brand";
import { getDb, type Db } from "./db";
import * as schema from "./db/schema";
import { ensurePlayer } from "./players";
import { USERNAME_MAX, USERNAME_MIN } from "./usernames";

const DAY = 60 * 60 * 24;

export type Auth = ReturnType<typeof createAuth>;
let instance: Promise<Auth> | undefined;

export function getAuth(): Promise<Auth> {
  instance ??= getDb()
    .then(createAuth)
    .catch((error) => {
      instance = undefined;
      throw error;
    });
  return instance;
}

export function createAuth(db: Db) {
  const production = process.env.NODE_ENV === "production";
  return betterAuth({
    appName: APP_NAME,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    // In production the library refuses to start without BETTER_AUTH_SECRET.
    secret:
      process.env.BETTER_AUTH_SECRET ??
      (production ? undefined : "only-for-development-on-your-own-machine"),
    baseURL: { allowedHosts: allowedHosts() },
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    session: {
      expiresIn: 30 * DAY,
      updateAge: DAY,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    // Serverless instances don't share memory, so attempts are counted in the database.
    rateLimit: { enabled: production, storage: "database" },
    plugins: [username({ minUsernameLength: USERNAME_MIN, maxUsernameLength: USERNAME_MAX })],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const { username, displayUsername } = user as typeof user & Record<string, unknown>;
            if (!username) throw new APIError("BAD_REQUEST", { message: "Pick a username" });
            // What friends see has to be the unique name, so nobody can pass as someone else.
            if (String(displayUsername).toLowerCase() !== String(username).toLowerCase()) {
              throw new APIError("BAD_REQUEST", { message: "Pick one username" });
            }
          },
          after: async (user) => {
            await ensurePlayer(db, user.id);
          },
        },
      },
    },
    // The app has no way to rename an account, so the library's shouldn't be open either.
    disabledPaths: ["/update-user"],
    // The library turns this check off under a test runner. Keep it on so tests match production.
    advanced: { disableOriginCheck: false },
    telemetry: { enabled: false },
  });
}

/** Sign-in only works on addresses listed here, which blocks forged Host headers. */
function allowedHosts(): string[] {
  const { env } = process;
  const hosts = [
    env.BETTER_AUTH_URL,
    // Vercel fills these in.
    env.VERCEL_PROJECT_PRODUCTION_URL,
    env.VERCEL_BRANCH_URL,
    env.VERCEL_URL,
  ].filter((host): host is string => Boolean(host));
  if (env.NODE_ENV !== "production") {
    // This computer, plus home network addresses for trying the app on a phone.
    hosts.push("localhost:*", "127.0.0.1:*", "192.168.*:*", "10.*:*");
  }
  return hosts;
}
