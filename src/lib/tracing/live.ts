import type {
  DebtorIdentity,
  FoundAddress,
  FoundEmail,
  FoundPhone,
  FoundProperty,
  FoundLien,
  FoundEmployment,
  FoundUtility,
  FoundRelative,
  ComplianceHit,
  ProviderQueryResult,
} from "./types";
import { normalizePhone } from "../format";

/**
 * ─── Live vendor integration layer ─────────────────────────────────────────
 *
 * Activated only when PROVIDER_MODE=live AND the vendor's API key is set.
 * Each vendor contributes:  buildRequest()  +  mapResponse().
 *
 * Resilience built in: per-request timeout, retries with exponential backoff,
 * structured error capture (the waterfall records provider errors instead of
 * crashing), and confidence calibration per vendor hit type.
 */

export interface LiveSpec {
  code: string;
  name: string;
  tier: number;
  sourceTier: ProviderQueryResult["sourceTier"];
  tracePhase: ProviderQueryResult["tracePhase"];
}

const DEFAULT_TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS ?? 12_000);
const MAX_ATTEMPTS = 2; // 1 try + 1 retry

class ProviderHttpError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryable: boolean
  ) {
    super(message);
  }
}

async function fetchWithRetries(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<unknown> {
  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        const retryable = res.status >= 500 || res.status === 429;
        throw new ProviderHttpError(`HTTP ${res.status} from vendor`, res.status, retryable);
      }
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        return text; // some vendors still return XML/CSV — mapped downstream
      }
    } catch (err) {
      clearTimeout(timer);
      lastErr =
        err instanceof ProviderHttpError
          ? err
          : new Error(err instanceof Error ? err.message : "Network error");
      if (err instanceof ProviderHttpError && !err.retryable) break;
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastErr ?? new Error("Vendor request failed");
}

// ─── Response normalisation helpers ─────────────────────────────────────────

type AnyRec = Record<string, unknown>;
const asArr = (v: unknown): AnyRec[] => (Array.isArray(v) ? v : v ? [v as AnyRec] : []);
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;
const num = (v: unknown): number | undefined => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

function joinAddress(parts: Array<unknown>): string | undefined {
  const p = parts.map((x) => str(x)).filter(Boolean);
  return p.length >= 3 ? p.join(", ") : undefined;
}

// ─── Searchbug (real documented REST API shape) ─────────────────────────────
// GET {base}/api/search.aspx?api_code=…&type=person&FNAME=…&LNAME=…&STATE=…
// JSON: { person_report: { phone_numbers:[{phone,phone_type}], emails:[…], addresses:[{addr,city,state,zip,first_seen,last_seen}] } }

function buildSearchbugRequest(
  identity: DebtorIdentity,
  baseUrl: string,
  apiKey: string
): { url: string; init: RequestInit } {
  const params = new URLSearchParams({
    api_code: apiKey,
    type: "person",
    REASON_CODE: "3D", // 3D = collection of a debt (FCRA permissible purpose)
    FNAME: identity.firstName,
    LNAME: identity.lastName,
    ...(identity.dob ? { DOB: identity.dob } : {}),
  });
  const base = baseUrl || "https://data.searchbug.com";
  return {
    url: `${base.replace(/\/$/, "")}/api/search.aspx?${params}`,
    init: { headers: { accept: "application/json" } },
  };
}

function mapSearchbugPayload(payload: unknown): {
  addresses: FoundAddress[];
  phones: FoundPhone[];
  emails: FoundEmail[];
} {
  const report = (payload as AnyRec)?.person_report as AnyRec | undefined;
  const person = Array.isArray(report) ? (report[0] as AnyRec | undefined) : report;
  if (!person) return { addresses: [], phones: [], emails: [] };

  const addresses: FoundAddress[] = asArr(person.addresses)
    .map((a): FoundAddress | null => {
      const full =
        str(a.full_address) ?? joinAddress([a.addr, a.street_line_1, a.city, a.state, a.zip]);
      if (!full) return null;
      return {
        street: str(a.addr) ?? str(a.street_line_1) ?? full,
        city: str(a.city) ?? "",
        state: str(a.state) ?? "",
        zip: str(a.zip) ?? "",
        full,
        firstSeen: str(a.first_seen) ?? "",
        lastSeen: str(a.last_seen) ?? "",
        isCurrent:
          str(a.current)?.toLowerCase() === "y" || str(a.is_current) === "true",
      } satisfies FoundAddress;
    })
    .filter((a): a is FoundAddress => Boolean(a));

  const phones: FoundPhone[] = asArr(person.phone_numbers)
    .map((p): FoundPhone | null => {
      const number = normalizePhone(str(p.phone) ?? str(p.number));
      if (!number) return null;
      const lineType = (str(p.phone_type) ?? str(p.line_type) ?? "").toLowerCase();
      return {
        number,
        phoneType: (lineType.includes("cell") || lineType.includes("mobile")
          ? "mobile"
          : lineType.includes("landline")
            ? "landline"
            : lineType.includes("voip")
              ? "voip"
              : "unknown") as FoundPhone["phoneType"],
        carrier: str(p.carrier),
        isCurrent: str(p.connected)?.toLowerCase() !== "n",
        onDncRegistry: false, // filled in by the DNC scrub step, not the vendor
        tcpaRisk: "low" as const,
      } satisfies FoundPhone;
    })
    .filter((p): p is FoundPhone => Boolean(p));

  const emails: FoundEmail[] = asArr(person.emails)
    .map((e): FoundEmail | null => {
      const address = (str(e.email_address) ?? str(e.email))?.toLowerCase();
      if (!address) return null;
      return {
        address,
        firstSeen: str(e.first_seen) ?? "",
        lastSeen: str(e.last_seen) ?? "",
        isCurrent: true,
      } satisfies FoundEmail;
    })
    .filter((e): e is FoundEmail => Boolean(e));

  return { addresses, phones, emails };
}

// ─── Generic vendor contract (bureau-style person search APIs) ──────────────

function buildBureauRequest(
  identity: DebtorIdentity,
  baseUrl: string,
  apiKey: string
): { url: string; init: RequestInit } {
  return {
    url: `${baseUrl.replace(/\/$/, "")}/v1/person-search`,
    init: {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        firstName: identity.firstName,
        middleName: identity.middleName ?? undefined,
        lastName: identity.lastName,
        ssnLast4: identity.ssnLast4 ?? undefined,
        dateOfBirth: identity.dob ?? undefined,
        lastKnownAddress: identity.lastKnownAddress ?? undefined,
        permissiblePurpose: "collection-of-debt",
      }),
    },
  };
}

function mapBureauPayload(payload: unknown): {
  addresses: FoundAddress[];
  phones: FoundPhone[];
  emails: FoundEmail[];
  relatives: FoundRelative[];
  properties: FoundProperty[];
  liens: FoundLien[];
  employments: FoundEmployment[];
  utilities: FoundUtility[];
  complianceHits: ComplianceHit[];
} {
  const root = (payload as AnyRec)?.result as AnyRec | undefined ?? (payload as AnyRec);

  const addresses: FoundAddress[] = asArr(root.addresses)
    .map((a): FoundAddress | null => {
      const full =
        str(a.full) ?? joinAddress([a.street, a.address1, a.city, a.state, a.zip]);
      if (!full) return null;
      return {
        street: str(a.street) ?? str(a.address1) ?? full,
        city: str(a.city) ?? "",
        state: str(a.state) ?? "",
        zip: str(a.zip) ?? "",
        full,
        firstSeen: str(a.firstSeen) ?? "",
        lastSeen: str(a.lastSeen) ?? "",
        isCurrent: str(a.type)?.toLowerCase() === "current" || Boolean(a.isCurrent),
      } satisfies FoundAddress;
    })
    .filter((a): a is FoundAddress => Boolean(a));

  const phones: FoundPhone[] = asArr(root.phones)
    .map((p): FoundPhone | null => {
      const number = normalizePhone(str(p.number) ?? str(p.phone));
      if (!number) return null;
      const t = (str(p.type) ?? "").toLowerCase();
      return {
        number,
        phoneType: (t.includes("mobile") || t.includes("cell")
          ? "mobile"
          : t.includes("voip")
            ? "voip"
            : t.includes("land")
              ? "landline"
              : "unknown") as FoundPhone["phoneType"],
        carrier: str(p.carrier),
        isCurrent: true,
        onDncRegistry: Boolean(p.doNotCall),
        tcpaRisk: t.includes("mobile") ? ("medium" as const) : ("low" as const),
      } satisfies FoundPhone;
    })
    .filter((p): p is FoundPhone => Boolean(p));

  const emails: FoundEmail[] = asArr(root.emails)
    .map((e): FoundEmail | null => {
      const address = (str(e.address) ?? str(e.email))?.toLowerCase();
      if (!address) return null;
      return {
        address,
        firstSeen: str(e.firstSeen) ?? "",
        lastSeen: str(e.lastSeen) ?? "",
        isCurrent: true,
      } satisfies FoundEmail;
    })
    .filter((e): e is FoundEmail => Boolean(e));

  const relatives: FoundRelative[] = asArr(root.relatives)
    .map((r) => ({
      name: str(r.name) ?? joinAddress([r.firstName, r.lastName]) ?? "Unknown",
      relationshipType: (str(r.relationship) ?? "relative") as string,
      phone: normalizePhone(str(r.phone)) ?? undefined,
      address: str(r.address),
    }))
    .filter((r) => r.name !== "Unknown");

  const properties: FoundProperty[] = asArr(root.properties)
    .map((p): FoundProperty | null => {
      const address = str(p.address) ?? joinAddress([p.street, p.city, p.state, p.zip]);
      if (!address) return null;
      return {
        assetType: "real_property" as const,
        address,
        parcelId: str(p.parcelId) ?? str(p.apn),
        ownershipType: str(p.ownership),
        assessedValue: num(p.assessedValue),
        purchaseDate: str(p.purchaseDate),
        deedType: str(p.deedType),
        occupancyStatus: str(p.occupancy),
        isCurrent: true,
      } satisfies FoundProperty;
    })
    .filter((p): p is FoundProperty => Boolean(p));

  const liens: FoundLien[] = asArr(root.liens)
    .map((l) => ({
      lienType: (str(l.type) === "civil_judgment"
        ? "civil_judgment"
        : str(l.type) === "mechanic_lien"
          ? "mechanic_lien"
          : str(l.type) === "child_support"
            ? "child_support"
            : "tax_lien") as FoundLien["lienType"],
      filingDate: str(l.filingDate) ?? str(l.date) ?? "",
      amount: num(l.amount),
      court: str(l.court),
      caseNumber: str(l.caseNumber),
      status: (str(l.status) === "satisfied" || str(l.status) === "released"
        ? str(l.status)
        : "open") as FoundLien["status"],
    }))
    .filter((l) => l.filingDate);

  const employments: FoundEmployment[] = asArr(root.employments)
    .map((e) => ({
      employerName: str(e.employer) ?? str(e.name) ?? "",
      industry: str(e.industry),
      position: str(e.position) ?? str(e.title),
      startDate: str(e.startDate),
      endDate: str(e.endDate),
      status: (e.endDate || str(e.status) === "former" ? "former" : "active") as FoundEmployment["status"],
      incomeBand: str(e.incomeBand),
    }))
    .filter((e) => e.employerName);

  const utilities: FoundUtility[] = asArr(root.utilities)
    .map((u): FoundUtility | null => {
      const addr = str(u.address);
      if (!addr) return null;
      const t = (str(u.type) ?? "electric").toLowerCase();
      return {
        utilityType: (t.includes("gas")
          ? "gas"
          : t.includes("water")
            ? "water"
            : t.includes("cable") || t.includes("internet")
              ? "cable"
              : "electric") as FoundUtility["utilityType"],
        serviceAddress: addr,
        connectDate: str(u.connectDate),
        disconnectDate: str(u.disconnectDate),
        isActive: !u.disconnectDate,
      } satisfies FoundUtility;
    })
    .filter((u): u is FoundUtility => Boolean(u));

  const complianceHits: ComplianceHit[] = asArr(root.deceasedRecords)
    .filter(Boolean)
    .map(() => ({
      flagType: "deceased",
      source: "Vendor death-record match",
      details: "Deceased indicator returned by live vendor",
      flagDate: new Date().toISOString().slice(0, 10),
    }));
  if (str((root as AnyRec).bankruptcyIndicator)) {
    complianceHits.push({
      flagType: "bankruptcy",
      source: "Vendor bankruptcy match",
      details: "Bankruptcy indicator returned by live vendor",
      flagDate: new Date().toISOString().slice(0, 10),
    });
  }

  return { addresses, phones, emails, relatives, properties, liens, employments, utilities, complianceHits };
}

// ─── Orchestration ───────────────────────────────────────────────────────────

export async function queryVendor(
  spec: LiveSpec,
  identity: DebtorIdentity,
  apiKey: string,
  baseUrl: string | null
): Promise<ProviderQueryResult> {
  const started = Date.now();
  const base: ProviderQueryResult = {
    providerCode: spec.code,
    providerName: spec.name,
    tier: spec.tier,
    sourceTier: spec.sourceTier,
    tracePhase: spec.tracePhase,
    found: false,
    confidence: 0,
    latencyMs: 0,
    mode: "live",
    addresses: [],
    phones: [],
    emails: [],
    relatives: [],
    complianceHits: [],
    properties: [],
    liens: [],
    employments: [],
    utilities: [],
  };

  try {
    let payload: unknown;
    if (spec.code === "searchbug") {
      const req = buildSearchbugRequest(identity, baseUrl ?? "", apiKey);
      payload = await fetchWithRetries(req.url, req.init);
      const mapped = mapSearchbugPayload(payload);
      base.addresses = mapped.addresses;
      base.phones = mapped.phones;
      base.emails = mapped.emails;
    } else if (baseUrl) {
      const req = buildBureauRequest(identity, baseUrl, apiKey);
      payload = await fetchWithRetries(req.url, req.init);
      const mapped = mapBureauPayload(payload);
      Object.assign(base, mapped);
    } else {
      throw new Error(
        `No live endpoint configured for ${spec.name} (set its *_BASE_URL env var)`
      );
    }

    base.found =
      base.addresses.length > 0 ||
      base.phones.length > 0 ||
      base.emails.length > 0 ||
      base.properties.length > 0 ||
      base.employments.length > 0;

    if (base.found) {
      const richness =
        Math.min(base.addresses.length, 2) * 0.25 +
        Math.min(base.phones.length, 2) * 0.2 +
        Math.min(base.emails.length, 1) * 0.1;
      base.confidence = Math.min(0.5 + richness, 0.95);
    }
  } catch (err) {
    base.error = err instanceof Error ? err.message : "Live vendor error";
  }

  base.latencyMs = Date.now() - started;
  return base;
}
