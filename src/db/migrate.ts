/**
 * Migration runner (CLI):  npm run db:migrate
 *
 * Applies SQL migrations from ./drizzle to whichever database is configured:
 *   • DATABASE_URL set   → real PostgreSQL (uses drizzle-orm/node-postgres migrator)
 *   • DATABASE_URL unset → embedded PGlite dev database
 */
import path from "node:path";
import "dotenv/config";

async function main() {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl) {
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: databaseUrl });
    const db = drizzle(pool);
    console.log(`▶ Applying migrations from ${migrationsFolder} to ${databaseUrl}`);
    await migrate(db, { migrationsFolder });
    await pool.end();
    console.log("✅ Migrations applied");
    return;
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dataDir = process.env.PGLITE_DATA_DIR ?? path.join(process.cwd(), ".pglite");
  const client = await PGlite.create(dataDir);
  const db = drizzle(client);
  console.log(`▶ Applying migrations from ${migrationsFolder} to embedded db at ${dataDir}`);
  await migrate(db, { migrationsFolder });
  await client.close();
  console.log("✅ Migrations applied");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
