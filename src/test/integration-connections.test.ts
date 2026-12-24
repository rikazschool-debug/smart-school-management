import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectionResources,
  connectionScope,
  READY_PROVIDERS,
} from "@/components/integrations/connection-model";
import type { CatRes } from "@/components/integrations/shared";
import { isConnectionTestBackend, isConnectionTestClient } from "@/lib/connection-test-policy";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const catalog: CatRes[] = [
  {
    key: "students",
    label: "Students",
    group: "School",
    ops: { read: true },
    fields: [{ k: "id", l: "ID" }],
    events: ["student.created"],
  },
  {
    key: "admissions",
    label: "Admissions",
    group: "School",
    ops: { read: true, create: true },
    fields: [
      { k: "student_name", l: "Name", c: true, r: true },
      { k: "status", l: "Status" },
    ],
  },
];
describe("new connection capabilities", () => {
  it.each([
    "https://czoaudsfbinpkwqsmhrd.supabase.co",
    "https://czoaudsfbinpkwqsmhrd.supabase.co/",
  ])("retains test tools for the configured preview backend %s", (url) => {
    vi.stubEnv("VITE_SUPABASE_URL", url);
    vi.stubGlobal("__RIKAZ_TEST_BACKEND__", isConnectionTestBackend(url));
    expect(isConnectionTestClient()).toBe(true);
    vi.stubEnv("VITE_SUPABASE_URL", "https://api.kalmalki.com");
    vi.stubGlobal("__RIKAZ_TEST_BACKEND__", isConnectionTestBackend("https://api.kalmalki.com"));
    vi.stubEnv("VITE_SUPABASE_PROJECT_ID", "czoaudsfbinpkwqsmhrd");
    expect(isConnectionTestClient()).toBe(false);
  });
  it("actual acceptance execution refuses every backend except the authorized test project", () => {
    expect(isConnectionTestBackend("https://czoaudsfbinpkwqsmhrd.supabase.co")).toBe(true);
    expect(isConnectionTestBackend("https://production.supabase.co")).toBe(false);
    expect(isConnectionTestBackend("https://api.kalmalki.com")).toBe(false);
    expect(isConnectionTestBackend("http://czoaudsfbinpkwqsmhrd.supabase.co")).toBe(false);
    expect(isConnectionTestBackend("https://czoaudsfbinpkwqsmhrd.supabase.co.evil.example")).toBe(
      false,
    );
    expect(isConnectionTestBackend(undefined)).toBe(false);
  });
  it("offers only the three actually supported ready providers, no payment gateway", () =>
    expect([...READY_PROVIDERS]).toEqual(["maqsam", "wati", "fingerprint"]));
  it("offers incoming operations only when create is supported", () =>
    expect(connectionResources(catalog, "receive", new Set()).map((r) => r.key)).toEqual([
      "admissions",
    ]));
  it("excludes switched-off resources", () =>
    expect(connectionResources(catalog, "read", new Set(["students"])).map((r) => r.key)).toEqual([
      "admissions",
    ]));
  it("offers events only for resources with registered events", () =>
    expect(connectionResources(catalog, "events", new Set()).map((r) => r.key)).toEqual([
      "students",
    ]));
  it("read grants never permit incoming writes", () => {
    const r = catalog[0];
    if (!r) throw Error("fixture missing");
    expect(connectionScope(r, "read", ["id", "secret"])).toEqual({
      read: true,
      create: false,
      update: false,
      cancel: false,
      fields: ["id"],
      write_fields: [],
    });
  });
  it("incoming scope retains required writable fields and drops read-only fields", () => {
    const r = catalog[1];
    if (!r) throw Error("fixture missing");
    expect(connectionScope(r, "receive", ["status"])).toEqual({
      read: false,
      create: true,
      update: false,
      cancel: false,
      fields: ["id"],
      write_fields: ["student_name"],
    });
  });
  it("incoming school operation grants its routing field while keeping school scope server-checked", () => {
    const r = catalog[1];
    if (!r) throw Error("fixture missing");
    expect(
      connectionScope(
        {
          ...r,
          area: "school",
          fields: [...r.fields, { k: "school_id", l: "School", c: true }],
        },
        "receive",
        [],
      ).write_fields,
    ).toEqual(["student_name", "school_id"]);
  });
});
