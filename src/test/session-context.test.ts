import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
import { setActiveContext } from "@/lib/session-context";

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
});
it("keeps an explicit NULL school for the central capacity", async () => {
  await setActiveContext("org_owner", null);
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("set_active_context", {
    _role: "org_owner",
    _school: null,
  });
});
it("preserves the selected school and returns SQL authorization errors", async () => {
  const error = { message: "scope denied" };
  mocks.rpc.mockResolvedValue({ data: null, error });
  expect(await setActiveContext("teacher", "school-a")).toEqual({ data: null, error });
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("set_active_context", {
    _role: "teacher",
    _school: "school-a",
  });
});
