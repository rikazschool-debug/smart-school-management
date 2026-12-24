// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
import { phase2Lookup } from "@/lib/wafeq-phase2.server";
const field = {
  id: "cf_student",
  name_ar: "رقم الطالب",
  apply_to: ["CONTACTS"],
  config: { field_type: "TEXT" },
};
const contact = {
  id: "contact",
  name: "Synthetic student",
  is_customer: true,
  party_type: "individual",
  phone: "0500000000",
  code: "000158",
  external_id: "000158",
  company_identification: [{ type: "NAT", value: "1000000001" }],
  custom_fields: { cf_student: "000158" },
};
const secret = {
  org_id: "org",
  environment: "demo",
  status: "connected",
  revision: 1,
  wafeq_organization_id: "al-raa",
  auth_method: "api_key",
  api_key: "synthetic",
  read_approval: {
    id: "approval",
    connection: "connection",
    revision: 1,
    organization: "al-raa",
    resources: ["customers"],
    duration: "until_revoked",
    expiresAt: null,
    origin: "https://rikaz.test",
  },
};
let saved: boolean, wrongReadback: boolean, changedStudent: boolean, studentReads: number;
beforeEach(() => {
  vi.clearAllMocks();
  saved = false;
  wrongReadback = false;
  changedStudent = false;
  studentReads = 0;
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "_wf_phase2_link_verified") saved = true;
    return {
      data: name === "_wf_owner" ? true : name === "_wf_secret" ? secret : null,
      error: null,
    };
  });
  mocks.from.mockImplementation((table: string) => {
    const result = () => {
      if (table === "schools")
        return {
          data: [{ id: "school", name: "Synthetic school" }],
          error: null,
        };
      if (table === "students") {
        studentReads++;
        return {
          data: [
            {
              id: "student",
              school_id: "school",
              full_name: "Synthetic student",
              csmart_no: "000158",
              national_id: changedStudent && studentReads > 1 ? "1000000003" : "1000000001",
            },
          ],
          count: 1,
          error: null,
        };
      }
      if (table === "wf_student_refs")
        return {
          data: [{ student_id: "student", student_number: "000158", address: "" }],
          error: null,
        };
      if (table === "student_guardians")
        return {
          data: [
            {
              student_id: "student",
              guardians: {
                full_name: "Synthetic guardian",
                national_id: "1000000002",
                phone: "0500000000",
              },
            },
          ],
          error: null,
        };
      return { data: [], error: null };
    };
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      order: () => q,
      range: () => q,
      is: () => q,
      single: async () => ({
        data: saved
          ? {
              wafeq_contact_id: wrongReadback ? "other" : "contact",
              student_number: "000158",
              wafeq_organization_id: "al-raa",
              verified_at: "2026-12-16",
            }
          : null,
        error: null,
      }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return q;
  });
  mocks.fetch.mockImplementation(
    async (url: string) =>
      new Response(
        JSON.stringify(
          url.includes("/custom-fields/")
            ? { results: [field], next: null }
            : url.includes("/contacts/contact/")
              ? contact
              : { results: [contact], next: null },
        ),
        { status: 200 },
      ),
  );
});
it("an existing customer link reports success only after exact persisted reference readback, without provider writes", async () => {
  expect(await phase2Lookup("owner", "org", "connection", "student", true)).toMatchObject({
    saved: true,
    contactId: "contact",
    persistenceVerified: true,
  });
  expect(mocks.fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
  expect(mocks.from).toHaveBeenCalledWith("wf_customer_links");
});
it("a mismatched persisted customer cannot be reported as a verified saved link", async () => {
  wrongReadback = true;
  await expect(phase2Lookup("owner", "org", "connection", "student", true)).rejects.toThrow(
    "لم تتأكد إعادة قراءة",
  );
});
it("a changed student identity during provider proof prevents saving stale matching evidence", async () => {
  changedStudent = true;
  await expect(phase2Lookup("owner", "org", "connection", "student", true)).rejects.toThrow(
    "تغير مرجع الطالب",
  );
  expect(saved).toBe(false);
});
it("the complete lookup includes supplier-only reference reservations before any local link is saved", async () => {
  mocks.fetch.mockImplementation(
    async (url: string) =>
      new Response(
        JSON.stringify(
          url.includes("/custom-fields/")
            ? { results: [field], next: null }
            : {
                results: [
                  contact,
                  {
                    id: "supplier",
                    is_supplier: true,
                    external_id: "other",
                    custom_fields: { cf_student: "000158" },
                  },
                ],
                next: null,
              },
        ),
        { status: 200 },
      ),
  );
  await expect(phase2Lookup("owner", "org", "connection", "student", true)).rejects.toThrow(
    "حقل رقم الطالب",
  );
  expect(saved).toBe(false);
  expect(
    mocks.fetch.mock.calls
      .filter(([url]) => String(url).includes("/contacts/"))
      .every(([url]) => !String(url).includes("is_customer")),
  ).toBe(true);
});
