import { describe, expect, it } from "vitest";
import {
  classificationLabel,
  collectPages,
  csvCell,
  serializeFilters,
  toCsv,
  totals,
} from "../components/banking/reconciliation-model";
describe("bank reconciliation model", () => {
  it("totals exact decimal values by currency and separates reversals and returns", () => {
    expect(
      totals([
        { currency: "SAR", direction: "in", amount: "0.10" },
        { currency: "SAR", direction: "in", amount: "0.20" },
        { currency: "SAR", direction: "out", amount: "1" },
        { currency: "SAR", direction: "reversal", amount: "2" },
        { currency: "SAR", direction: "return", amount: "3" },
        { currency: "USD", direction: "in", amount: "7.55" },
      ]),
    ).toEqual({
      SAR: {
        incoming: "0.30",
        outgoing: "1.00",
        reversed_returned: "5.00",
        count: 5,
      },
      USD: {
        incoming: "7.55",
        outgoing: "0.00",
        reversed_returned: "0.00",
        count: 1,
      },
    });
    expect(() => totals([{ currency: "SAR", direction: "in", amount: "NaN" }])).toThrow();
  });
  it("serializes explicit filters, never academic years or unknown keys", () => {
    expect(
      serializeFilters({
        bank: " b ",
        account: "a",
        from: "2026-01-01",
        to: "2026-02-01",
        q: " 42 ",
        source: "xlsx",
        status: "received",
        direction: "in",
        year_id: "hidden",
        academic_year: "hidden",
      } as never),
    ).toEqual({
      bank: "b",
      account: "a",
      from: "2026-01-01",
      to: "2026-02-01",
      q: "42",
      source: "xlsx",
      status: "received",
      direction: "in",
      page: 1,
      page_size: 25,
      sort: "received_at",
      order: "desc",
    });
    expect(() => serializeFilters({ from: "2026-02-01", to: "2026-01-01" })).toThrow();
  });
  it("whitelists ordering and clamps pagination", () => {
    expect(
      serializeFilters({
        page: -4,
        page_size: 500,
        sort: "amount;drop",
        order: "DESC NULLS FIRST",
        direction: "bad",
      }),
    ).toEqual({ page: 1, page_size: 100, sort: "received_at", order: "desc" });
    expect(
      serializeFilters({
        page: 2.8,
        page_size: 0,
        sort: "amount",
        order: "asc",
      }),
    ).toMatchObject({ page: 2, page_size: 1, sort: "amount", order: "asc" });
  });
  it.each(["=1+1", "+SUM(A1)", "-1+2", "@SUM(A1)", " \t=1", "\r=1", "\nvalue", "\ufeff=1"])(
    "guards spreadsheet formula %j",
    (value) => expect(csvCell(value)).toMatch(/^"'/),
  );
  it("quotes CSV correctly", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(
      toCsv([
        ["اسم", "مرجع"],
        ["طالب", "=1"],
      ]),
    ).toContain('"\'=1"');
  });
  it("labels every preview classification without treating unknown as new", () => {
    expect(["new", "duplicate", "possible", "review", "invalid"].map(classificationLabel)).toEqual([
      "حركة جديدة صالحة",
      "مكررة مؤكدة",
      "تكرار محتمل",
      "تحتاج مراجعة",
      "سجل غير صالح",
    ]);
    expect(classificationLabel("x")).toBe("تصنيف غير معروف");
  });
  it("exports every server page with at most 100 rows", async () => {
    const calls: Record<string, string | number>[] = [];
    const result = await collectPages(
      async (f) => {
        calls.push(f);
        return {
          page: Number(f["page"]),
          page_size: 100,
          total: 101,
          rows: Array.from({ length: f["page"] === 1 ? 100 : 1 }, (_, i) => ({
            id: String((Number(f["page"]) - 1) * 100 + i),
          })),
        };
      },
      { q: "bank", page_size: 1000 },
    );
    expect(result).toHaveLength(101);
    expect(calls.map((x) => [x["page"], x["page_size"], x["q"]])).toEqual([
      [1, 100, "bank"],
      [2, 100, "bank"],
    ]);
  });
  it("refuses truncated, repeated or changing exports", async () => {
    await expect(
      collectPages(async () => ({ rows: [], total: 1, page: 1, page_size: 100 }), {}),
    ).rejects.toThrow();
    await expect(
      collectPages(
        async () => ({
          rows: [{ id: "same" }],
          total: 2,
          page: 1,
          page_size: 100,
        }),
        {},
      ),
    ).rejects.toThrow();
    await expect(
      collectPages(
        async (f) => ({
          rows: [{ id: String(f["page"]) }],
          total: f["page"] === 1 ? 2 : 3,
          page: Number(f["page"]),
          page_size: 100,
        }),
        {},
      ),
    ).rejects.toThrow();
  });
});
