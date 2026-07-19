import type { ComplianceHit, ProviderQueryResult, WaterfallOutcome } from "./types";

/**
 * Pure consensus + scoring logic (no DB) — unit-testable in isolation.
 */

export function normAddr(full: string): string {
  return full.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export interface Consensus<T> {
  value: T;
  sources: number;
  bestConfidence: number;
}

export function consensusFacets(queries: ProviderQueryResult[]) {
  const addr = new Map<string, Consensus<ProviderQueryResult["addresses"][number]>>();
  const phones = new Map<string, Consensus<ProviderQueryResult["phones"][number]>>();
  const emails = new Map<string, Consensus<ProviderQueryResult["emails"][number]>>();

  for (const q of queries) {
    for (const a of q.addresses) {
      const key = normAddr(a.full);
      const prev = addr.get(key);
      addr.set(key, {
        value: a,
        sources: (prev?.sources ?? 0) + 1,
        bestConfidence: Math.max(prev?.bestConfidence ?? 0, q.confidence),
      });
    }
    for (const p of q.phones) {
      const prev = phones.get(p.number);
      phones.set(p.number, {
        value: p,
        sources: (prev?.sources ?? 0) + 1,
        bestConfidence: Math.max(prev?.bestConfidence ?? 0, q.confidence),
      });
    }
    for (const e of q.emails) {
      const key = e.address.toLowerCase();
      const prev = emails.get(key);
      emails.set(key, {
        value: e,
        sources: (prev?.sources ?? 0) + 1,
        bestConfidence: Math.max(prev?.bestConfidence ?? 0, q.confidence),
      });
    }
  }

  const bestOf = <T,>(m: Map<string, Consensus<T>>): Consensus<T> | undefined =>
    [...m.values()].sort((a, b) => b.sources - a.sources || b.bestConfidence - a.bestConfidence)[0];

  return {
    bestAddress: bestOf(addr),
    bestPhone: bestOf(phones),
    bestEmail: bestOf(emails),
    addresses: [...addr.values()],
    phones: [...phones.values()],
    emails: [...emails.values()],
  };
}

export function computeOutcome(queries: ProviderQueryResult[]): WaterfallOutcome {
  const collectedHits: ComplianceHit[] = [];
  for (const q of queries) collectedHits.push(...q.complianceHits);

  const hits = queries.filter((q) => q.found);
  if (hits.length === 0) {
    return { resultStatus: "not_found", confidenceScore: 0, queries, complianceHits: collectedHits };
  }

  const { bestAddress, bestPhone, bestEmail } = consensusFacets(hits);

  const top = Math.max(...hits.map((h) => h.confidence));
  const corroborators = Math.max(hits.length - 1, 0);
  const corroborated = Math.min(top + corroborators * 0.08, 0.98);
  const confidenceScore = Math.round(corroborated * 100) / 100;

  const hasCurrent =
    (bestAddress && bestAddress.value.isCurrent) || (bestPhone && bestPhone.value.isCurrent);

  const resultStatus =
    confidenceScore >= 0.6 && hasCurrent
      ? "located"
      : confidenceScore >= 0.3
        ? "partial"
        : "not_found";

  return {
    resultStatus,
    confidenceScore,
    bestAddress: bestAddress?.value,
    bestPhone: bestPhone?.value,
    bestEmail: bestEmail?.value,
    queries,
    complianceHits: collectedHits,
  };
}
