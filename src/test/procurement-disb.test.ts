import { describe, expect, it } from "vitest";
import { disbDisplayStatus, disbMatchesSearch } from "@/components/procurement/disb-model";

describe("payment request presentation status", () => {
  it("shows a running request as not approved when every active line is rejected", () => {
    expect(disbDisplayStatus({ status: "running", active_lines: 2, rejected: 2 })).toBe("rejected");
  });

  it("keeps a request running while any active line is pending or approved", () => {
    expect(disbDisplayStatus({ status: "running", active_lines: 2, rejected: 1 })).toBe("running");
  });

  it("does not replace final or cancelled request statuses", () => {
    expect(disbDisplayStatus({ status: "approved", active_lines: 1, rejected: 1 })).toBe("approved");
    expect(disbDisplayStatus({ status: "cancelled", active_lines: 1, rejected: 1 })).toBe("cancelled");
  });
});

describe("payment request list search", () => {
  it("finds a request by its line description", () => {
    expect(disbMatchesSearch({ ref: "DR-2026-0003", descriptions: "صيانة مكيفات الفصل" }, "صيانة")).toBe(true);
  });

  it("still finds by request number, case-insensitive", () => {
    expect(disbMatchesSearch({ ref: "DR-2026-0003", descriptions: "صيانة مكيفات الفصل" }, "dr-2026")).toBe(true);
  });

  it("does not match an unrelated term", () => {
    expect(disbMatchesSearch({ ref: "DR-2026-0003", descriptions: "صيانة مكيفات الفصل" }, "نقل")).toBe(false);
  });

  it("an empty term keeps every request", () => {
    expect(disbMatchesSearch({ ref: "DR-2026-0003", descriptions: "صيانة" }, "  ")).toBe(true);
  });
});
