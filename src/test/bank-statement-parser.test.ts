import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  inspectStatement,
  parseStatement,
  STATEMENT_CSV_TEMPLATE,
  STATEMENT_LIMITS,
} from "../lib/banking/statement-parser";
import type { ParseConfig } from "../lib/banking/statement-parser";
const bytes = (s: string) => new TextEncoder().encode(s);
const config: ParseConfig = {
  mapping: { bank_ref: 0, occurred_at: 1, amount: 2, direction: 3 },
};
const parse = (s: string, c: ParseConfig = config) => parseStatement(bytes(s), "bank.csv", c);
function workbook(): Uint8Array {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["unused"]]), "First");
  const sheet = XLSX.utils.aoa_to_sheet([
    ["title"],
    ["ref", "date", "amount", "direction"],
    ["000012345678901234567890", "2026-03-14", "12345678901234567890.12", "in"],
  ]);
  sheet["E3"] = { t: "n", v: 123, z: "000000" };
  sheet["!ref"] = "A1:E3";
  XLSX.utils.book_append_sheet(book, sheet, "الحركات");
  return XLSX.write(book, { type: "array", bookType: "xlsx" }) as Uint8Array;
}
describe("pure bank statement parser", () => {
  it("inspects workbook and selects sheet and physical header/data rows", () => {
    const b = workbook(),
      inspect = inspectStatement(b, "bank.xlsx", { header_row: 2 });
    expect(inspect.sheets.map((s) => s.name)).toEqual(["First", "الحركات"]);
    expect(inspect.sheets[1]?.headers[0]).toBe("ref");
    expect(Array.from(inspect.hash_ready_bytes)).toEqual(Array.from(new Uint8Array(b)));
    const r = parseStatement(b, "bank.xlsx", {
      ...config,
      sheet: "الحركات",
      header_row: 2,
      data_start_row: 3,
      mapping: { ...config.mapping, payer_account: 4 },
    });
    expect(r.rejected).toEqual([]);
    expect(r.rows[0]).toMatchObject({
      row_no: 3,
      normalized: {
        bank_ref: "000012345678901234567890",
        amount: "12345678901234567890.12",
        payer_account: "000123",
      },
    });
    expect(() => parseStatement(b, "bank.xlsx", { ...config, sheet: "missing" })).toThrow(/الورقة/);
  });
  it("preserves long identifiers, zeros, quoted commas and exact Arabic decimal text", () => {
    const r = parse(
      '\uFEFFمرجع,تاريخ,مبلغ,نوع\r\n00000012345678901234567890,٢٠٢٦-٠٣-١٤,"١٬٢٣٤٫٥٠",وارد',
    );
    expect(r.rejected).toEqual([]);
    expect(r.rows[0]?.normalized).toMatchObject({
      bank_ref: "00000012345678901234567890",
      occurred_at: "2026-03-14",
      amount: "1234.50",
      direction: "in",
    });
    expect(
      parse("ref,date,amount,dir\n001,2026-03-14,99999999999999999999999.99,out").rows[0]
        ?.normalized?.amount,
    ).toBe("99999999999999999999999.99");
  });
  it("decodes UTF16 in both byte orders and explicit encoding", () => {
    const text = "ref,date,amount,dir\n001,2026-03-14,10,in";
    for (const big of [false, true]) {
      const b = new Uint8Array(2 + text.length * 2);
      b.set(big ? [254, 255] : [255, 254]);
      const view = new DataView(b.buffer);
      [...text].forEach((c, i) => view.setUint16(2 + i * 2, c.charCodeAt(0), !big));
      expect(parseStatement(b, "b.csv", config).rejected).toEqual([]);
      expect(
        parseStatement(b.subarray(2), "b.csv", {
          ...config,
          encoding: big ? "utf-16be" : "utf-16le",
        }).rows[0]?.normalized?.bank_ref,
      ).toBe("001");
    }
  });
  it("handles delimiters, decimal comma, escaped quotes and embedded lines", () => {
    const r = parse(
      'ref;date;amount;dir;description\n001;2026-03-14;1.234,56;in;"say ""hi""\nagain"',
      {
        ...config,
        delimiter: ";",
        decimal_separator: ",",
        mapping: { ...config.mapping, description: 4 },
      },
    );
    expect(r.rows[0]?.normalized).toMatchObject({
      amount: "1234.56",
      description: 'say "hi"\nagain',
    });
    expect(() => parse('a,b\n"unclosed')).toThrow(/اقتباس/);
  });
  it("rejects scientific references and summary rows with physical row numbers", () => {
    const r = parse(
      "ref,date,amount,dir\n1.23E+19,2026-03-14,10,in\nTotal,,10,\nOpening balance,,20,\nالرصيد الختامي,,30,",
    );
    expect(r.rejected.map((x) => x.row_no)).toEqual([2, 3, 4, 5]);
    expect(r.rows[0]?.errors[0]?.code).toBe("scientific");
    expect(r.rows.every((x) => x.normalized === null)).toBe(true);
  });
  it("uses credit/debit without arithmetic, validates conflicts and special directions", () => {
    const c: ParseConfig = { mapping: { credit: 0, debit: 1, direction: 2 } };
    const r = parse(
      "credit,debit,direction\n10,,دائن\n,20,مدين\n30,,عكس\n,40,مرتجع\n10,20,\n10,,out\n0,0,",
      c,
    );
    expect(r.rows.slice(0, 4).map((x) => x.normalized?.direction)).toEqual([
      "in",
      "out",
      "reversal",
      "return",
    ]);
    expect(r.rejected.map((x) => x.row_no)).toEqual([6, 7, 8]);
    expect(parse("r,d,a,t\n1,2026-03-14,-12.30,").rows[0]?.normalized).toMatchObject({
      amount: "12.30",
      direction: "out",
    });
    expect(parse("r,d,a,t\n1,2026-03-14,-12.30,in").rejected).toHaveLength(1);
  });
  it("rejects ambiguous/invalid dates and honors explicit orders", () => {
    expect(
      parse("r,d,a,t\n1,03/04/2026,1,in").rejected[0]?.errors.some((e) =>
        e.message.includes("ملتبس"),
      ),
    ).toBe(true);
    for (const [format, result] of [
      ["DMY", "2026-04-03"],
      ["MDY", "2026-03-04"],
    ] as const) {
      expect(
        parse("r,d,a,t\n1,03/04/2026,1,in", { ...config, date_format: format }).rows[0]?.normalized
          ?.occurred_at,
      ).toBe(result);
    }
    expect(parse("r,d,a,t\n1,2025-02-29,1,in").rejected).toHaveLength(1);
    expect(parse("r,d,a,t\n1,2024-02-29,1,in").rejected).toHaveLength(0);
  });
  it("never promotes CSV formula injection or links to normalized values", () => {
    for (const value of [
      "=1+1",
      "@SUM(A1)",
      "+cmd",
      "-cmd",
      "https://evil.invalid",
      "javascript:alert(1)",
    ]) {
      const r = parse(`r,d,a,t\n${value},2026-03-14,1,in`);
      expect(r.rejected[0]).toMatchObject({
        raw: [value, "2026-03-14", "1", "in"],
        normalized: null,
      });
    }
  });
  it("rejects XLSX formula cached values and hyperlink cells", () => {
    for (const extra of [{ f: "1+1" }, { l: { Target: "https://evil.invalid" } }]) {
      const book = XLSX.utils.book_new(),
        sheet = XLSX.utils.aoa_to_sheet([["amount"], [2]]);
      sheet["A2"] = { t: "n", v: 2, ...extra };
      XLSX.utils.book_append_sheet(book, sheet, "S");
      const r = parseStatement(XLSX.write(book, { type: "array", bookType: "xlsx" }), "b.xlsx", {
        mapping: { amount: 0 },
      });
      expect(r.rejected[0]?.errors.some((e) => e.code === "unsafe")).toBe(true);
    }
  });
  it("rejects wrong types, broken ZIP, binary CSV, size and grid overflows", () => {
    expect(() => inspectStatement(bytes("abc"), "b.pdf")).toThrow(/فقط/);
    expect(() => inspectStatement(bytes("abc"), "b.xlsx")).toThrow(/توقيع/);
    expect(() => inspectStatement(new Uint8Array([80, 75, 3, 4]), "b.xlsx")).toThrow(/تالف/);
    expect(() => inspectStatement(new Uint8Array([0, 1, 2]), "b.csv")).toThrow();
    expect(() => inspectStatement(workbook(), "b.csv")).toThrow(/يطابق/);
    expect(() => inspectStatement(new Uint8Array(STATEMENT_LIMITS.bytes + 1), "b.csv")).toThrow(
      /5/,
    );
    expect(() => inspectStatement(bytes("a\n".repeat(5001)), "b.csv")).toThrow(/5000/);
    expect(() => inspectStatement(bytes(Array(61).fill("a").join(",")), "b.csv")).toThrow(/60/);
    expect(inspectStatement(bytes("a\n".repeat(5000)), "b.csv").sheets[0]?.row_count).toBe(5000);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      { A1: { t: "s", v: "a" }, A5001: { t: "s", v: "a" }, "!ref": "A1:A5001" },
      "S",
    );
    expect(() =>
      inspectStatement(XLSX.write(book, { type: "array", bookType: "xlsx" }), "b.xlsx"),
    ).toThrow(/5000/);
  });
  it("validates mappings, decimal grouping, missing amounts and template", () => {
    expect(() => parse("a,b\n1,2", { mapping: { amount: 0, credit: 1 } })).toThrow(/اختر/);
    expect(() => parse("a,b\n1,2", { mapping: { amount: 2 } })).toThrow(/ربط/);
    expect(parse('r,d,a,t\n1,2026-03-14,"12,34",in').rejected).toHaveLength(1);
    expect(parse("r,d,a,t\n1,2026-03-14,0,in").rejected).toHaveLength(1);
    expect(
      inspectStatement(bytes(STATEMENT_CSV_TEMPLATE), "template.csv").sheets[0]?.headers,
    ).toContain("bank_ref");
  });
});
