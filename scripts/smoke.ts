/**
 * End-to-end smoke test — 19 assertions against a RUNNING instance:
 *
 *   npm run smoke                      → http://localhost:3000
 *   BASE_URL=http://host:port npm run smoke
 *
 * Exercises: health, auth, dashboard, accounts, a real waterfall trace,
 * batch CSV upload → processing, compliance, audit log, and CSV exports.
 */
import "dotenv/config";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const EMAIL = process.env.SMOKE_EMAIL ?? "jdavis@skiptrace.com";
const PASSWORD = process.env.SMOKE_PASSWORD ?? "P@ssw0rd123";

let cookie = "";
let failures = 0;

type Json = Record<string, any>;

async function req(
  path: string,
  init?: RequestInit
): Promise<{ status: number; json: Json; text: string }> {
  const res = await reqRaw(path, init);
  const text = await res.text();
  let json: Json = {};
  try {
    json = JSON.parse(text);
  } catch {
    /* csv etc. */
  }
  return { status: res.status, json, text };
}

async function reqRaw(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData)
        ? { "content-type": "application/json" }
        : {}),
      cookie,
      ...(init?.headers ?? {}),
    },
    redirect: "manual",
  });
  if (res.headers.get("set-cookie")) {
    cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  }
  return res;
}

function check(name: string, ok: boolean, detail = "") {
  const mark = ok ? "✅" : "❌";
  console.log(`${mark} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

async function main() {
  console.log(`🔥 Smoke testing ${BASE}\n`);

  // 1. Health
  const health = await req("/api/health");
  check("GET /api/health", health.status === 200 && health.json?.ok === true,
    `driver=${health.json?.driver} provider=${health.json?.provider}`);

  // 2. Unauthenticated API is rejected
  const unauth = await req("/api/accounts");
  check("unauthenticated request → 401", unauth.status === 401);

  // 3. Login
  const login = await req("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  check("POST /api/auth/login (admin)", login.status === 200, login.status !== 200 ? JSON.stringify(login.json) : "");

  // 4. Me
  const me = await req("/api/auth/me");
  check("GET /api/auth/me", me.status === 200 && Boolean(me.json?.user?.role));

  // 5. Dashboard
  const dash = await req("/api/dashboard");
  check(
    "GET /api/dashboard",
    dash.status === 200 && typeof dash.json?.summary?.total === "number",
    `total=${dash.json?.summary?.total} locateRate=${dash.json?.summary?.locateRate}%`
  );

  // 6. Accounts list
  const accts = await req("/api/accounts?limit=5&status=all");
  const accountId = accts.json?.accounts?.[0]?.id;
  check("GET /api/accounts", accts.status === 200 && Boolean(accountId),
    `rows=${accts.json?.accounts?.length ?? 0} of ${accts.json?.total ?? "?"}`);

  // 7. Account detail
  if (accountId) {
    const detail = await req(`/api/accounts/${accountId}`);
    check("GET /api/accounts/:id", detail.status === 200 && Boolean(detail.json?.account));

    // 8. Run a real waterfall trace (locate + enrichment phases)
    const trace = await req(`/api/accounts/${accountId}/trace`, {
      method: "POST",
      body: JSON.stringify({ traceType: "waterfall" }),
    });
    check(
      "POST /api/accounts/:id/trace (full waterfall)",
      trace.status === 200 && typeof trace.json?.finalScore === "number",
      `status=${trace.json?.resultStatus} score=${trace.json?.finalScore} sources=${trace.json?.sourcesQueried?.length}`
    );
    check(
      "trace ends with enrichment pass (≥6 vendor steps)",
      (trace.json?.waterfallResults?.length ?? 0) >= 6,
      `steps=${trace.json?.waterfallResults?.length}`
    );
    check(
      "deep-profile facets collected",
      typeof trace.json?.profileFacets?.properties === "number",
      `props=${trace.json?.profileFacets?.properties} liens=${trace.json?.profileFacets?.liens} jobs=${trace.json?.profileFacets?.employments} utils=${trace.json?.profileFacets?.utilities}`
    );

    // 8b. Case-file JSON export
    const caseRes = await reqRaw(`/api/accounts/${accountId}/export?format=json`);
    check("GET /api/accounts/:id/export (case JSON)", caseRes.status === 200);
  }

  // 9. Batch CSV upload end-to-end (waits for background processing)
  const csv = [
    "full_name,ssn_last4,dob,account_number,last_known_address",
    "John Smith,4521,1978-03-12,FNB-4490,123 Oak St Dallas TX 75201",
    "Mary Jones,8834,1985-07-22,FNB-4491,2201 Riverside Dr Chicago IL 60601",
    "Zoey Nonmatch,0001,1990-01-01,,Unknown Avenue 1",
  ].join("\n");
  const form = new FormData();
  form.append("file", new Blob([csv], { type: "text/csv" }), "smoke_batch.csv");
  const batchRes = await req("/api/batch", { method: "POST", body: form });
  const jobId = batchRes.json?.job?.id;
  check("POST /api/batch (CSV upload)", batchRes.status === 201 && Boolean(jobId));

  if (jobId) {
    let jobStatus = "";
    for (let i = 0; i < 30; i++) {
      const j = await req(`/api/batch/${jobId}`);
      jobStatus = j.json?.job?.status ?? "";
      if (jobStatus === "complete" || jobStatus === "failed") break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const detail = await req(`/api/batch/${jobId}`);
    check(
      "batch processes to completion",
      jobStatus === "complete" && (detail.json?.total ?? 0) === 3,
      `status=${jobStatus} records=${detail.json?.total}`
    );
    const matched = detail.json?.records?.filter((r: { accountId?: string | null }) => r.accountId);
    check("batch matched seeded accounts", (matched?.length ?? 0) >= 2, `matched=${matched?.length ?? 0}/3`);

    const exportRes = await reqRaw(`/api/export/batch/${jobId}`);
    check("GET /api/export/batch/:id (CSV)", exportRes.status === 200,
      `bytes=${(await exportRes.text()).length}`);
  }

  // 10. Compliance + audit
  const compliance = await req("/api/compliance");
  check("GET /api/compliance", compliance.status === 200 && Array.isArray(compliance.json?.flags));
  const audit = await req("/api/audit-log?limit=5");
  check("GET /api/audit-log", audit.status === 200 && (audit.json?.total ?? 0) > 0,
    `entries=${audit.json?.total}`);

  // 11. Accounts CSV export
  const exportAccts = await reqRaw("/api/export/accounts?status=all");
  check("GET /api/export/accounts (CSV)", exportAccts.status === 200);

  // 12. Logout + subsequent rejection
  const logout = await req("/api/auth/logout", { method: "POST" });
  check("POST /api/auth/logout", logout.status === 200);

  console.log("");
  if (failures > 0) {
    console.error(`❌ ${failures} smoke check(s) failed`);
    process.exit(1);
  }
  console.log("🎉 All smoke checks passed");
}

main().catch((err) => {
  console.error("Smoke test crashed:", err);
  process.exit(1);
});
