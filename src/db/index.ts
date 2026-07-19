import path from "node:path";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Database driver — dual mode.
 *
 *  • DATABASE_URL set  → connects to a real PostgreSQL server (production /
 *                        docker-compose / Neon / RDS / etc.)
 *  • DATABASE_URL unset → zero-config embedded PostgreSQL via PGlite, with
 *                        migrations applied automatically and (in dev) the
 *                        demo dataset seeded. Perfect for `npm i && npm run dev`.
 *
 * All application code imports `db` and never cares which driver is active.
 */

export type Schema = typeof schema;
type DrizzleDb = NodePgDatabase<Schema>;

export type DbDriver = "pg" | "pglite";

interface DbRuntime {
  db: DrizzleDb;
  driver: DbDriver;
  dataDir?: string;
  booted: boolean;
  bootErr?: unknown;
}

type GlobalWithDb = typeof globalThis & {
  __skiptraceDbRuntime?: DbRuntime;
  __skiptraceDbBoot?: Promise<DbRuntime>;
};

const g = globalThis as GlobalWithDb;

const autoMigrate = process.env.AUTO_MIGRATE !== "false";
// AUTO_SEED: explicit "true"/"false" wins; otherwise enabled outside production.
const autoSeed =
  process.env.AUTO_SEED != null
    ? process.env.AUTO_SEED === "true"
    : process.env.NODE_ENV !== "production";

async function boot(): Promise<DbRuntime> {
  if (g.__skiptraceDbRuntime?.booted) return g.__skiptraceDbRuntime;

  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: Number(process.env.DB_POOL_SIZE ?? 10),
      ssl:
        process.env.DATABASE_SSL === "true"
          ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" }
          : undefined,
    });
    const db = drizzlePg(pool, { schema }) as DrizzleDb;
    const runtime: DbRuntime = { db, driver: "pg", booted: true };
    g.__skiptraceDbRuntime = runtime;
    return runtime;
  }

  // ── Embedded PGlite (zero-config development) ────────────────────────────
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");

  const dataDir =
    process.env.PGLITE_DATA_DIR ?? path.join(process.cwd(), ".pglite");
  const client = await PGlite.create(dataDir);
  const db = drizzlePglite(client, { schema }) as unknown as DrizzleDb;

  const runtime: DbRuntime = { db, driver: "pglite", dataDir, booted: false };

  if (autoMigrate) {
    await migrate(db as never, {
      migrationsFolder: path.join(process.cwd(), "drizzle"),
    });
  }

  runtime.booted = true;
  g.__skiptraceDbRuntime = runtime;

  if (autoSeed) {
    const { sql } = await import("drizzle-orm");
    const result = await db.execute(sql`select count(*)::int as n from bank_clients`);
    const rows = (result as unknown as { rows: Array<{ n: number }> }).rows ?? [];
    if (Number(rows[0]?.n ?? 0) === 0) {
      console.log("🌱 Embedded database is empty — seeding demo dataset…");
      const { seed } = await import("./seed");
      await seed();
      console.log("🌱 Seed complete.");
    }
  }

  return runtime;
}

// Kick off the boot immediately (deduped across hot reloads / route bundles).
g.__skiptraceDbBoot = g.__skiptraceDbBoot ?? boot().catch((err) => {
  const fallback: DbRuntime = {
    db: undefined as unknown as DrizzleDb,
    driver: process.env.DATABASE_URL ? "pg" : "pglite",
    booted: false,
    bootErr: err,
  };
  g.__skiptraceDbRuntime = fallback;
  console.error("❌ Database boot failed:", err);
  throw err;
});

/**
 * Awaited by API routes / server components before touching the database, so
 * the (possibly async) PGlite boot + migrations + seeding always completes
 * before the first query.
 */
export async function dbReady(): Promise<DbRuntime> {
  await g.__skiptraceDbBoot;
  const runtime = g.__skiptraceDbRuntime;
  if (!runtime?.booted) {
    throw runtime?.bootErr ?? new Error("Database failed to initialise");
  }
  return runtime;
}

function liveDb(): DrizzleDb {
  const runtime = g.__skiptraceDbRuntime;
  if (!runtime?.booted) {
    throw runtime?.bootErr ?? new Error("Database not initialised yet — await dbReady() first");
  }
  return runtime.db;
}

/**
 * Lazily-bound database handle. Every method call defers to the live runtime,
 * which is guaranteed to exist by the time app code runs (server entry points
 * call `await dbReady()` first — see src/lib/api.ts `withApi`).
 */
export const db = new Proxy({} as DrizzleDb, {
  get(_target, prop) {
    const real = liveDb() as unknown as Record<PropertyKey, unknown>;
    const value = real[prop];
    if (typeof value === "function") {
      return (value as (...args: unknown[]) => unknown).bind(real);
    }
    return value;
  },
});

export function dbDriver(): DbDriver {
  return g.__skiptraceDbRuntime?.driver ?? (process.env.DATABASE_URL ? "pg" : "pglite");
}

export function dbDataDir(): string | undefined {
  return g.__skiptraceDbRuntime?.dataDir;
}
