import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/** Brings the database in DATABASE_URL up to date. Vercel runs this before every build. */
async function main() {
  // Hosts with a connection pooler, such as Neon, give a direct address for migrations.
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL first. The README explains how.");
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
    console.log("Database is up to date.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  // Database errors arrive wrapped, with the useful part inside.
  const reason = error instanceof Error && error.cause ? error.cause : error;
  console.error("Couldn't update the database:", reason);
  process.exit(1);
});
