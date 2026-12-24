import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), fetch: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mock.rpc },
}));
import { phase2Read } from "@/lib/wafeq-phase2.server";
const actor = "actor",
  org = "org",
  connection = "connection";
const secret = {
  org_id: org,
  environment: "demo",
  status: "connected",
  revision: 1,
  wafeq_organization_id: "al-raa",
  auth_method: "api_key",
  api_key: "synthetic",
  read_approval: {
    id: "approval",
    connection,
    revision: 1,
    organization: "al-raa",
    resources: ["customers", "items", "invoices"],
    duration: "until_revoked",
    expiresAt: null,
    origin: "https://rikaz.test",
  },
};
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  mock.rpc.mockReset();
  mock.fetch.mockReset();
  vi.stubGlobal("fetch", mock.fetch);
  mock.rpc.mockImplementation(async (fn) => ({
    data: fn === "_wf_owner" ? true : fn === "_wf_secret" ? secret : null,
    error: null,
  }));
});
const response = (results: unknown[], next: string | null = null) =>
  new Response(JSON.stringify({ results, next }), { status: 200 });
it("uses encoded exact external_id and reads every page with GET only", async () => {
  mock.fetch
    .mockResolvedValueOnce(
      response([{ id: "co1", external_id: "other" }], "https://api.wafeq.com/v1/contacts/?page=2"),
    )
    .mockResolvedValueOnce(response([{ id: "co2", external_id: "000158" }]));
  expect(
    await phase2Read(actor, org, connection, "contacts", "customers", {
      external_id: "000158",
    }),
  ).toHaveLength(2);
  expect(String(mock.fetch.mock.calls[0]?.[0])).toContain("external_id=000158");
  expect(
    mock.fetch.mock.calls.every(([, init]) => init.method === "GET" && init.redirect === "manual"),
  ).toBe(true);
  expect(mock.rpc.mock.calls.filter(([name]) => name === "_wf_read_check")).toHaveLength(4);
});
it("incomplete/failed reads and unsafe pagination never establish absence", async () => {
  mock.fetch.mockResolvedValueOnce(new Response("{}", { status: 403 }));
  await expect(phase2Read(actor, org, connection, "contacts", "customers")).rejects.toThrow("403");
  mock.fetch.mockResolvedValueOnce(response([], "https://untrusted.test/v1/contacts/"));
  await expect(phase2Read(actor, org, connection, "contacts", "customers")).rejects.toThrow(
    "قراءة غير مكتملة",
  );
});
it("refuses non-owner and missing approval before provider access", async () => {
  mock.rpc.mockImplementation(async (fn) => ({
    data: fn === "_wf_owner" ? false : secret,
    error: null,
  }));
  await expect(phase2Read(actor, org, connection, "contacts", "customers")).rejects.toThrow(
    "مدير النظام فقط",
  );
  expect(mock.fetch).not.toHaveBeenCalled();
  mock.rpc.mockImplementation(async (fn) => ({
    data:
      fn === "_wf_owner" ? true : fn === "_wf_secret" ? { ...secret, read_approval: null } : null,
    error: null,
  }));
  await expect(phase2Read(actor, org, connection, "contacts", "customers")).rejects.toThrow(
    "wafeq_read_approval_required",
  );
  expect(mock.fetch).not.toHaveBeenCalled();
});
it("refuses production backend and changed approval before returning a page", async () => {
  vi.stubEnv("SUPABASE_URL", "https://api.kalmalki.com");
  await expect(phase2Read(actor, org, connection, "items", "items")).rejects.toThrow(
    "بيئة الاختبار فقط",
  );
  expect(mock.fetch).not.toHaveBeenCalled();
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  let changed = false;
  mock.rpc.mockImplementation(async (fn) => ({
    data:
      fn === "_wf_owner"
        ? true
        : fn === "_wf_secret"
          ? {
              ...secret,
              read_approval: {
                ...secret.read_approval,
                id: changed ? "changed" : "approval",
              },
            }
          : null,
    error: null,
  }));
  mock.fetch.mockImplementation(async () => {
    changed = true;
    return response([]);
  });
  await expect(phase2Read(actor, org, connection, "items", "items")).rejects.toThrow(
    "تغير الاتصال",
  );
});
it("a declared larger result count with no next page is incomplete, never a missing-item proof", async () => {
  mock.fetch.mockResolvedValue(
    new Response(JSON.stringify({ count: 64, next: null, results: [{ id: "only" }] }), {
      status: 200,
    }),
  );
  await expect(phase2Read(actor, org, connection, "items", "items")).rejects.toThrow("عدد النتائج");
});
it("delegated student reads use the student-specific authority before and after every page, never owner impersonation", async () => {
  mock.fetch.mockResolvedValue(response([{ id: "issued", status: "SENT" }]));
  await phase2Read(
    actor,
    org,
    connection,
    "invoices",
    "invoices",
    { contact: "student" },
    undefined,
    { student: "student", action: "read" },
  );
  expect(
    mock.rpc.mock.calls.some(
      ([name, args]) =>
        name === "_wf_p2_read_check" &&
        args._actor === actor &&
        args._student === "student" &&
        args._action === "read",
    ),
  ).toBe(true);
  expect(
    mock.rpc.mock.calls.some(([name]) => name === "_wf_owner" || name === "_wf_read_check"),
  ).toBe(false);
});

it("explicit foreign-organization records are refused before any scoped contact or document is returned", async () => {
  mock.fetch.mockResolvedValue(response([{ id: "contact", organization_id: "another-org" }]));
  await expect(phase2Read(actor, org, connection, "contacts", "customers")).rejects.toThrow(
    "خارج المنشأة",
  );
});
