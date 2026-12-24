import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  test: vi.fn(),
  oauth: vi.fn(),
  ask: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wafeq.functions", () => ({
  saveWafeqConnection: mocks.save,
  testWafeqConnection: mocks.test,
  startWafeqOAuth: mocks.oauth,
}));
vi.mock("@/components/confirm", () => ({ ask: mocks.ask }));
vi.mock("@/components/integrations/wafeq-oauth-redirect", () => ({
  WafeqOAuthRedirectField: () => <p>عنوان العودة الآمن</p>,
}));
import { WafeqNewConnectionForm } from "@/components/integrations/wafeq-new-connection";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.ask.mockResolvedValue(true);
  mocks.save.mockResolvedValue({ id: "isolated-new" });
  mocks.test.mockResolvedValue({ ok: true });
});
afterEach(cleanup);
function mount(method: "api_key" | "oauth" = "api_key") {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WafeqNewConnectionForm orgId="isolated-org" method={method} />
    </QueryClientProvider>,
  );
}
it("creates a connection only after explicit confirmation, verifies separately and resumes the exact saved ID", async () => {
  mount();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.test).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("اسم الاتصال"), {
    target: { value: "اتصال اصطناعي" },
  });
  fireEvent.change(screen.getByLabelText("مفتاح API"), {
    target: { value: "synthetic-placeholder-only" },
  });
  fireEvent.click(screen.getByRole("button", { name: "حفظ واختبار الاتصال" }));
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orgId: "isolated-org",
        id: null,
        name: "اتصال اصطناعي",
        environment: "demo",
        authMethod: "api_key",
      }),
    }),
  );
  expect(await screen.findByRole("status")).toHaveTextContent("حُفظ الاتصال ونجح اختبار القراءة");
  expect(mocks.test).toHaveBeenCalledWith({
    data: { orgId: "isolated-org", connectionId: "isolated-new" },
  });
  expect(screen.getByLabelText("مفتاح API")).toHaveValue("");
  fireEvent.click(screen.getByRole("button", { name: "متابعة إعداد الاتصال" }));
  expect(mocks.navigate).toHaveBeenCalledWith({
    to: "/app/integrations",
    search: {
      tab: "services",
      svc: "wafeq",
      wf_connection: "isolated-new",
      wf_step: "2",
    },
  });
  expect(mocks.oauth).not.toHaveBeenCalled();
});
it("cancelled creation performs no save or test and OAuth shows only its own fields", async () => {
  mocks.ask.mockResolvedValue(false);
  mount("oauth");
  expect(screen.queryByLabelText("مفتاح API")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("اسم الاتصال"), {
    target: { value: "اتصال اصطناعي" },
  });
  fireEvent.change(screen.getByLabelText("معرف تطبيق OAuth"), {
    target: { value: "synthetic-client" },
  });
  fireEvent.change(screen.getByLabelText("سر تطبيق OAuth"), {
    target: { value: "synthetic-placeholder-only" },
  });
  fireEvent.click(screen.getByRole("button", { name: "حفظ الاتصال" }));
  await waitFor(() => expect(mocks.ask).toHaveBeenCalledOnce());
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.test).not.toHaveBeenCalled();
  expect(mocks.oauth).not.toHaveBeenCalled();
});
it("failed verification stays separate from successful saving and never starts OAuth or financial execution", async () => {
  mocks.test.mockResolvedValue({ ok: false, error: "isolated_read_failure" });
  mount();
  fireEvent.change(screen.getByLabelText("اسم الاتصال"), {
    target: { value: "اتصال اصطناعي" },
  });
  fireEvent.change(screen.getByLabelText("مفتاح API"), {
    target: { value: "synthetic-placeholder-only" },
  });
  fireEvent.click(screen.getByRole("button", { name: "حفظ واختبار الاتصال" }));
  expect(await screen.findByRole("status")).toHaveTextContent("حُفظ الاتصال، لكن الاختبار لم ينجح");
  expect(mocks.save).toHaveBeenCalledOnce();
  expect(mocks.test).toHaveBeenCalledOnce();
  expect(mocks.oauth).not.toHaveBeenCalled();
});
