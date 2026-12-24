import { describe, expect, it } from "vitest";
import { ReportRequestFence, settlementExportRows } from "../lib/banking/report-scope";

describe("bank report data isolation", () => {
  it("rejects an old response after changing the selected scope", () => {
    const fence = new ReportRequestFence();
    const old = fence.begin();
    fence.invalidate();
    expect(fence.current(old)).toBe(false);
  });
  it("accepts only the latest refresh and cannot revive a failed prior response", () => {
    const fence = new ReportRequestFence();
    const old = fence.begin();
    const latest = fence.begin();
    expect(fence.current(old)).toBe(false);
    expect(fence.current(latest)).toBe(true);
  });
  it("exports structured values without internal notes, account identifiers or proof paths", () => {
    const rows = settlementExportRows(
      [
        {
          bank_ref: "=1+1",
          kind: "difference",
          amount: 100,
          collected: 40,
          special_note: "PRIVATE-NOTE",
          account_number: "RAW-ACCOUNT",
          storage_path: "PRIVATE-PROOF",
        },
      ],
      { difference: "فرق مبلغ" },
    );
    expect(rows).toEqual([["=1+1", "فرق مبلغ", 100, 40]]);
    expect(JSON.stringify(rows)).not.toMatch(/PRIVATE|RAW-ACCOUNT/);
  });
});
