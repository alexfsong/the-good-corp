import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./index";
import * as schema from "./schema";

/** Postgres running inside this process, for development and tests. No path means in memory. */
export async function openLocalDb(path?: string): Promise<Db> {
  if (path) mkdirSync(dirname(path), { recursive: true });
  const db = drizzle(new PGlite(path), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db;
}
