import { withApi } from "@/lib/api";
import { db, dbDriver } from "@/db";
import { sql } from "drizzle-orm";
import { getProvidersConfig } from "@/lib/tracing/providers";

export const dynamic = "force-dynamic";

/** Public liveness/readiness probe (no auth) with driver + provider mode info. */
export const GET = withApi(async () => {
  const [{ one }] = await db.execute(sql`select 1 as one`).then(
    (r) => (r as unknown as { rows: Array<{ one: number }> }).rows,
    () => [{ one: 0 }]
  );

  const counts = await db
    .execute(
      sql`select
        (select count(*)::int from accounts) as accounts,
        (select count(*)::int from debtors) as debtors,
        (select count(*)::int from batch_jobs) as batches,
        (select count(*)::int from search_audit_log) as audits`
    )
    .then((r) => (r as unknown as { rows: Array<Record<string, number>> }).rows[0])
    .catch(() => null);

  return Response.json({
    ok: one === 1,
    driver: dbDriver(),
    provider: getProvidersConfig().mode,
    counts,
    time: new Date().toISOString(),
  });
});
