import type {
  DebtorIdentity,
  FoundAddress,
  FoundEmail,
  FoundPhone,
  FoundRelative,
  ComplianceHit,
  ProviderAdapter,
  ProviderQueryResult,
} from "./types";
import { Rng, debtorSeed } from "./rng";
import {
  STATES,
  STREET_NAMES,
  STREET_SUFFIXES,
  EMAIL_DOMAINS,
  RELATIONSHIP_TYPES,
  RELATIVE_SURNAMES,
  AREA_CODES,
  EMPLOYERS,
  POSITIONS,
  INCOME_BANDS,
  COURTS,
  DEED_TYPES,
  OWNERSHIP_TYPES,
  OCCUPANCY,
} from "./identities";
import type {
  FoundProperty,
  FoundLien,
  FoundEmployment,
  FoundUtility,
} from "./types";

/**
 * ─── Sandbox identity generator ────────────────────────────────────────────
 *
 * Builds a deterministic "ground truth" for a debtor from a seed derived from
 * their identity attributes. Every provider adapter then *samples* from this
 * truth with provider-specific coverage/accuracy, so independent sources
 * correlate (enabling cross-verification) exactly like real data vendors.
 */

export interface SyntheticTruth {
  locatable: boolean;
  addresses: FoundAddress[];
  phones: FoundPhone[];
  emails: FoundEmail[];
  relatives: FoundRelative[];
  complianceHits: ComplianceHit[];
  properties: FoundProperty[];
  liens: FoundLien[];
  employments: FoundEmployment[];
  utilities: FoundUtility[];
}

const RFC_555_CARRIERS = ["Verizon", "AT&T", "T-Mobile", "US Cellular", "Cricket"];

function padZip(n: number): string {
  return String(n).padStart(5, "0");
}

export function generateTruth(identity: DebtorIdentity): SyntheticTruth {
  const seed = debtorSeed(identity);
  const rng = new Rng(seed);

  // ~18% of the population is not locatable at all in the sandbox world.
  const locatable = !rng.chance(0.18);

  const state = rng.pick(STATES);
  const city = rng.pick(state.cities);
  const areaCodes = AREA_CODES[state.abbr] ?? ["512"];

  const mkPhone = (type: FoundPhone["phoneType"]): FoundPhone => {
    const ac = rng.pick(areaCodes);
    // Reserved fictional range: 555-0100–555-0199 (NANP-safe by definition).
    const line = String(rng.int(100, 199)).padStart(4, "0");
    const number = `+1${ac}555${line}`;
    const onDnc = rng.chance(0.22);
    const carrier = type === "mobile" ? rng.pick(RFC_555_CARRIERS) : undefined;
    return {
      number,
      phoneType: type,
      carrier,
      isCurrent: rng.chance(0.85),
      onDncRegistry: onDnc,
      tcpaRisk: type === "mobile" ? (onDnc ? "high" : rng.chance(0.3) ? "medium" : "low") : "low",
    };
  };

  const years = (back: number) => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - back);
    return d.toISOString().slice(0, 10);
  };

  const mkAddress = (current: boolean, sameCity: boolean): FoundAddress => {
    const c = sameCity || rng.chance(0.6) ? city : rng.pick(state.cities);
    const streetNum = rng.int(100, 9800);
    const street = `${streetNum} ${rng.pick(STREET_NAMES)} ${rng.pick(STREET_SUFFIXES)}`;
    const zipBase = parseInt(state.zips[0], 10);
    const zip = padZip(zipBase + rng.int(0, 900));
    const firstSeenBack = current ? rng.int(0, 1) : rng.int(2, 8);
    return {
      street,
      city: c,
      state: state.abbr,
      zip,
      full: `${street}, ${c}, ${state.abbr} ${zip}`,
      firstSeen: years(firstSeenBack),
      lastSeen: years(current ? 0 : rng.int(0, firstSeenBack)),
      isCurrent: current,
    };
  };

  const first = identity.firstName.toLowerCase().replace(/[^a-z]/g, "") || "user";
  const last = identity.lastName.toLowerCase().replace(/[^a-z]/g, "") || "user";
  const mkEmail = (): FoundEmail => ({
    address: `${first}.${last}${rng.int(1, 99)}@${rng.pick(EMAIL_DOMAINS)}`,
    firstSeen: years(rng.int(0, 4)),
    lastSeen: years(0),
    isCurrent: true,
  });

  const mkRelative = (): FoundRelative => {
    const surname = rng.chance(0.5) ? identity.lastName : rng.pick(RELATIVE_SURNAMES);
    const given = rng.pick([
      "Alicia", "Brian", "Carla", "Dennis", "Elena", "Frank", "Grace",
      "Hector", "Irene", "Jerome", "Kara", "Leon", "Mona", "Nathan",
      "Olga", "Pablo", "Renee", "Samuel", "Tessa", "Victor",
    ]);
    return {
      name: `${given} ${surname}`,
      relationshipType: rng.pick(RELATIONSHIP_TYPES),
      phone: rng.chance(0.7) ? mkPhone("landline").number : undefined,
      address: rng.chance(0.6) ? mkAddress(false, true).full : undefined,
    };
  };

  // Compliance events (rare, deterministic).
  const complianceHits: ComplianceHit[] = [];
  const complianceRng = new Rng(`${seed}|compliance`);
  if (complianceRng.chance(0.035)) {
    complianceHits.push({
      flagType: "bankruptcy",
      source: "PACER Public Records",
      details: `Chapter ${complianceRng.pick(["7", "13"])} bankruptcy filing detected`,
      flagDate: years(complianceRng.int(0, 3)),
    });
  } else if (complianceRng.chance(0.02)) {
    complianceHits.push({
      flagType: "deceased",
      source: "SSA Death Master File",
      details: "Social Security Death Index match",
      flagDate: years(complianceRng.int(0, 2)),
    });
  } else if (complianceRng.chance(0.025)) {
    complianceHits.push({
      flagType: "attorney_rep",
      source: "Bar Association Registry",
      details: "Debtor represented by consumer attorney",
      flagDate: years(complianceRng.int(0, 2)),
    });
  }

  // ── Deep-profile facets (assets, legal, employment, utility) ─────────────
  const deepRng = new Rng(`${seed}|deep`);

  const mkProperties = (current?: FoundAddress): FoundProperty[] => {
    const props: FoundProperty[] = [];
    if (!current || !deepRng.chance(0.55)) return props;
    props.push({
      assetType: "real_property",
      address: current.full,
      parcelId: `${current.state}-${deepRng.int(10000, 99999)}-${deepRng.int(100, 999)}`,
      ownershipType: deepRng.pick(OWNERSHIP_TYPES),
      assessedValue: deepRng.int(85, 720) * 1000,
      purchaseDate: years(deepRng.int(2, 15)),
      deedType: deepRng.pick(DEED_TYPES),
      occupancyStatus: deepRng.pick(OCCUPANCY),
      isCurrent: deepRng.chance(0.85),
    });
    if (deepRng.chance(0.25)) {
      const rental = mkAddress(false, false);
      props.push({
        assetType: "real_property",
        address: rental.full,
        parcelId: `${rental.state}-${deepRng.int(10000, 99999)}-${deepRng.int(100, 999)}`,
        ownershipType: deepRng.pick(OWNERSHIP_TYPES),
        assessedValue: deepRng.int(70, 540) * 1000,
        purchaseDate: years(deepRng.int(3, 18)),
        deedType: deepRng.pick(DEED_TYPES),
        occupancyStatus: "tenant_occupied",
        isCurrent: deepRng.chance(0.6),
      });
    }
    return props;
  };

  const mkLiens = (): FoundLien[] => {
    const liens: FoundLien[] = [];
    if (deepRng.chance(0.14)) {
      liens.push({
        lienType: deepRng.chance(0.6) ? "tax_lien" : "civil_judgment",
        filingDate: years(deepRng.int(1, 6)),
        amount: deepRng.int(2, 48) * 500,
        court: deepRng.pick(COURTS),
        caseNumber: `CV-${deepRng.int(11, 99)}-${deepRng.int(10000, 99999)}`,
        status: deepRng.chance(0.55) ? "open" : "satisfied",
      });
    }
    return liens;
  };

  const mkEmployments = (): FoundEmployment[] => {
    const jobs: FoundEmployment[] = [];
    if (!deepRng.chance(0.72)) return jobs;
    const active = deepRng.pick(EMPLOYERS);
    jobs.push({
      employerName: active.name,
      industry: active.industry,
      position: deepRng.pick(POSITIONS),
      startDate: years(deepRng.int(1, 9)),
      status: "active",
      incomeBand: deepRng.pick(INCOME_BANDS),
    });
    if (deepRng.chance(0.5)) {
      const former = deepRng.pick(EMPLOYERS.filter((e) => e.name !== active.name));
      jobs.push({
        employerName: former.name,
        industry: former.industry,
        position: deepRng.pick(POSITIONS),
        startDate: years(deepRng.int(6, 15)),
        endDate: years(deepRng.int(1, 6)),
        status: "former",
        incomeBand: deepRng.pick(INCOME_BANDS),
      });
    }
    return jobs;
  };

  const mkUtilities = (current?: FoundAddress): FoundUtility[] => {
    if (!current) return [];
    const types: FoundUtility["utilityType"][] = ["electric", "gas", "water", "cable"];
    const count = deepRng.int(2, 4);
    return types.slice(0, count).map((utilityType) => ({
      utilityType,
      serviceAddress: current.full,
      connectDate: years(deepRng.int(0, 6)),
      isActive: deepRng.chance(0.9),
    }));
  };

  if (!locatable) {
    return {
      locatable,
      addresses: [mkAddress(false, false)],
      phones: [], emails: [], relatives: [], complianceHits,
      properties: [], liens: mkLiens(), employments: [], utilities: [],
    };
  }

  const currentAddr = mkAddress(true, true);
  const priorAddr = mkAddress(false, false);
  const mobilePhone = mkPhone("mobile");
  const landlinePhone = rng.chance(0.55) ? mkPhone("landline") : null;
  const email = rng.chance(0.7) ? mkEmail() : null;

  return {
    locatable,
    addresses: [currentAddr, priorAddr],
    phones: [mobilePhone, ...(landlinePhone ? [landlinePhone] : [])],
    emails: email ? [email] : [],
    relatives: [mkRelative(), mkRelative(), mkRelative()],
    complianceHits,
    properties: mkProperties(currentAddr),
    liens: mkLiens(),
    employments: mkEmployments(),
    utilities: mkUtilities(currentAddr),
  };
}

// ─── Provider adapter plumbing ───────────────────────────────────────────────

interface AdapterSpec {
  code: string;
  name: string;
  tier: number;
  kind: "locate" | "enrich";
  sourceTier: ProviderAdapter["sourceTier"];
  tracePhase: ProviderAdapter["tracePhase"];
  /** Probability that this source has coverage for a locatable person. */
  coverage: number;
  /** Base confidence range for hits. */
  confidence: [number, number];
  /** Which contact facets this source contributes. */
  facets: {
    addresses: number;
    phones: number;
    emails: number;
    relatives: boolean;
    properties?: number;
    liens?: number;
    employments?: number;
    utilities?: number;
  };
  apiKeyEnv?: string;
  baseUrlEnv?: string;
}

const SPECS: AdapterSpec[] = [
  {
    code: "usps_ncoa", name: "USPS NCOALink", tier: 1, kind: "locate",
    sourceTier: "ncoa_usps", tracePhase: "api_waterfall",
    coverage: 0.7, confidence: [0.55, 0.72],
    facets: { addresses: 1, phones: 0, emails: 0, relatives: false },
    apiKeyEnv: "USPS_NCOA_API_KEY",
  },
  {
    code: "lexisnexis_accurint", name: "LexisNexis Accurint", tier: 2, kind: "locate",
    sourceTier: "credit_bureau", tracePhase: "api_waterfall",
    coverage: 0.88, confidence: [0.62, 0.9],
    facets: { addresses: 2, phones: 2, emails: 1, relatives: true },
    apiKeyEnv: "LEXISNEXIS_API_KEY", baseUrlEnv: "LEXISNEXIS_BASE_URL",
  },
  {
    code: "transunion_tlo", name: "TransUnion TLOxp", tier: 3, kind: "locate",
    sourceTier: "credit_bureau", tracePhase: "api_waterfall",
    coverage: 0.85, confidence: [0.58, 0.88],
    facets: { addresses: 2, phones: 2, emails: 1, relatives: true },
    apiKeyEnv: "TRANSUNION_TLO_API_KEY", baseUrlEnv: "TRANSUNION_TLO_BASE_URL",
  },
  {
    code: "experian_skiptrace", name: "Experian Skip Trace", tier: 4, kind: "locate",
    sourceTier: "credit_bureau", tracePhase: "api_waterfall",
    coverage: 0.8, confidence: [0.5, 0.8],
    facets: { addresses: 1, phones: 1, emails: 1, relatives: false },
    apiKeyEnv: "EXPERIAN_API_KEY", baseUrlEnv: "EXPERIAN_BASE_URL",
  },
  {
    code: "tracers", name: "Tracers Information", tier: 5, kind: "locate",
    sourceTier: "public_record", tracePhase: "api_waterfall",
    coverage: 0.72, confidence: [0.45, 0.74],
    facets: { addresses: 1, phones: 1, emails: 0, relatives: true },
    apiKeyEnv: "TRACERS_API_KEY",
  },
  {
    code: "searchbug", name: "Searchbug", tier: 6, kind: "locate",
    sourceTier: "public_record", tracePhase: "api_waterfall",
    coverage: 0.66, confidence: [0.4, 0.68],
    facets: { addresses: 0, phones: 1, emails: 1, relatives: false },
    apiKeyEnv: "SEARCHBUG_API_KEY", baseUrlEnv: "SEARCHBUG_BASE_URL",
  },
  // ── Enrichment tier: deep-profile sources (always run for profiling) ─────
  {
    code: "county_assessor", name: "County Assessor Records", tier: 7, kind: "enrich",
    sourceTier: "public_record", tracePhase: "batch_enrichment",
    coverage: 0.78, confidence: [0.7, 0.92],
    facets: { addresses: 0, phones: 0, emails: 0, relatives: false, properties: 2 },
  },
  {
    code: "court_records", name: "State Court Records", tier: 8, kind: "enrich",
    sourceTier: "public_record", tracePhase: "batch_enrichment",
    coverage: 0.86, confidence: [0.75, 0.95],
    facets: { addresses: 0, phones: 0, emails: 0, relatives: false, liens: 2 },
  },
  {
    code: "microbilt_utility", name: "MicroBilt Utility Verify", tier: 9, kind: "enrich",
    sourceTier: "utility_record", tracePhase: "batch_enrichment",
    coverage: 0.64, confidence: [0.6, 0.85],
    facets: { addresses: 1, phones: 1, emails: 0, relatives: false, utilities: 4 },
    apiKeyEnv: "MICROBILT_API_KEY",
  },
  {
    code: "twn_employment", name: "TWN Employment Verify", tier: 10, kind: "enrich",
    sourceTier: "public_record", tracePhase: "batch_enrichment",
    coverage: 0.58, confidence: [0.65, 0.9],
    facets: { addresses: 0, phones: 0, emails: 0, relatives: false, employments: 2 },
    apiKeyEnv: "TWN_API_KEY",
  },
];

function providerMode(): "sandbox" | "live" {
  return (process.env.PROVIDER_MODE ?? "sandbox").toLowerCase() === "live" ? "live" : "sandbox";
}

/** Live-mode HTTP call — delegates to the vendor mapping layer (live.ts). */
async function queryLive(
  spec: AdapterSpec,
  identity: DebtorIdentity
): Promise<ProviderQueryResult | null> {
  const apiKey = spec.apiKeyEnv ? process.env[spec.apiKeyEnv] : undefined;
  const baseUrl = spec.baseUrlEnv ? process.env[spec.baseUrlEnv] : undefined;
  if (!apiKey) return null; // not configured → sandbox

  const { queryVendor } = await import("./live");
  return queryVendor(spec, identity, apiKey, baseUrl ?? null);
}

function sample<T>(rng: Rng, arr: readonly T[], count: number): T[] {
  return arr.slice(0, Math.max(0, count));
}

function sandboxQuery(
  spec: AdapterSpec,
  identity: DebtorIdentity,
  truth: SyntheticTruth
): ProviderQueryResult {
  const started = Date.now();
  const rng = new Rng(`${debtorSeed(identity)}|${spec.code}`);
  // Simulated vendor latency (recorded, not slept, so tests stay fast).
  const latencyMs = rng.int(120, 1400);

  const covered = truth.locatable && rng.chance(spec.coverage);
  const complianceHits = truth.complianceHits;
  const found = covered || (spec.tier <= 3 && truth.addresses.length > 0 && rng.chance(0.5));

  const confidence = covered
    ? Math.round((spec.confidence[0] + rng.float() * (spec.confidence[1] - spec.confidence[0])) * 100) / 100
    : found
      ? Math.round(0.2 + rng.float() * 0.2) * 100 / 100
      : 0;

  return {
    providerCode: spec.code,
    providerName: spec.name,
    tier: spec.tier,
    sourceTier: spec.sourceTier,
    tracePhase: spec.tracePhase,
    found,
    confidence: Math.min(confidence, 0.95),
    latencyMs: Date.now() - started + latencyMs,
    mode: "sandbox",
    addresses: covered ? sample(rng, truth.addresses, spec.facets.addresses) : [],
    phones: covered ? sample(rng, truth.phones, spec.facets.phones) : [],
    emails: covered ? sample(rng, truth.emails, spec.facets.emails) : [],
    relatives: covered && spec.facets.relatives ? truth.relatives.slice(0, 2) : [],
    complianceHits,
    properties: covered ? sample(rng, truth.properties, spec.facets.properties ?? 0) : [],
    liens: covered ? sample(rng, truth.liens, spec.facets.liens ?? 0) : [],
    employments: covered ? sample(rng, truth.employments, spec.facets.employments ?? 0) : [],
    utilities: covered ? sample(rng, truth.utilities, spec.facets.utilities ?? 0) : [],
  };
}

export const providerAdapters: ProviderAdapter[] = SPECS.map((spec) => ({
  code: spec.code,
  name: spec.name,
  tier: spec.tier,
  kind: spec.kind,
  sourceTier: spec.sourceTier,
  tracePhase: spec.tracePhase,
  async query(identity: DebtorIdentity): Promise<ProviderQueryResult> {
    if (providerMode() === "live") {
      const live = await queryLive(spec, identity);
      // If a live attempt happened (configured), report it (error or mapped).
      if (live) return live;
      // Live mode requested but not configured → fall through to sandbox.
    }
    return sandboxQuery(spec, identity, generateTruth(identity));
  },
}));

export function getProvidersConfig() {
  return {
    mode: providerMode(),
    waterfallStopConfidence: Number(process.env.WATERFALL_STOP_CONFIDENCE ?? 0.85),
    providers: SPECS.map((s) => ({
      code: s.code,
      name: s.name,
      tier: s.tier,
      kind: s.kind,
      sourceTier: s.sourceTier,
      liveConfigured: Boolean(s.apiKeyEnv && process.env[s.apiKeyEnv]),
    })),
  };
}
