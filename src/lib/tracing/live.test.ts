import { describe, it, expect, vi, afterEach } from "vitest";
import { queryVendor } from "./live";

const SEARCHBUG_SAMPLE = {
  person_report: {
    phone_numbers: [
      { phone: "5125550137", phone_type: "Cellular", connected: "Y" },
      { phone: "(512) 555-0171", phone_type: "Landline" },
    ],
    emails: [{ email_address: "John.Smith@Example.COM" }],
    addresses: [
      {
        addr: "123 Oak St",
        city: "Austin",
        state: "TX",
        zip: "78701",
        first_seen: "2020-01-01",
        last_seen: "2026-01-01",
        current: "Y",
      },
    ],
  },
};

const BUREAU_SAMPLE = {
  result: {
    addresses: [
      { street: "4400 Market St", city: "Philadelphia", state: "PA", zip: "19104", type: "current" },
    ],
    phones: [{ number: "215-555-4422", type: "landline" }],
    emails: [{ address: "rwilliams71@Example.org" }],
    relatives: [{ name: "Donna Williams", relationship: "spouse", phone: "215-555-4499" }],
    properties: [
      { address: "4400 Market St, Philadelphia, PA 19104", parcelId: "PA-88412-213", assessedValue: "289000", ownership: "Sole Ownership" },
    ],
    liens: [
      { type: "tax_lien", filingDate: "2022-06-14", amount: "9400", court: "District Court", caseNumber: "CV-22-48133", status: "open" },
    ],
    employments: [
      { employer: "BlueRiver Healthcare", industry: "Healthcare", position: "Ops Manager", startDate: "2018-05-01" },
    ],
    utilities: [{ type: "electric", address: "4400 Market St, Philadelphia, PA 19104", connectDate: "2016-04-20" }],
  },
};

const identity = { firstName: "John", lastName: "Smith", ssnLast4: "4521", dob: "1978-03-12" };

afterEach(() => vi.unstubAllGlobals());

describe("live vendor layer — searchbug", () => {
  it("maps a documented Searchbug person report", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(SEARCHBUG_SAMPLE), { status: 200 }))
    );
    const res = await queryVendor(
      { code: "searchbug", name: "Searchbug", tier: 6, sourceTier: "public_record", tracePhase: "api_waterfall" },
      identity,
      "test-key",
      null
    );
    expect(res.error).toBeUndefined();
    expect(res.mode).toBe("live");
    expect(res.found).toBe(true);
    expect(res.phones[0]).toMatchObject({ number: "+15125550137", phoneType: "mobile" });
    expect(res.emails[0]?.address).toBe("john.smith@example.com");
    expect(res.addresses[0]).toMatchObject({ city: "Austin", state: "TX", isCurrent: true });
  });

  it("sends the FCRA reason code in the request", async () => {
    const spy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", spy);
    await queryVendor(
      { code: "searchbug", name: "Searchbug", tier: 6, sourceTier: "public_record", tracePhase: "api_waterfall" },
      identity,
      "test-key",
      null
    );
    const url = String((spy.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("REASON_CODE=3D");
    expect(url).toContain("api_code=test-key");
    expect(url).toContain("FNAME=John");
  });
});

describe("live vendor layer — bureau-style", () => {
  it("maps the full deep-profile payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(BUREAU_SAMPLE), { status: 200 }))
    );
    const res = await queryVendor(
      { code: "transunion_tlo", name: "TransUnion TLOxp", tier: 3, sourceTier: "credit_bureau", tracePhase: "api_waterfall" },
      identity,
      "test-key",
      "https://api.example.com"
    );
    expect(res.error).toBeUndefined();
    expect(res.found).toBe(true);
    expect(res.phones[0]?.phoneType).toBe("landline");
    expect(res.relatives[0]?.name).toBe("Donna Williams");
    expect(res.properties[0]?.parcelId).toBe("PA-88412-213");
    expect(res.liens[0]).toMatchObject({ lienType: "tax_lien", status: "open", amount: 9400 });
    expect(res.employments[0]).toMatchObject({ employerName: "BlueRiver Healthcare", status: "active" });
    expect(res.utilities[0]?.utilityType).toBe("electric");
  });

  it("captures vendor errors instead of throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    const res = await queryVendor(
      { code: "transunion_tlo", name: "TransUnion TLOxp", tier: 3, sourceTier: "credit_bureau", tracePhase: "api_waterfall" },
      identity,
      "test-key",
      "https://api.example.com"
    );
    expect(res.found).toBe(false);
    expect(res.error).toContain("HTTP 500");
  });

  it("refuses to run without a base URL", async () => {
    const res = await queryVendor(
      { code: "lexisnexis_accurint", name: "LexisNexis", tier: 2, sourceTier: "credit_bureau", tracePhase: "api_waterfall" },
      identity,
      "test-key",
      null
    );
    expect(res.error).toContain("No live endpoint configured");
  });
});
