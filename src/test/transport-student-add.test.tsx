import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TransportStudentAdd } from "@/components/family/transport-student-add";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), eq: vi.fn(), ilike: vi.fn() }));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ active: { orgId: "group-a", schoolId: "school-a" } }),
  arabicError: () => "Denied",
}));
vi.mock("@/lib/workspace-year", () => ({
  useSchoolYear: () => ({
    years: [{ id: "year-a", name: "2026", is_current: true }],
    year: { id: "year-a" },
    select: vi.fn(),
  }),
}));
vi.mock("@/components/student-finance/student-finance", () => ({
  TransportDialog: () => null,
}));
vi.mock("@/components/crud-page", () => ({
  db: {
    rpc: mocks.rpc,
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          mocks.eq(...args);
          return {
            ilike: (...filter: unknown[]) => {
              mocks.ilike(...filter);
              return {
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "student-a",
                        full_name: "طالب تجريبي",
                        national_id: "TEST",
                      },
                    ],
                    error: null,
                  }),
                }),
              };
            },
          };
        },
      }),
    }),
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function setup(canTransport: boolean) {
  mocks.rpc.mockImplementation(async (name: string) => ({
    error: null,
    data:
      name === "cr_transport_workspace"
        ? {
            schools: [{ id: "school-a", name: "School A" }],
            buses: [],
            students: [],
          }
        : {
            student: { name: "طالب تجريبي", placed: true },
            caps: { transport: canTransport },
          },
  }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TransportStudentAdd />
    </QueryClientProvider>,
  );
}
it("searches registered names only in the selected school and loads the same student/year for placement", async () => {
  setup(true);
  await waitFor(() => expect(screen.getByRole("button", { name: "إضافة طالب" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "إضافة طالب" }));
  fireEvent.change(screen.getByRole("textbox", { name: "البحث عن طالب بالاسم" }), {
    target: { value: "طالب" },
  });
  fireEvent.click(await screen.findByRole("button", { name: /طالب تجريبي TEST/ }));
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith("sf_get", {
      _student: "student-a",
      _year: "year-a",
    }),
  );
  expect(mocks.eq).toHaveBeenCalledWith("school_id", "school-a");
  expect(mocks.ilike).toHaveBeenCalledWith("full_name", "%طالب%");
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /طالب تجريبي TEST/ })).toBeNull(),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "البحث عن طالب بالاسم" }), {
    target: { value: "طالب آخر" },
  });
  expect(await screen.findByRole("button", { name: /طالب تجريبي TEST/ })).toBeTruthy();
});
it("does not allow bus placement when the existing server capability is absent", async () => {
  setup(false);
  await waitFor(() => expect(screen.getByRole("button", { name: "إضافة طالب" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "إضافة طالب" }));
  fireEvent.change(screen.getByRole("textbox", { name: "البحث عن طالب بالاسم" }), {
    target: { value: "طالب" },
  });
  fireEvent.click(await screen.findByRole("button", { name: /طالب تجريبي TEST/ }));
  await waitFor(() =>
    expect(mocks.rpc).toHaveBeenCalledWith("sf_get", {
      _student: "student-a",
      _year: "year-a",
    }),
  );
  expect(screen.getByRole("button", { name: "اختيار الباص والتسكين" })).toBeDisabled();
});
