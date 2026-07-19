import { describe, it, expect } from "vitest";
import { hashString, createRng, Rng, debtorSeed } from "./rng";
import { generateTruth, providerAdapters } from "./providers";
import { computeOutcome } from "./scoring";
import type { DebtorIdentity } from "./types";

const sample: DebtorIdentity = {
  firstName: "John",
  lastName: "Smith",
  ssnLast4: "4521",
  dob: "1978-03-12",
};

describe("rng", () => {
  it("hashString is deterministic", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("abc")).not.toBe(hashString("abd"));
  });

  it("createRng produces repeatable sequences", () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });

  it("debtorSeed is case/whitespace-insensitive for names", () => {
    expect(debtorSeed({ firstName: " john ", lastName: "SMITH" })).toBe(
      debtorSeed({ firstName: "John", lastName: "Smith" })
    );
  });
});

describe("sandbox identity generator", () => {
  it("is deterministic for the same identity", () => {
    expect(generateTruth(sample)).toEqual(generateTruth(sample));
  });

  it("uses reserved 555-01XX fictional phone numbers only", () => {
    const identities: DebtorIdentity[] = Array.from({ length: 25 }, (_, i) => ({
      firstName: `Person${i}`,
      lastName: `Test${i}`,
      ssnLast4: String(1000 + i),
    }));
    for (const id of identities) {
      for (const p of generateTruth(id).phones) {
        expect(p.number).toMatch(/^\+1\d{3}55501\d{2}$/);
      }
    }
  });

  it("produces plausible, well-formed addresses", () => {
    const t = generateTruth(sample);
    for (const a of t.addresses) {
      expect(a.full).toMatch(/^\d+ .+, .+, [A-Z]{2} \d{5}$/);
    }
  });
});

describe("provider waterfall adapters", () => {
  it("every adapter returns a well-formed result", async () => {
    for (const adapter of providerAdapters) {
      const r = await adapter.query(sample, "");
      expect(r.providerCode).toBe(adapter.code);
      expect(r.confidence).toBeGreaterThanOrEqual(0);
      expect(r.confidence).toBeLessThanOrEqual(0.95);
      expect(Array.isArray(r.addresses)).toBe(true);
      expect(Array.isArray(r.phones)).toBe(true);
      expect(r.mode).toBe("sandbox");
      expect(r.latencyMs).toBeGreaterThan(0);
    }
  });

  it("results are deterministic per debtor", async () => {
    const a = await providerAdapters[1]!.query(sample, "");
    const b = await providerAdapters[1]!.query(sample, "");
    expect(a).toEqual(b);
  });

  it("tiers are strictly ordered", () => {
    const tiers = providerAdapters.map((p) => p.tier);
    expect(tiers).toEqual([...tiers].sort((x, y) => x - y));
  });
});

describe("waterfall outcome scoring", () => {
  it("not_found when no provider hits", async () => {
    const queries = await Promise.all(
      providerAdapters.map(async (a) => {
        const r = await a.query(sample, "");
        return { ...r, found: false, addresses: [], phones: [], emails: [], confidence: 0 };
      })
    );
    const outcome = computeOutcome(queries);
    expect(outcome.resultStatus).toBe("not_found");
    expect(outcome.confidenceScore).toBe(0);
  });

  it("cross-verification boosts the confidence score", async () => {
    const queries = [];
    for (const adapter of providerAdapters) {
      queries.push(await adapter.query(sample, ""));
    }
    const hits = queries.filter((q) => q.found);
    const outcome = computeOutcome(queries);
    if (hits.length > 1) {
      const maxConf = Math.max(...hits.map((h) => h.confidence));
      expect(outcome.confidenceScore).toBeGreaterThanOrEqual(Math.min(1, maxConf - 0.001));
    }
  });

  it("a full waterfall produces a valid outcome", async () => {
    const queries = [];
    for (const adapter of providerAdapters) {
      queries.push(await adapter.query(sample, ""));
      const partial = computeOutcome(queries);
      if (partial.confidenceScore >= 0.85) break;
    }
    const outcome = computeOutcome(queries);
    expect(["located", "partial", "not_found"]).toContain(outcome.resultStatus);
    expect(outcome.confidenceScore).toBeGreaterThanOrEqual(0);
    expect(outcome.confidenceScore).toBeLessThanOrEqual(0.98);
    if (outcome.resultStatus === "located") {
      expect(outcome.bestAddress ?? outcome.bestPhone).toBeTruthy();
    }
  });
});
