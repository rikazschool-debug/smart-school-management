import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TransportPlacementActions } from "@/components/family/transport-placement-actions";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  editor: vi.fn(),
  toast: vi.fn(),
  ask: vi.fn(),
}));
vi.mock("@/components/confirm", () => ({ ask: mocks.ask }));
vi.mock("@/components/crud-page", () => ({ db: { rpc: mocks.rpc } }));
vi.mock("@/lib/session", () => ({ arabicError: () => "Denied" }));
vi.mock("sonner", () => ({
  toast: { success: mocks.toast, error: mocks.toast },
}));
vi.mock("@/components/student-finance/student-finance", () => ({
  TransportDialog: (props: unknown) => {
    mocks.editor(props);
    return <div>Editor</div>;
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const row = {
  id: "allocation-a",
  student_id: "student-a",
  student: "طالب تجريبي",
  bus: "A",
  term: 1,
};
function setup(allowed = true, active = true) {
  mocks.ask.mockResolvedValue(true);
  mocks.rpc.mockImplementation(async (name: string) => ({
    error: null,
    data:
      name === "sf_get"
        ? {
            caps: { transport: allowed },
            transport: [
              {
                id: "allocation-a",
                year_id: "year-a",
                term: 1,
                starts: "2026-09-01",
                active,
              },
              { id: "allocation-b", year_id: "year-b", term: 2, active: true },
            ],
          }
        : null,
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  render(
    <QueryClientProvider client={qc}>
      <TransportPlacementActions row={row} />
    </QueryClientProvider>,
  );
  return invalidate;
}
it("opens the exact saved allocation's semester and year for editing", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "تعديل تسكين طالب تجريبي" }));
  await waitFor(() =>
    expect(mocks.editor).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: "student-a",
        yearId: "year-a",
        initialTerm: 1,
      }),
    ),
  );
});
it("cancels only the selected semester and refreshes transport and financial accounts", async () => {
  const invalidate = setup();
  fireEvent.click(screen.getByRole("button", { name: "حذف تسكين طالب تجريبي" }));
  fireEvent.click(await screen.findByRole("button", { name: "تأكيد حذف التسكين" }));
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith("sf_transport_save", {
      _student: "student-a",
      _year: "year-a",
      _term: 1,
      _p: {
        active: false,
        bus_id: null,
        transport_type: null,
        starts: "2026-09-01",
      },
    }),
  );
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "sf_transport_save")).toHaveLength(1);
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["sf"] }));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["child-continuation"] });
});
it("cannot cancel without the server's transport capability", async () => {
  setup(false);
  fireEvent.click(screen.getByRole("button", { name: "حذف تسكين طالب تجريبي" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("sf_get", expect.anything()));
  expect(screen.queryByRole("button", { name: "تأكيد حذف التسكين" })).toBeNull();
  expect(mocks.rpc.mock.calls.some(([name]) => name === "sf_transport_save")).toBe(false);
});
it("does not edit or cancel an allocation that has already been removed", async () => {
  setup(true, false);
  fireEvent.click(screen.getByRole("button", { name: "تعديل تسكين طالب تجريبي" }));
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("sf_get", expect.anything()));
  expect(mocks.editor).not.toHaveBeenCalled();
  expect(mocks.rpc.mock.calls.some(([name]) => name === "sf_transport_save")).toBe(false);
});
it("cancelling the confirmation leaves the subscription unchanged", async () => {
  setup();
  mocks.ask.mockResolvedValue(false);
  fireEvent.click(screen.getByRole("button", { name: "حذف تسكين طالب تجريبي" }));
  fireEvent.click(await screen.findByRole("button", { name: "تأكيد حذف التسكين" }));
  await waitFor(() => expect(mocks.ask).toHaveBeenCalled());
  expect(mocks.rpc.mock.calls.some(([name]) => name === "sf_transport_save")).toBe(false);
});
