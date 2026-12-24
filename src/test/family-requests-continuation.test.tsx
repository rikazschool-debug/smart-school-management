import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FamilyRequests } from "@/components/family/requests";

const mocks = vi.hoisted(() => ({
  role: "guardian",
  guardianContinuation: vi.fn(() => <div>guardian continuation</div>),
  schoolContinuation: vi.fn(() => <div>school continuation</div>),
}));

vi.mock("@/lib/session", () => ({
  useSession: () => ({
    active: { orgId: "org-a", schoolId: "school-a", role: mocks.role },
    user: { id: "user-a" },
  }),
  arabicError: () => "Error",
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: ({ queryKey }: { queryKey: string[] }) =>
    queryKey[0] === "family-requests"
      ? { data: { rows: [], count: 0 }, isLoading: false, error: null }
      : { data: [], isLoading: false, error: null },
}));
vi.mock("@/components/admissions/shared", () => ({
  useAdMe: () => ({
    data: { caps: { view: [], view_branch: [], export: [], decide: [] } },
  }),
}));
vi.mock("@/components/family/continuation", () => ({
  FamilyContinuation: mocks.guardianContinuation,
}));
vi.mock("@/components/family/continuation-school", () => ({
  SchoolContinuation: mocks.schoolContinuation,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("keeps guardian self-service requests without rendering the continuation form", () => {
  mocks.role = "guardian";
  render(<FamilyRequests />);
  expect(screen.getByRole("button", { name: "طلب جديد" })).toBeEnabled();
  expect(mocks.guardianContinuation).not.toHaveBeenCalled();
  expect(mocks.schoolContinuation).not.toHaveBeenCalled();
});

it("keeps staff request processing without rendering school continuation responses", () => {
  mocks.role = "principal";
  render(<FamilyRequests staff />);
  expect(screen.queryByRole("button", { name: "طلب جديد" })).toBeNull();
  expect(mocks.guardianContinuation).not.toHaveBeenCalled();
  expect(mocks.schoolContinuation).not.toHaveBeenCalled();
});
