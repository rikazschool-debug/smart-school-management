import { describe, expect, it } from "vitest";
import {
  accountingDifferences,
  collectAccountingPages,
  normalizeAccountingDocument,
  normalizeDecimal,
  sameAccountingDocument,
} from "@/lib/wafeq/accounting-normalize";

describe("Wafeq accounting normalization", () => {
  it("normalizes exact decimal formatting without binary arithmetic", () => {
    expect(normalizeDecimal("001.2300")).toBe("1.23");
    expect(normalizeDecimal("1e-3")).toBe("0.001");
    expect(normalizeDecimal("-0.000")).toBe("0");
    expect(normalizeDecimal("١٢٫٥٠")).toBe("12.5");
    expect(normalizeDecimal("9007199254740993.01")).toBe("9007199254740993.01");
    expect(() => normalizeDecimal("1,200")).toThrow("invalid_decimal");
  });

  it("matches expanded contacts, accounts, tax rates and cost centers by official ID", () => {
    expect(
      sameAccountingDocument(
        {
          contact: "contact_1",
          currency: "sar",
          amount: "100.00",
          line_items: [
            {
              account: "acc_1",
              quantity: 2,
              unit_amount: "50.0",
              tax_rate: "tax_1",
              cost_center: "cc_1",
            },
          ],
        },
        {
          contact: { id: "contact_1", name: "Different display name" },
          currency: "SAR",
          amount: 100,
          line_items: [
            {
              id: "line_9",
              account: { id: "acc_1" },
              quantity: "2.00",
              unit_amount: 50,
              tax_rate: { id: "tax_1" },
              cost_center: { id: "cc_1" },
            },
          ],
          modified_ts: "2026-12-13T00:00:00Z",
        },
      ),
    ).toBe(true);
  });

  it("compares line items independent of response order but preserves duplicates", () => {
    const expected = {
      line_items: [
        { description: "B", amount: "2" },
        { description: "A", amount: "1" },
      ],
    };
    expect(
      sameAccountingDocument(expected, {
        line_items: [
          { amount: 1, description: "A" },
          { amount: 2, description: "B" },
        ],
      }),
    ).toBe(true);
    expect(
      sameAccountingDocument(expected, {
        line_items: [{ amount: 1, description: "A" }],
      }),
    ).toBe(false);
  });

  it("normalizes payment allocations, corrective links and prepayments", () => {
    const expected = {
      contact: "cus_1",
      amount: "115.0",
      currency: "SAR",
      invoice_payments: [{ invoice: "inv_2", amount: "100.00" }],
      credit_notes: [{ credit_note: "cn_1", amount: "15.000" }],
      prepayments: [{ prepayment_invoice: "inv_1", tax_rate: "tax_1", amount: "10.0" }],
    };
    const actual = {
      contact: { id: "cus_1" },
      amount: 115,
      currency: "sar",
      invoice_payments: [{ invoice: { id: "inv_2" }, amount: 100 }],
      credit_notes: [{ credit_note: { id: "cn_1" }, amount: 15 }],
      prepayments: [
        {
          prepayment_invoice: { id: "inv_1" },
          tax_rate: { id: "tax_1" },
          amount: 10,
        },
      ],
    };
    expect(accountingDifferences(expected, actual)).toEqual([]);
  });

  it("rejects accounting differences even when external IDs match", () => {
    expect(
      sameAccountingDocument(
        {
          external_id: "source-1",
          currency: "SAR",
          total: "100",
          status: "FINALIZED",
        },
        {
          external_id: "source-1",
          currency: "SAR",
          total: "100.01",
          status: "FINALIZED",
        },
      ),
    ).toBe(false);
  });

  it("reports the precise nested field that differs", () => {
    expect(
      accountingDifferences(
        { line_items: [{ account: "acc_1", amount: "5", tax_rate: "tax_1" }] },
        { line_items: [{ account: "acc_2", amount: "5", tax_rate: "tax_1" }] },
      ),
    ).toEqual(["line_items"]);
  });

  it("does not silently accept a different currency or tax treatment", () => {
    expect(
      sameAccountingDocument(
        { currency: "SAR", tax_amount_type: "TAX_INCLUSIVE" },
        { currency: "AED", tax_amount_type: "TAX_INCLUSIVE" },
      ),
    ).toBe(false);
    expect(
      sameAccountingDocument(
        { currency: "SAR", tax_amount_type: "TAX_INCLUSIVE" },
        { currency: "SAR", tax_amount_type: "TAX_EXCLUSIVE" },
      ),
    ).toBe(false);
  });

  it("ignores response-only fields but not expected official relationships", () => {
    const normalized = normalizeAccountingDocument({
      id: "inv_1",
      original_invoice: { id: "inv_0" },
      attachments: ["secret-url"],
      modified_ts: "now",
    });
    expect(normalized).toEqual({ id: "inv_1", original_invoice: "inv_0" });
  });

  it("collects every page with bounded memory and detects cycles", async () => {
    const pages = [
      { results: [1, 2], next: "https://provider.test/page/2" },
      { results: [3], next: null },
    ];
    const result = await collectAccountingPages({
      firstPage: async () => pages[0]!,
      nextPage: async () => pages[1]!,
      maxPages: 5,
      maxRows: 3,
    });
    expect(result).toEqual({ rows: [1, 2, 3], pages: 2, complete: true });
    await expect(
      collectAccountingPages({
        firstPage: async () => ({
          results: [1],
          next: "https://provider.test/page/2",
        }),
        nextPage: async () => ({
          results: [2],
          next: "https://provider.test/page/2",
        }),
        maxPages: 5,
        maxRows: 10,
      }),
    ).rejects.toThrow("accounting_search_page_cycle");
  });

  it("refuses incomplete searches at page and row bounds", async () => {
    await expect(
      collectAccountingPages({
        firstPage: async () => ({ results: [1, 2], next: null }),
        nextPage: async () => ({ results: [], next: null }),
        maxPages: 1,
        maxRows: 1,
      }),
    ).rejects.toThrow("accounting_search_row_limit");
    await expect(
      collectAccountingPages({
        firstPage: async () => ({
          results: [1],
          next: "https://provider.test/page/2",
        }),
        nextPage: async () => ({
          results: [2],
          next: "https://provider.test/page/3",
        }),
        maxPages: 1,
        maxRows: 10,
      }),
    ).rejects.toThrow("accounting_search_page_limit");
  });
});
