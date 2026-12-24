import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WafeqPhase1Workspace } from "@/components/integrations/wafeq-phase1";

const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  monitor: vi.fn(),
  unapproved: vi.fn(),
  editor: vi.fn(() => null),
}));
vi.mock("@/lib/connection-test-policy", async (original) => ({
  ...(await original<typeof import("@/lib/connection-test-policy")>()),
  isConnectionTestClient: () => false,
  isProductionPaymentClient: () => true,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useSearch: () => ({ wf_connection: "local", wf_tab: "logs" }),
  useBlocker: () => ({ status: "idle" }),
  useNavigate: () => m.unapproved,
  Link: () => null,
}));
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => (fn === m.monitor ? m.monitor : m.unapproved),
}));
vi.mock("@/lib/wafeq.functions", async (original) => ({
  ...(await original<typeof import("@/lib/wafeq.functions")>()),
  getWafeqSyncMonitor: m.monitor,
}));
vi.mock("@/components/integrations/shared", async (original) => ({
  ...(await original<typeof import("@/components/integrations/shared")>()),
  rpc: m.rpc,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <WafeqPhase1Workspace orgId="org" initialMethod="api_key" renderSettings={m.editor} />
    </QueryClientProvider>,
  );
}
it("production technical view uses authorized local Wafeq status and audit only", async () => {
  m.rpc.mockImplementation(async (name: string) =>
    name === "wf_overview"
      ? {
          schools: [],
          connections: [
            {
              id: "local",
              name: "عرض محلي",
              status: "disconnected",
              environment: "live",
              financial_posting_enabled: false,
            },
          ],
        }
      : [{ action: "اختبار السجل", created_at: "2026-12-20T11:00:00Z" }],
  );
  m.monitor.mockResolvedValue({ runs: [] });
  show();
  expect(await screen.findByText(/اختبار السجل/)).toBeVisible();
  expect(screen.getByText("مغلق")).toBeVisible();
  expect(m.rpc.mock.calls.map((c) => c[0])).toEqual(["wf_overview", "wf_audit_list"]);
  expect(m.rpc).toHaveBeenCalledWith("wf_audit_list", { _org: "org", _connection: "local" });
  expect(m.monitor).toHaveBeenCalledExactlyOnceWith({
    data: { orgId: "org", connectionId: "local" },
  });
  expect(m.editor).not.toHaveBeenCalled();
  expect(m.unapproved).not.toHaveBeenCalled();
});
it("does not substitute another connection or load its log for an unknown id", async () => {
  m.rpc.mockResolvedValue({ schools: [], connections: [{ id: "elsewhere", name: "other" }] });
  show();
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(m.rpc).toHaveBeenCalledExactlyOnceWith("wf_overview", { _org: "org" });
  expect(m.monitor).not.toHaveBeenCalled();
  expect(m.editor).not.toHaveBeenCalled();
  expect(m.unapproved).not.toHaveBeenCalled();
});
