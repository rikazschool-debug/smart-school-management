import { describe, expect, it } from "vitest";
import { disbDisplayStatus } from "@/components/procurement/disb-model";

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
