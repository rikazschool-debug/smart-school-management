import { describe, expect, it } from "vitest";
import {
  disbDisplayStatus,
  disbMatchesSearch,
  disbSelectedRows,
  disbToggleAll,
  loadDisbRows,
} from "@/components/procurement/disb-model";
import { fmtPrint } from "@/components/procurement/shared";

describe("payment request tracking pools", () => {
  const own = { id: "staff-request", created_at: "2026-12-05T18:00:00Z" };
  const reviewable = {
    id: "reviewable-request",
    created_at: "2026-12-04T18:00:00Z",
  };

  it("keeps staff's own request when the review pool is empty despite procurement view access", async () => {
    expect(await loadDisbRows(false, async (mine) => (mine ? [own] : []))).toEqual([own]);
  });

  it("preserves reviewer records and includes own records exactly once, newest first", async () => {
    expect(await loadDisbRows(false, async (mine) => (mine ? [own] : [reviewable, own]))).toEqual([
      own,
      reviewable,
    ]);
  });

  it("never queries the review pool in own-only mode", async () => {
    const calls: boolean[] = [];
    expect(
      await loadDisbRows(true, async (mine) => {
        calls.push(mine);
        return mine ? [own] : [reviewable];
      }),
    ).toEqual([own]);
    expect(calls).toEqual([true]);
  });

  it("surfaces read errors instead of silently displaying a partial list", async () => {
    await expect(
      loadDisbRows(false, async (mine) => {
        if (mine) throw new Error("read denied");
        return [reviewable];
      }),
    ).rejects.toThrow("read denied");
  });
});

describe("printed payment-request dates", () => {
  it("writes one direction-neutral string so an RTL paragraph cannot put the time before the date", () => {
    const s = fmtPrint("2026-12-05T10:16:00.000Z");
    expect(s).toBe("2026-12-05 13:16");
    expect(s).not.toMatch(/[٠-٩]/);
  });

  it("keeps a missing date as a dash", () => {
    expect(fmtPrint(null)).toBe("—");
    expect(fmtPrint(undefined)).toBe("—");
  });
});

describe("payment request presentation status", () => {
  it("shows a running request as not approved when every active line is rejected", () => {
    expect(disbDisplayStatus({ status: "running", active_lines: 2, rejected: 2 })).toBe("rejected");
  });

  it("keeps a request running while any active line is pending or approved", () => {
    expect(disbDisplayStatus({ status: "running", active_lines: 2, rejected: 1 })).toBe("running");
  });

  it("does not replace final or cancelled request statuses", () => {
    expect(disbDisplayStatus({ status: "approved", active_lines: 1, rejected: 1 })).toBe(
      "approved",
    );
    expect(disbDisplayStatus({ status: "cancelled", active_lines: 1, rejected: 1 })).toBe(
      "cancelled",
    );
  });
});

describe("payment request list search", () => {
  it("finds a request by its line description", () => {
    expect(
      disbMatchesSearch({ ref: "DR-2026-0003", descriptions: "صيانة مكيفات الفصل" }, "صيانة"),
    ).toBe(true);
  });

  it("still finds by request number, case-insensitive", () => {
    expect(
      disbMatchesSearch({ ref: "DR-2026-0003", descriptions: "صيانة مكيفات الفصل" }, "dr-2026"),
    ).toBe(true);
  });

  it("does not match an unrelated term", () => {
    expect(
      disbMatchesSearch({ ref: "DR-2026-0003", descriptions: "صيانة مكيفات الفصل" }, "نقل"),
    ).toBe(false);
  });

  it("an empty term keeps every request", () => {
    expect(disbMatchesSearch({ ref: "DR-2026-0003", descriptions: "صيانة" }, "  ")).toBe(true);
  });
});

describe("payment request bulk selection", () => {
  const rows = [
    { id: "a", ref: "DR-1" },
    { id: "b", ref: "DR-2" },
    { id: "c", ref: "DR-3" },
  ];

  it("exports exactly the selected visible requests, never a stale hidden ID", () => {
    expect(disbSelectedRows(rows, new Set(["a", "c", "removed"])).map((r) => r.ref)).toEqual([
      "DR-1",
      "DR-3",
    ]);
  });

  it("selects every visible request with one action", () => {
    expect([...disbToggleAll(rows, new Set(["a"]))].sort()).toEqual(["a", "b", "c"]);
  });

  it("deselects all visible requests without touching a hidden selection", () => {
    expect([...disbToggleAll(rows, new Set(["a", "b", "c", "hidden"]))].sort()).toEqual(["hidden"]);
  });
});
