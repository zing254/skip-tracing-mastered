# SkipTrace Pro

**FCRA-compliant skip tracing & deep-profile platform for bank debt-collection operations.**

SkipTrace Pro locates debtors and assembles a complete, audited profile: scored contact data (addresses / phones / emails), relatives & associates, compliance events (bankruptcy, deceased, attorney-rep, DNC), and a deep enrichment layer — property records, liens & judgments, employment verification, and utility connects — with a fully immutable FCRA audit trail.

![stack](https://img.shields.io/badge/stack-Next.js%2016%20·%20React%2019%20·%20Drizzle%20·%20PostgreSQL-3b82f6)

---

## ✨ Feature map

| Area | Capabilities |
|---|---|
| **Trace engine** | 10-source waterfall: 6 locate vendors (USPS NCOA, LexisNexis Accurint, TransUnion TLOxp, Experian, Tracers, Searchbug) + 4 enrichment sources (county assessor, state courts, utility verification, employment verification). Early-stop consensus, cross-source verification, per-step latency + confidence, persisted provider audit detail. |
| **Deep profile** | Property (parcel, deed, assessed value, occupancy), liens & judgments (type, court, case #, amount, status), employment (employer, industry, position, income band), utility connects (electric/gas/water/cable, active status). |
| **Compliance** | Hard-block on bankruptcy/deceased/attorney (current trace **and** pre-existing active flags), resolve/reactivate workflow (RBAC: compliance officers), TCPA-mobile & DNC flags on every phone, permissible-purpose certification before every trace. |
| **Batch** | Real CSV upload (drag & drop, 2 MB / 1000-row caps, flexible headers), account matching (account # → name+SSN4 fallback), background processing, per-record outcomes, live progress, results CSV export. |
| **Security** | scrypt password hashing, signed httpOnly session cookies (HMAC), session revocation, RBAC (trace/batch/compliance permissions), rate-limited login + trace endpoints, security headers, middleware route guard. |
| **Exports** | Case file JSON, contacts CSV, account queue CSV, batch results CSV, print-optimized case report (`/accounts/[id]/report`). |
| **Observability** | `/api/health` (driver, provider mode, counts), request IDs on every API response, audit log with agent/source/date filters. |

## 🚀 Quick start (zero config)

Requires **Node 20+**.

```bash
npm install
npm run dev        # → http://localhost:3000
```

That's it. Without a `DATABASE_URL`, the app boots an **embedded PostgreSQL** (PGlite, data in `./.pglite`), applies migrations, and seeds a realistic demo dataset automatically.

**Sign in** (seeded users, one shared demo password `P@ssw0rd123`):

| Email | Role | Permissions |
|---|---|---|
| `jdavis@skiptrace.com` | System Admin | everything |
| `mtorres@skiptrace.com` | Skip Trace Agent | trace + notes |
| `rkim@skiptrace.com` | Senior Analyst | trace + batch |
| `mjohnson@skiptrace.com` | Batch Manager | batch |
| `lnguyen@skiptrace.com` | Compliance Officer | flag resolution |

Try it: open **Case Queue → first account → “Full Trace”**. The waterfall runs locate vendors, then a deep enrichment pass, and the **Profile & Assets** tab fills with property / liens / employment / utilities.

## 🗄️ Database modes

| Mode | When | Setup |
|---|---|---|
| Embedded PGlite | `DATABASE_URL` unset (default dev) | Automatic — migrations + seed on first boot |
| Real PostgreSQL | `DATABASE_URL=postgresql://…` | `npm run db:migrate && npm run db:seed` |

```bash
npm run db:generate   # diff SQL migrations from schema changes
npm run db:migrate    # apply migrations (pg or embedded)
npm run db:seed       # seed demo data (idempotent)
npm run db:reset      # wipe + reseed
npm run db:studio     # Drizzle Studio browser UI
```

## 🐳 Docker / docker-compose

```bash
# All-in-one (embedded DB inside the container):
docker build -t skiptrace-pro .
docker run -p 3000:3000 -e AUTO_SEED=true skiptrace-pro

# Full stack (Postgres 17 + migrations + app):
docker compose up --build
```

## 🔌 Live provider integrations

Default `PROVIDER_MODE=sandbox` runs **deterministic simulated vendors** — the whole pipeline works end-to-end with zero keys, no real personal data, and reproducible results (same person → same simulated world).

For real-data operation, set `PROVIDER_MODE=live` and configure vendor keys:

```env
PROVIDER_MODE=live
SEARCHBUG_API_KEY=…            # Searchbug REST (fully mapped)
SEARCHBUG_BASE_URL=https://data.searchbug.com
LEXISNEXIS_API_KEY=…           # bureau-style person-search (generic mapping)
LEXISNEXIS_BASE_URL=…
TRANSUNION_TLO_API_KEY=…
TRANSUNION_TLO_BASE_URL=…
# …plus USPS_NCOA / EXPERIAN / TRACERS / MICROBILT / TWN
```

The live layer (`src/lib/tracing/live.ts`) provides per-vendor request builders, response normalisation into every profile facet, per-call timeouts, retries with backoff, structured error capture (vendor failures degrade to waterfall notes, never crash), and FCRA permissible-purpose reason codes. Unconfigured vendors simply fall back to sandbox.

> Real vendors sell API access under DPPA/FCRA permissible-purpose agreements — obtain a contract with the vendor before enabling live mode.

## 🧪 Quality gates

```bash
npm run check     # typecheck + eslint + 31 unit tests
npm run build     # production build
npm run start     # serve production build (auto-migrates embedded db)
npm run smoke     # 19 end-to-end assertions against a RUNNING server
```

CI: copy `docs/ci-workflow.example.yml` into `.github/workflows/` — it runs lint/typecheck/tests/build, boots the production server on the embedded DB, and executes the smoke suite.

## 🏗️ Architecture

```
src/
├── app/
│   ├── login/                    # session login page
│   ├── (app)/                    # authenticated shell + sidebar
│   │   ├── page.tsx              # Dashboard (KPI, flags, agents)
│   │   ├── accounts/             # Case queue + account detail
│   │   ├── batch/                # CSV upload, live progress, drill-down
│   │   ├── compliance/           # flags + resolve workflow
│   │   ├── audit/ · analytics/   # FCRA trail · KPI reporting
│   ├── (print)/accounts/[id]/report/   # print-optimized case file
│   └── api/                      # REST (zod-validated, RBAC-guarded)
├── db/                           # schema v2 (19 tables) · dual driver · migrations · seed
├── lib/
│   ├── auth.ts · crypto.ts      # scrypt · sessions · HMAC cookies · RBAC
│   ├── api.ts · rate-limit.ts   # route wrapper · request guard
│   ├── csv.ts · format.ts       # RFC-4180 CSV · phone/PII utils
│   └── tracing/                 # THE ENGINE
│       ├── waterfall.ts         # 2-phase orchestration + persistence
│       ├── providers.ts         # 10 adapters · deterministic sandbox world
│       ├── live.ts              # real vendor HTTP layer + mappers
│       ├── scoring.ts           # consensus + confidence math (pure)
│       └── identities.ts        # synthetic identity resource data
└── middleware.ts                # auth gate for pages + APIs
```

**Data flow of one trace:** identity anchors → locate waterfall (early-stop at consensus ≥ 0.85) → enrichment pass (all deep facets) → dedupe/upsert contacts, properties, liens, employs, utilities → compliance screen (hard-block) → result + per-step provider queries + immutable FCRA audit rows → account status / next-retrace scheduling.

## 📚 Key API surface

| Endpoint | Notes |
|---|---|
| `POST /api/accounts/:id/trace` | Full 2-phase trace → score, steps, deep facets |
| `GET /api/accounts/:id/export?format=json\|csv` | Case file export |
| `GET /accounts/:id/report` | Print/PDF case report |
| `POST /api/batch` | multipart CSV upload → background processing |
| `GET /api/export/batch/:id` | Batch results CSV |
| `PATCH /api/compliance/:id` | Resolve/reactivate flags (RBAC) |
| `GET /api/export/accounts` | Case queue CSV export |
| `GET /api/settings/providers` | Vendor config / mode status |
| `GET /api/health` | Liveness + driver + counts |

## 🔐 Production checklist

- [ ] Set strong `SESSION_SECRET` (`openssl rand -base64 48`)
- [ ] Provide managed `DATABASE_URL` (+ `DATABASE_SSL=true` where needed)
- [ ] Change seeded passwords (`SEED_PASSWORD` at seed time, or insert users)
- [ ] Put the app behind TLS (secure cookies are enabled automatically in production)
- [ ] Review `AUTH_ALLOWLIST` for an additional account gate
- [ ] Configure vendor keys only under signed DPPA/FCRA agreements

## ⚖️ Compliance notes

This tool processes consumer data under **FCRA §604(a)(3)(A)** (collection of debt). Every search requires permissible-purpose certification and is immutably logged (who / what / when / result). TCPA flags mark mobile numbers; DNC flags mark registry hits; bankruptcy/deceased/attorney-rep matches hard-block collection flows. Sandbox mode uses **100% fictional data** (555-01XX numbers, generated addresses) — no real consumer data exists in the demo dataset.

## License

Apache-2.0 — see [LICENSE](LICENSE). The original roadmap snapshot is preserved in `skip-tracing-tool-roadmap.zip`.
