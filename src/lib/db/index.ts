import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Next reloads modules in development. Keeping the connection here stops each reload opening another. */
const globals = globalThis as unknown as { goodCorpDb?: Promise<Db> };

/**
 * Uses Postgres when DATABASE_URL is set. Without it, development runs on a
 * database stored in .data, so the app starts with no setup.
 */
export function getDb(): Promise<Db> {
  globals.goodCorpDb ??= connect().catch((error) => {
    globals.goodCorpDb = undefined;
    throw error;
  });
  return globals.goodCorpDb;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const [{ drizzle }, { Pool }] = await Promise.all([
      import("drizzle-orm/node-postgres"),
      import("pg"),
    ]);
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
    // Without a listener, a dropped idle connection would crash the process.
    pool.on("error", (error) => console.error("Database connection lost:", error.message));
    return drizzle(pool, { schema });
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set. See the README for setup.");
  }
  const { openLocalDb } = await import("./local");
  return openLocalDb(".data/db");
}
