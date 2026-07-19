import type { tracePhaseEnum, sourceTierEnum } from "@/db/schema";

export type TracePhase = (typeof tracePhaseEnum.enumValues)[number];
export type SourceTier = (typeof sourceTierEnum.enumValues)[number];

export interface DebtorIdentity {
  firstName: string;
  lastName: string;
  middleName?: string | null;
  ssnLast4?: string | null;
  dob?: string | null;
  lastKnownAddress?: string | null;
}

export interface FoundAddress {
  street: string;
  city: string;
  state: string;
  zip: string;
  full: string;
  firstSeen: string;
  lastSeen: string;
  isCurrent: boolean;
}

export interface FoundPhone {
  number: string; // E164
  phoneType: "mobile" | "landline" | "voip" | "unknown";
  carrier?: string;
  isCurrent: boolean;
  onDncRegistry: boolean;
  tcpaRisk: "low" | "medium" | "high";
}

export interface FoundEmail {
  address: string;
  firstSeen: string;
  lastSeen: string;
  isCurrent: boolean;
}

export interface FoundRelative {
  name: string;
  relationshipType: string;
  phone?: string;
  address?: string;
}

export interface ComplianceHit {
  flagType: "bankruptcy" | "deceased" | "attorney_rep" | "do_not_contact";
  source: string;
  details: string;
  flagDate: string;
}

export interface FoundProperty {
  assetType: "real_property" | "vehicle";
  address: string;
  parcelId?: string;
  ownershipType?: string;
  assessedValue?: number;
  purchaseDate?: string;
  deedType?: string;
  occupancyStatus?: string;
  isCurrent: boolean;
}

export interface FoundLien {
  lienType: "tax_lien" | "civil_judgment" | "mechanic_lien" | "child_support";
  filingDate: string;
  amount?: number;
  court?: string;
  caseNumber?: string;
  status: "open" | "satisfied" | "released";
}

export interface FoundEmployment {
  employerName: string;
  industry?: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  status: "active" | "former" | "unverified";
  incomeBand?: string;
}

export interface FoundUtility {
  utilityType: "electric" | "gas" | "water" | "cable";
  serviceAddress: string;
  connectDate?: string;
  disconnectDate?: string;
  isActive: boolean;
}

export interface ProviderQueryResult {
  providerCode: string;
  providerName: string;
  tier: number;
  sourceTier: SourceTier;
  tracePhase: TracePhase;
  found: boolean; // any hit at all
  confidence: number; // 0..1
  latencyMs: number;
  mode: "sandbox" | "live";
  addresses: FoundAddress[];
  phones: FoundPhone[];
  emails: FoundEmail[];
  relatives: FoundRelative[];
  complianceHits: ComplianceHit[];
  properties: FoundProperty[];
  liens: FoundLien[];
  employments: FoundEmployment[];
  utilities: FoundUtility[];
  error?: string;
}

export interface ProviderAdapter {
  code: string;
  name: string;
  /** Waterfall tier order — lower runs earlier. */
  tier: number;
  /**
   * locate = skip-trace hit sources (address/phone/email).
   * enrich = deep-profile sources (property, legal, utility, employment) that
   * always run for a full profile build, even after consensus location.
   */
  kind: "locate" | "enrich";
  sourceTier: SourceTier;
  tracePhase: TracePhase;
  query(identity: DebtorIdentity, seedKey: string): Promise<ProviderQueryResult>;
}

export interface WaterfallOutcome {
  resultStatus: "located" | "partial" | "not_found";
  confidenceScore: number; // 0..1
  bestAddress?: FoundAddress;
  bestPhone?: FoundPhone;
  bestEmail?: FoundEmail;
  queries: ProviderQueryResult[];
  complianceHits: ComplianceHit[];
}
