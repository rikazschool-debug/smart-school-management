import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const m = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: m.session } },
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
import {
  changedConnectionFilters,
  connectionPreferenceKey,
  financeDestination,
  financePanel,
  resolveWorkspaceConnection,
} from "@/components/integrations/wafeq-workspace-state";
import { useWafeqConnectionScope } from "@/components/integrations/wafeq-workspace-context";
import { WafeqFollowUp } from "@/components/integrations/wafeq-follow-up";
const connections = [
  {
    id: "verified",
    name: "اختبار",
    environment: "demo",
    status: "connected",
    last_test_ok: true,
    wafeq_organization_id: "org-demo",
  },
  { id: "pending", name: "test", status: "pending" },
];
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});
it("explicit authorized ID takes precedence over display preference and similar names", () => {
  expect(resolveWorkspaceConnection(connections, "pending", "verified").connection?.["id"]).toBe(
    "pending",
  );
  expect(resolveWorkspaceConnection(connections, undefined, undefined).connection?.["id"]).toBe(
    "verified",
  );
});
it("unavailable explicit and saved IDs never fall back to another connection", () => {
  expect(resolveWorkspaceConnection(connections, "missing", "verified")).toEqual({
    connection: undefined,
    unavailable: true,
  });
  expect(resolveWorkspaceConnection(connections, undefined, "revoked")).toEqual({
    connection: undefined,
    unavailable: true,
  });
});
it("multiple verified connections require a choice instead of selecting by name", () => {
  expect(
    resolveWorkspaceConnection([connections[0]!, { ...connections[0]!, id: "second" }]).connection,
  ).toBeUndefined();
});
it("changing connections removes school, student, operation and date filters", () => {
  expect(
    changedConnectionFilters(
      {
        wf_tab: "customers",
        wf_school: "old",
        wf_doc_student: "student",
        wf_from: "2026-12-19",
        wf_operation: "payment.create",
        wf_filter: "match:missing",
      },
      "new",
    ),
  ).toEqual({ wf_connection: "new", wf_tab: "customers" });
  expect(connectionPreferenceKey("a", "org")).not.toBe(connectionPreferenceKey("b", "org"));
  expect(connectionPreferenceKey("a", "org")).not.toBe(connectionPreferenceKey("a", "other"));
});
it("legacy finance links open their intended four-destination panel", () => {
  expect(financePanel("contacts")).toBe("customers");
  expect(financePanel("receipts")).toBe("payments");
  expect(financePanel("logs")).toBe("sync");
  expect(financeDestination(financePanel("services"))).toBe("setup");
  expect(financeDestination("audit")).toBe("operations");
});
function Scope({ explicit, org = "org" }: { explicit?: string; org?: string }) {
  const s = useWafeqConnectionScope(org, connections, explicit);
  return (
    <div>
      {s.loaded
        ? s.unavailable
          ? "unavailable"
          : String(s.connection?.["id"] ?? "choose")
        : "loading"}
    </div>
  );
}
it("hydrates the per-user/group preference without a provider write", async () => {
  m.session.mockResolvedValue({ data: { session: { user: { id: "user" } } } });
  localStorage.setItem(connectionPreferenceKey("user", "org"), "pending");
  render(<Scope />);
  expect(await screen.findByText("pending")).toBeVisible();
  expect(m.session).toHaveBeenCalledOnce();
});
it("explicit selection updates only the display preference and survives reopening", async () => {
  m.session.mockResolvedValue({ data: { session: { user: { id: "user" } } } });
  localStorage.setItem(connectionPreferenceKey("user", "org"), "pending");
  const view = render(<Scope explicit="verified" />);
  await waitFor(() =>
    expect(localStorage.getItem(connectionPreferenceKey("user", "org"))).toBe("verified"),
  );
  view.rerender(<Scope />);
  expect(await screen.findByText("verified")).toBeVisible();
});
it("a revoked preference displays an error rather than opening a different scope", async () => {
  m.session.mockResolvedValue({ data: { session: { user: { id: "user" } } } });
  localStorage.setItem(connectionPreferenceKey("user", "org"), "revoked");
  render(<Scope />);
  expect(await screen.findByText("unavailable")).toBeVisible();
  expect(localStorage.getItem(connectionPreferenceKey("user", "org"))).toBe("revoked");
});
it("actionable readiness uses the same list/count and sends school and missing-key to its panel", () => {
  const open = vi.fn();
  render(
    <WafeqFollowUp
      data={{
        missing_setup: [{ code: "revenue.tuition", school_id: "school", label: "ربط الرسوم" }],
        missing_policies: [],
      }}
      findings={[]}
      schools={[{ id: "school", name: "مدرسة اختبار" }]}
      pending={false}
      failed={false}
      onOpen={open}
    />,
  );
  expect(screen.getByText("ربط الرسوم")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "فتح المعالجة" }));
  expect(open).toHaveBeenCalledWith("services", "school", "revenue.tuition", "", "");
});
it("loading and failed readiness never claim there are no missing items", () => {
  const view = render(
    <WafeqFollowUp findings={[]} schools={[]} pending failed={false} onOpen={vi.fn()} />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("جارٍ التحقق");
  view.rerender(
    <WafeqFollowUp findings={[]} schools={[]} pending={false} failed onOpen={vi.fn()} />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("تعذر التحقق");
  expect(
    screen.queryByText("لا توجد نواقص في البيانات التي تم التحقق منها."),
  ).not.toBeInTheDocument();
});
