import { describe, expect, it } from "vitest";
import { parseAppleCodes, toCsv } from "@/lib/admin/csv";

describe("parseAppleCodes", () => {
  it("handles BOM, CRLF, header, case and duplicates", () => {
    const r = parseAppleCodes("﻿Offer Code\r\nabcd1234\r\nABCD1234\r\nEFGH5678,extra\r\n\r\n");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.codes).toEqual(["ABCD1234", "EFGH5678"]);
      expect(r.duplicates).toBe(1);
    }
  });

  it("fails above 2% invalid rows and reports line numbers", () => {
    const lines = Array.from({ length: 50 }, (_, i) => `CODE${String(i).padStart(4, "0")}`);
    lines.push("bad code!", "x");
    const r = parseAppleCodes(lines.join("\n"));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe("too_many_invalid");
      expect(r.invalidLines).toEqual([51, 52]);
    }
  });

  it("rejects empty files and more than 50k codes", () => {
    expect(parseAppleCodes("\n\n").ok).toBe(false);
    const many = Array.from({ length: 50_001 }, (_, i) => `C${String(i).padStart(7, "0")}`).join("\n");
    const r = parseAppleCodes(many);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("too_many");
  });
});

describe("parseAppleCodes header detection", () => {
  it("counts a malformed first code as invalid instead of dropping it as a header", () => {
    const lines = ["AB!", ...Array.from({ length: 60 }, (_, i) => `CODE${String(i).padStart(4, "0")}`)];
    const r = parseAppleCodes(lines.join("\n"));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.invalid).toBe(1);
      expect(r.invalidLines).toEqual([1]);
      expect(r.codes).toHaveLength(60);
    }
  });
  it("still skips real headers", () => {
    for (const h of ["code", "Codes", "offer_code", "Offer Code", "קוד", "קוד הטבה"]) {
      const r = parseAppleCodes(`${h}\nABCD1234\n`);
      expect(r.ok && r.invalid === 0 && r.codes.length === 1, h).toBe(true);
    }
  });
});

describe("toCsv", () => {
  it("neutralizes formulas and quotes", () => {
    const csv = toCsv([["=1+1", "+x", "-y", "@z", "a,b", 'say "hi"', "ok"]]);
    expect(csv).toBe("﻿'=1+1,'+x,'-y,'@z,\"a,b\",\"say \"\"hi\"\"\",ok\r\n");
  });
});
