import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  approve: vi.fn(),
  revoke: vi.fn(),
  setup: vi.fn(),
  ask: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq.functions", () => ({
  getWafeqSecurity: mocks.get,
  approveWafeqRead: mocks.approve,
  revokeWafeqRead: mocks.revoke,
  setupWafeqWebhook: mocks.setup,
  saveWafeqWebhookSecret: vi.fn(),
}));
vi.mock("@/components/confirm", () => ({ ask: mocks.ask }));
vi.mock("@/components/integrations/shared", () => ({
  Card: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  fmt: () => "",
}));
import { WafeqConnectionSecurity } from "@/components/integrations/wafeq-security";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue({ read_approval: null });
  mocks.ask.mockResolvedValue(true);
});
function show() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqConnectionSecurity
        orgId="org"
        connectionId="selected-connection"
        revision={1}
        organization="al-raa"
        organizations={[]}
        selectedOrganization=""
        onSelectOrganization={() => {}}
        events={[]}
        disabled={false}
        readOnly
        run={async (work) => {
          await work();
        }}
      />
    </QueryClientProvider>,
  );
}
it("only reads security on opening and never grants approval or sets up provider writes automatically", async () => {
  show();
  await waitFor(() =>
    expect(mocks.get).toHaveBeenCalledWith({
      data: { orgId: "org", connectionId: "selected-connection" },
    }),
  );
  expect(mocks.approve).not.toHaveBeenCalled();
  expect(mocks.setup).not.toHaveBeenCalled();
  expect(mocks.revoke).not.toHaveBeenCalled();
});
it("grants discovery only for the selected connection after explicit owner confirmation", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "اعتماد اكتشاف المنشآت" }));
  await waitFor(() =>
    expect(mocks.approve).toHaveBeenCalledWith({
      data: {
        orgId: "org",
        connectionId: "selected-connection",
        revision: 1,
        organization: "al-raa",
        resources: ["organizations", "oauth"],
        duration: "30d",
      },
    }),
  );
  expect(mocks.setup).not.toHaveBeenCalled();
});
it("canceling confirmation preserves existing approval and performs no write", async () => {
  mocks.ask.mockResolvedValue(false);
  show();
  fireEvent.click(await screen.findByRole("button", { name: "اعتماد اكتشاف المنشآت" }));
  await waitFor(() => expect(mocks.ask).toHaveBeenCalled());
  expect(mocks.approve).not.toHaveBeenCalled();
  expect(mocks.revoke).not.toHaveBeenCalled();
  expect(mocks.setup).not.toHaveBeenCalled();
});
