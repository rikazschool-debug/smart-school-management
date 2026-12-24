import { describe, expect, it } from "vitest";
import { pcTitle } from "@/lib/ops-staff";
describe("procurement display title", () => {
  it("officer who can create purchases", () =>
    expect(pcTitle({ view: "own", create: "own" })).toBe("مسؤول المشتريات"));
  it("accountant with view+export only", () =>
    expect(pcTitle({ view: "org", export: "org", create: null })).toBe("محاسب"));
  it("approver without create", () =>
    expect(pcTitle({ view: "branch", approve: "branch" })).toBe("معتمد مالي"));
});
