import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  access: vi.fn(),
  read: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mock.rpc, from: mock.from },
}));
vi.mock("@/lib/wafeq-phase2.server", () => ({
  phase2Access: mock.access,
  phase2Read: mock.read,
}));
vi.mock("@/lib/wafeq-phase2-execution.server", () => ({
  savePhase2Simulation: vi.fn(),
}));
import { phase2SupplierLookup } from "@/lib/wafeq-phase2-suppliers.server";
const supplier = {
    id: "supplier",
    name: "Synthetic supplier",
    code: "SYN",
    active: true,
  },
  contact = {
    id: "contact",
    name: supplier.name,
    is_supplier: true,
    external_id: "rikaz:supplier:supplier",
  };
beforeEach(() => {
  vi.clearAllMocks();
  mock.access.mockResolvedValue({
    wafeq_organization_id: "provider",
    revision: 1,
  });
  mock.read.mockResolvedValue([contact]);
  mock.rpc.mockResolvedValue({ data: "saved-link", error: null });
  mock.from.mockImplementation((table) => {
    const result = {
      data: table === "pc_suppliers" ? [supplier] : [],
      error: null,
    };
    const q = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      single: async () => ({
        data: {
          supplier_id: "supplier",
          contact_id: "contact",
          organization: "provider",
          connection_revision: 1,
          verified_at: "2026-12-16",
        },
        error: null,
      }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve),
    };
    return q;
  });
});
it("only an explicit verified registered-supplier action persists its link after a fresh provider GET", async () => {
  expect(
    await phase2SupplierLookup("owner", "org", "connection", "supplier", "preview"),
  ).toMatchObject({ state: "ready", noProviderWrites: true });
  expect(mock.rpc).not.toHaveBeenCalled();
  expect(
    await phase2SupplierLookup("owner", "org", "connection", "supplier", "link"),
  ).toMatchObject({
    saved: true,
    id: "saved-link",
    persistenceVerified: true,
    noProviderWrites: true,
  });
  expect(mock.read).toHaveBeenCalledWith(
    "owner",
    "org",
    "connection",
    "contacts",
    "suppliers",
    {},
    "contact",
  );
  expect(mock.rpc).toHaveBeenCalledWith(
    "_wf_p2_supplier_link",
    expect.objectContaining({
      _supplier: "supplier",
      _organization: "provider",
      _proof: contact,
    }),
  );
});
it("duplicate references and changed detail identity refuse supplier linking", async () => {
  mock.read.mockResolvedValue([contact, contact]);
  await expect(
    phase2SupplierLookup("owner", "org", "connection", "supplier", "link"),
  ).rejects.toThrow("تعدد");
  expect(mock.rpc).not.toHaveBeenCalled();
  mock.read
    .mockResolvedValueOnce([contact])
    .mockResolvedValueOnce([{ ...contact, is_supplier: false }]);
  await expect(
    phase2SupplierLookup("owner", "org", "connection", "supplier", "link"),
  ).rejects.toThrow("تغيرت");
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("connection changes between proof and persistence cannot save old evidence under the new organization", async () => {
  mock.access
    .mockResolvedValueOnce({ wafeq_organization_id: "provider", revision: 1 })
    .mockResolvedValueOnce({ wafeq_organization_id: "provider", revision: 1 })
    .mockResolvedValueOnce({ wafeq_organization_id: "other", revision: 2 });
  await expect(
    phase2SupplierLookup("owner", "org", "connection", "supplier", "link"),
  ).rejects.toThrow("تغير الاتصال");
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("a different persisted supplier cannot be reported as a verified saved link", async () => {
  mock.from.mockImplementation((table) => {
    const q = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      single: async () => ({
        data: {
          supplier_id: "other",
          contact_id: "contact",
          organization: "provider",
          connection_revision: 1,
          verified_at: "2026-12-16",
        },
        error: null,
      }),
      then: (resolve: (v: unknown) => unknown) =>
        Promise.resolve({
          data: table === "pc_suppliers" ? [supplier] : [],
          error: null,
        }).then(resolve),
    };
    return q;
  });
  await expect(
    phase2SupplierLookup("owner", "org", "connection", "supplier", "link"),
  ).rejects.toThrow("لم تتأكد إعادة قراءة");
});
