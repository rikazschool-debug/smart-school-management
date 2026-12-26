import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { useWaScope } from "@/components/support/use-wa-scope";
import { waInboxRuntime } from "@/lib/wati-inbox-status.functions";
import { mockedServerHandler } from "./server-handler";

const state = vi.hoisted(() => ({
  user: { id: "first" },
  active: {
    orgId: "00000000-0000-4000-8000-000000000001",
    schoolId: "school1",
    role: "owner",
    key: "initial",
  },
}));
vi.mock("@/lib/session", () => ({ useSession: () => state }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (h: unknown) => h,
    };
    return builder;
  },
}));
const linked = state.active.orgId;
const unlinked = "00000000-0000-4000-8000-000000000002";
afterEach(() => vi.unstubAllEnvs());
describe("WATI inbox session and tenant boundary", () => {
  it("does not reuse one user's inbox when the user, tenant, school or role changes", () => {
    const client = new QueryClient();
    const hook = renderHook(() => useWaScope());
    const initial = structuredClone(state);
    try {
      client.setQueryData(["wa-convs", "", "", hook.result.current], ["visible"]);
      for (const patch of [
        { orgId: unlinked },
        { schoolId: "other" },
        { role: "staff" },
        { key: "new" },
      ]) {
        state.active = { ...initial.active, ...patch };
        hook.rerender();
        expect(client.getQueryData(["wa-convs", "", "", hook.result.current])).toBeUndefined();
      }
      state.active = initial.active;
      state.user = { id: "second" };
      hook.rerender();
      expect(client.getQueryData(["wa-convs", "", "", hook.result.current])).toBeUndefined();
    } finally {
      Object.assign(state, initial);
      hook.unmount();
      client.clear();
    }
  });
  it("requires both the configured org and the caller's RPC permission", async () => {
    vi.stubEnv("WATI_INBOX_ENABLED", "true");
    vi.stubEnv("WATI_INBOX_ORG_ID", linked);
    vi.stubEnv("WATI_INBOX_NOT_BEFORE", "2026-01-01T00:00:00Z");
    const rpc = vi.fn().mockResolvedValue({ data: true });
    const check = (orgId: string | null) =>
      mockedServerHandler(waInboxRuntime)({
        data: { orgId },
        context: { supabase: { rpc } },
      });
    expect((await check(null)).enabled).toBe(false);
    expect((await check(unlinked)).enabled).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect((await check(linked)).enabled).toBe(true);
    expect(rpc).toHaveBeenCalledWith("wa_org_ok", { _org: linked });
    rpc.mockResolvedValue({ data: false });
    await expect(check(linked)).rejects.toThrow();
  });
});
