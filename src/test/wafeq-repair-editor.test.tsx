import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const m = vi.hoisted(() => ({
  search: { wf_school: "s", wf_filter: "missing:payment.bank" },
  sources: vi.fn(),
  change: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => m.search,
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/components/crud-page", () => ({ db: { rpc: vi.fn() } }));
vi.mock("@/lib/wafeq.functions", () => ({
  getWafeqSetupSources: m.sources,
  setWafeqMappingState: m.change,
  cancelWafeqSchoolLink: vi.fn(),
}));
import { WafeqMappingManager } from "@/components/integrations/wafeq-setup";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("opening exact bank repair displays its scoped draft with no save, approval or account default", async () => {
  const q = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  q.setQueryData(["wafeq-setup", "org", "c", "payment", "s", ""], {
    items: [{ key: "payment.bank", label: "حوالة بنكية" }],
    years: [],
  });
  render(
    <QueryClientProvider client={q}>
      <WafeqMappingManager
        orgId="org"
        connectionId="c"
        kinds={["payment"]}
        mappings={[]}
        schools={[{ id: "s", name: "الضاحية للبنات" }]}
        refs={() => []}
        disabled={false}
        onSave={m.save}
        run={async (work) => {
          await work();
        }}
      />
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole("dialog", {
      name: "إضافة تعيين — حوالة بنكية — الضاحية للبنات",
    }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "حفظ التعيين" })).toBeDisabled();
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(m.save).not.toHaveBeenCalled();
  expect(m.change).not.toHaveBeenCalled();
  expect(m.sources).not.toHaveBeenCalled();
});
