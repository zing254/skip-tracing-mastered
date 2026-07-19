import { describe, it, expect } from "vitest";
import { parseCsv, parseCsvWithHeader, toCsv, csvEscape } from "./csv";

describe("csv utils", () => {
  it("parses simple rows", () => {
    expect(parseCsv("a,b,c\n1,2,3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("handles quoted fields with commas, quotes, and newlines", () => {
    const rows = parseCsv('name,note\n"Doe, John","He said ""hi"""\n"x","line1\nline2"');
    expect(rows).toEqual([
      ["name", "note"],
      ["Doe, John", 'He said "hi"'],
      ["x", "line1\nline2"],
    ]);
  });

  it("parses with headers into records (lowercased, underscored)", () => {
    const recs = parseCsvWithHeader("Full Name,SSN Last4\nJohn Smith,4521\n");
    expect(recs).toEqual([{ full_name: "John Smith", ssn_last4: "4521" }]);
  });

  it("strips BOM and handles CRLF", () => {
    const recs = parseCsvWithHeader("﻿A,B\r\n1,2\r\n");
    expect(recs).toEqual([{ a: "1", b: "2" }]);
  });

  it("round-trips through toCsv", () => {
    const csv = toCsv(["a", "b"], [["x,y", 'q"z'], ["plain", ""]]);
    expect(parseCsv(csv)).toEqual([
      ["a", "b"],
      ["x,y", 'q"z'],
      ["plain", ""],
    ]);
  });

  it("escapes values containing separators", () => {
    expect(csvEscape('a,b"c\nd')).toBe('"a,b""c\nd"');
    expect(csvEscape("plain")).toBe("plain");
  });
});
