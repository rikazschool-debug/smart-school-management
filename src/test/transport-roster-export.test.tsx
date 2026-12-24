import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TransportWorkspace } from "@/components/family/transport-workspace";

const mocks = vi.hoisted(() => ({
  rows: [
    {
      id: "allocation-a",
      student: "طالب أ",
      school: "مدرسة أ",
      stage: "الابتدائية",
      grade: "الأول",
      section: "أ",
      bus: "BUS-A",
      year: "2026",
      term: 1,
      transport_type: "round_trip",
      address: "شارع أ، مبنى ١",
    },
    {
      id: "allocation-b",
      student: "طالب ب",
      school: "مدرسة أ",
      stage: "الابتدائية",
      grade: "الثاني",
      section: "ب",
      bus: "BUS-B",
      year: "2026",
      term: 2,
      transport_type: "outbound",
      address: "شارع ب، مبنى ٢",
    },
  ],
  xlsx: vi.fn(),
  pdf: vi.fn().mockResolvedValue(1),
  print: vi.fn(),
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ active: { orgId: "group-a", schoolId: "school-a" } }),
  arabicError: () => "Error",
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({
    data: { students: mocks.rows, buses: [] },
    isLoading: false,
    error: null,
  }),
}));
vi.mock("@/lib/export", () => ({
  exportXlsx: mocks.xlsx,
  exportPdf: mocks.pdf,
  printReport: mocks.print,
}));
vi.mock("@/components/family/transport-placement-actions", () => ({
  TransportPlacementActions: () => null,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function setup() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TransportWorkspace tab="students" />
    </QueryClientProvider>,
  );
}
it("exports and prints only the selected authorized allocation, with its school and semester", () => {
  setup();
  const checkbox = screen.getAllByRole("checkbox")[2];
  if (!checkbox) throw Error("Missing second allocation");
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole("button", { name: "Excel" }));
  fireEvent.click(screen.getByRole("button", { name: "PDF" }));
  fireEvent.click(screen.getByRole("button", { name: "طباعة" }));
  const expected = [
    [
      "طالب ب",
      "مدرسة أ",
      "الابتدائية / الثاني / ب",
      "BUS-B",
      "2026",
      "الثاني",
      "ذهاب فقط",
      "شارع ب، مبنى ٢",
    ],
  ];
  for (const fn of [mocks.xlsx, mocks.pdf, mocks.print])
    expect(fn).toHaveBeenCalledWith(expect.anything(), expect.anything(), expected);
});
it("select-all includes both semester allocations, and no selection exports the whole permitted list", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Excel" }));
  expect(mocks.xlsx.mock.calls[0]?.[2]).toHaveLength(2);
  const checkbox = screen.getAllByRole("checkbox")[0];
  if (!checkbox) throw Error("Missing select-all");
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole("button", { name: "طباعة" }));
  expect(mocks.print.mock.calls[0]?.[2]).toHaveLength(2);
});
it("does not reuse positional selection after allocations are reordered", () => {
  const result = setup();
  const checkbox = screen.getAllByRole("checkbox")[1];
  if (!checkbox) throw Error("Missing allocation");
  fireEvent.click(checkbox);
  const original = mocks.rows;
  mocks.rows = [...original].reverse();
  try {
    result.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <TransportWorkspace tab="students" />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    expect(mocks.xlsx.mock.calls[0]?.[2]).toHaveLength(2);
  } finally {
    mocks.rows = original;
  }
});
