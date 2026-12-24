import { describe, expect, it } from "vitest";
import { classifyReferenceRows, type SyncStat } from "@/lib/wafeq.server";
import { syncSummary, syncTotals } from "@/lib/wafeq-sync-stats";

const fresh = (): SyncStat => ({
  new: 0,
  updated: 0,
  unchanged: 0,
  removed: 0,
  failed: 0,
});
describe("Wafeq reference sync counts", () => {
  it("counts a newly added account (e.g. 417) as new, an edited one as updated, the rest unchanged", () => {
    const stat = fresh();
    classifyReferenceRows(
      [
        {
          id: "acc_417",
          account_code: "417",
          modified_ts: "2026-12-14T10:02:21.037Z",
        },
        { id: "acc_411", modified_ts: "2026-12-14T10:05:00Z" },
        { id: "acc_412", modified_ts: "2026-10-02T13:49:56.473Z" },
      ],
      {
        acc_411: { m: "2026-10-02T13:49:56.473+00:00", r: false },
        acc_412: { m: "2026-10-02T13:49:56.473+00:00", r: false },
      },
      stat,
    );
    expect(stat).toMatchObject({ new: 1, updated: 1, unchanged: 1 });
  });
  it("counts a reference that reappears after being removed from Wafeq as updated", () => {
    const stat = fresh();
    classifyReferenceRows([{ id: "br_1" }], { br_1: { m: null, r: true } }, stat);
    expect(stat.updated).toBe(1);
  });
  it("detects a content edit even when the provider modified timestamp is unchanged", () => {
    const stat = fresh();
    const before = {
      id: "acc_417",
      name: "Old",
      modified_ts: "2026-12-14T10:02:21.037Z",
    };
    classifyReferenceRows(
      [{ ...before, name: "New" }],
      { acc_417: { m: before.modified_ts, r: false, p: before } },
      stat,
    );
    expect(stat.updated).toBe(1);
  });
  it("summarises totals and names the failing list with its reason", () => {
    const stats = {
      accounts: { new: 2, updated: 0, unchanged: 76, removed: 1, failed: 0 },
      tax_rates: {
        new: 0,
        updated: 0,
        unchanged: 0,
        removed: 0,
        failed: 1,
        reason: "انتهى تصريح القراءة",
      },
    };
    expect(syncTotals(stats)).toEqual({
      new: 2,
      updated: 0,
      unchanged: 76,
      removed: 1,
      failed: 1,
    });
    expect(syncSummary(stats)).toContain("الضرائب: انتهى تصريح القراءة");
  });
});
it("returns exact new/updated IDs for persisted-run diagnostics without payloads or unchanged documents", () => {
  const stat = fresh(),
    changes = classifyReferenceRows(
      [
        { id: "new-invoice", contact: "private", amount: 115 },
        { id: "updated-invoice", modified_ts: "2026-12-17T08:00:00Z" },
        { id: "unchanged-invoice" },
      ],
      {
        "updated-invoice": { m: null, r: false },
        "unchanged-invoice": { m: null, r: false },
      },
      stat,
    );
  expect(changes).toEqual([
    { id: "new-invoice", change: "new" },
    { id: "updated-invoice", change: "updated" },
  ]);
  expect(JSON.stringify(changes)).not.toContain("private");
  expect(stat).toMatchObject({ new: 1, updated: 1, unchanged: 1 });
});
