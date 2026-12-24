import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveSanadIdentity } from "../lib/sanad-access.server";

function client(owner: boolean, roles: string[] = [], broken = false) {
  const eq = vi.fn(() => q);
  const or = vi.fn(() => q);
  const q = {
    select: () => q,
    eq,
    or,
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve({
        data: roles.map((role) => ({ role })),
        error: broken ? { code: "network" } : null,
      }).then(resolve),
  };
  const rpc = vi.fn(async () => ({ data: owner, error: null }));
  return {
    db: { from: () => q, rpc } as unknown as SupabaseClient,
    eq,
    or,
    rpc,
  };
}
describe("Sanad authoritative entry", () => {
  it("allows the existing platform/organization authority without requiring a membership", async () => {
    const c = client(true);
    expect(await resolveSanadIdentity(c.db, "actor", "org", "school")).toMatchObject({
      roles: ["org_owner"],
    });
    expect(c.rpc).toHaveBeenCalledWith("is_org_owner", { _org: "org" });
  });
  it("never grants access to a nonmember based on a claimed role", async () => {
    await expect(resolveSanadIdentity(client(false).db, "actor", "org", "school")).rejects.toThrow(
      "لا تملك صلاحية",
    );
  });
  it("keeps normal members' real role and active organization/branch filters", async () => {
    const c = client(false, ["teacher"]);
    expect(await resolveSanadIdentity(c.db, "actor", "org", "school")).toMatchObject({
      roles: ["teacher"],
    });
    expect(c.eq.mock.calls).toContainEqual(["user_id", "actor"]);
    expect(c.eq.mock.calls).toContainEqual(["org_id", "org"]);
    expect(c.eq.mock.calls).toContainEqual(["is_active", true]);
    expect(c.or).toHaveBeenCalledWith("school_id.eq.school,school_id.is.null");
  });
  it("does not turn a failed membership read into denial or allow", async () => {
    await expect(
      resolveSanadIdentity(client(false, [], true).db, "actor", "org", null),
    ).rejects.toThrow("تعذر التحقق");
  });
  it("does not trust memberships when the authority check itself fails", async () => {
    const c = client(false, ["org_owner"]);
    c.rpc.mockResolvedValueOnce({
      data: false,
      error: { code: "network" },
    } as never);
    await expect(resolveSanadIdentity(c.db, "actor", "org", null)).rejects.toThrow("تعذر التحقق");
  });
});
