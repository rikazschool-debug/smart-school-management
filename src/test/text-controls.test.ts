import { describe, expect, it } from "vitest";
import { hasC0Control, hasSpreadsheetFormulaPrefix } from "@/lib/text-controls";

describe("text control validation keeps the original security boundaries", () => {
  it("rejects every C0 control in strict fields", () => {
    for (let code = 0; code < 32; code++) {
      expect(hasC0Control(`a${String.fromCharCode(code)}b`)).toBe(true);
    }
    expect(hasC0Control("مدرسة QA / 123")).toBe(false);
    expect(hasC0Control(String.fromCharCode(127))).toBe(false);
  });
  it("allows only tab, LF and CR in statement text", () => {
    for (let code = 0; code < 32; code++) {
      expect(hasC0Control(String.fromCharCode(code), true)).toBe(![9, 10, 13].includes(code));
    }
  });
  it("retains spreadsheet formula detection after invisible prefixes", () => {
    for (const prefix of [
      "",
      " ",
      "\t",
      "\r\n",
      String.fromCharCode(0),
      String.fromCharCode(127),
      "\uFEFF",
    ]) {
      for (const formula of ["=1+1", "+cmd", "-1", "@SUM(A1)"]) {
        expect(hasSpreadsheetFormulaPrefix(prefix + formula)).toBe(true);
      }
    }
    for (const value of ["", "school", "مدرسة", "2026-12-23", "x=1"]) {
      expect(hasSpreadsheetFormulaPrefix(value)).toBe(false);
    }
  });
});
