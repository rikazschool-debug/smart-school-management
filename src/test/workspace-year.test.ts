import { describe, expect, it } from "vitest";
import { resolveWorkspaceYear, type WorkspaceYear } from "@/lib/workspace-year-model";

const current: WorkspaceYear = { id: "current-a", name: "2026", status: "current", is_current: true, start_date: "2026-08-01", end_date: "2027-06-30" };
const preparing: WorkspaceYear = { ...current, id: "preparing-a", name: "2027", status: "preparing", is_current: false };

describe("school academic year selection", () => {
  it("opens the approved current year, not the newest preparation year", () => {
    expect(resolveWorkspaceYear([preparing, current])?.id).toBe("current-a");
  });
  it("retains the explicitly selected empty preparation year", () => {
    expect(resolveWorkspaceYear([preparing, current], "preparing-a")?.id).toBe("preparing-a");
  });
  it("never replaces a revoked year with the current year", () => {
    expect(resolveWorkspaceYear([current], "closed-a")).toBeNull();
  });
  it("does not reuse a school A selection in school B", () => {
    expect(resolveWorkspaceYear([{ ...current, id: "current-b" }], "current-a")).toBeNull();
  });
  it("a school without an approved current year has no implicit fallback", () => {
    expect(resolveWorkspaceYear([preparing])).toBeNull();
  });
  it("supports switching to a distinct year and back", () => {
    expect(["current-a", "preparing-a", "current-a"].map((id) => resolveWorkspaceYear([current, preparing], id)?.id)).toEqual(["current-a", "preparing-a", "current-a"]);
  });
});