import { describe, expect, it } from "vitest";
import {
  parseSanadService,
  isSanadServiceKind,
  verifySanadServiceResult,
} from "../lib/sanad-service-write";
import { readSanadService, prepareSanadService } from "../lib/sanad-service-write.server";
import type { SupabaseClient } from "@supabase/supabase-js";
const id = "aabbccdd-1234-4567-8910-aabbccddeeff";
describe("Sanad confirmed native service inputs", () => {
  it("requires exact absence, slot and teacher with a reason", () => {
    expect(
      parseSanadService("substitute_assign", {
        absenceId: id,
        slotId: id,
        teacherId: id,
        reason: "تكليف بديل",
      })["teacherId"],
    ).toBe(id);
    expect(() =>
      parseSanadService("substitute_assign", {
        absenceId: id,
        teacherId: id,
        reason: "تكليف بديل",
      }),
    ).toThrow();
  });
  it("cannot modify the base timetable", () => {
    expect(isSanadServiceKind("timetable_save")).toBe(false);
    expect(() =>
      parseSanadService("substitute_assign", {
        absenceId: id,
        slotId: id,
        teacherId: id,
        reason: "بديل",
        timetable: { day: 1 },
      }),
    ).toThrow();
  });
  it("cancellation needs an explicit reason", () => {
    expect(() =>
      parseSanadService("substitute_cancel", {
        substitutionId: id,
        reason: "",
      }),
    ).toThrow();
  });
  it("does not allow counselor-only fields or invented referral states", () => {
    expect(() =>
      parseSanadService("guidance_referral_save", {
        referralId: null,
        rev: null,
        studentId: id,
        status: "accepted",
        title: "عنوان",
        description: "ملاحظات",
        category: "academic",
        date: "2026-12-22",
        observedOn: "2026-12-22",
        priorSupport: "",
        plan: { assessment: "secret" },
      }),
    ).toThrow();
  });
  it("does not let a single confirmation update a whole group", () => {
    expect(() =>
      parseSanadService("guidance_session_record", {
        sessionId: id,
        d: {
          status: "cancelled",
          reason: "ظرف طارئ",
          activity: "",
          achieved: "",
          note: "",
          next_step: "",
          whole_group: true,
        },
      }),
    ).toThrow();
  });
  it("follow-up requires an exact revision", () => {
    expect(() =>
      parseSanadService("guidance_follow", {
        caseId: id,
        goalIndex: 0,
        progress: "partial",
        note: "متابعة مكتوبة",
      }),
    ).toThrow();
  });
  it("refuses a foreign school record even when native detail is readable", async () => {
    const db = {
      rpc: async () => ({
        data: {
          id,
          kind: "case",
          school_id: "foreign",
          record_date: "2026-12-22",
        },
        error: null,
      }),
    } as unknown as SupabaseClient;
    await expect(
      readSanadService(
        db,
        "guidance_record",
        { id },
        {
          school: id,
          org: id,
          year: id,
          start: "2026-08-01",
          end: "2027-07-31",
          schoolName: "مدرسة",
          yearName: "2026/2027",
        },
      ),
    ).rejects.toThrow("خارج المدرسة");
  });
  it("does not mask permission denial as an empty list", async () => {
    const db = {
      rpc: async () => ({
        data: null,
        error: { code: "42501", message: "غير مصرح" },
      }),
    } as unknown as SupabaseClient;
    await expect(
      readSanadService(
        db,
        "guidance_record",
        { id },
        {
          school: id,
          org: id,
          year: id,
          start: "2026-08-01",
          end: "2027-07-31",
          schoolName: "مدرسة",
          yearName: "2026/2027",
        },
      ),
    ).rejects.toThrow("لا تملك صلاحية");
  });
  it("never prepares on a non-test server", async () => {
    const prior = process.env["SUPABASE_URL"];
    process.env["SUPABASE_URL"] = "https://production.example";
    try {
      await expect(
        prepareSanadService(
          {} as SupabaseClient,
          "prepare_substitute_cancel",
          { substitutionId: id, reason: "سبب" },
          {
            school: id,
            org: id,
            year: id,
            start: "2026-08-01",
            end: "2027-07-31",
            schoolName: "مدرسة",
            yearName: "2026/2027",
          },
        ),
      ).rejects.toThrow("الاختبار فقط");
    } finally {
      if (prior) process.env["SUPABASE_URL"] = prior;
      else delete process.env["SUPABASE_URL"];
    }
  });
});

describe("Sanad service result verification", () => {
  it("requires the saved substitute and expected state", () => {
    expect(
      verifySanadServiceResult(
        { substitutionId: id, substitutionStatus: "active" },
        { id, status: "active" },
      ),
    ).toBe(true);
    expect(
      verifySanadServiceResult(
        { substitutionId: id, substitutionStatus: "cancelled" },
        { id, status: "active" },
      ),
    ).toBe(false);
  });
  it("does not certify a session from case existence alone", () => {
    expect(
      verifySanadServiceResult({ guidanceId: id, sessionIds: [id] }, { id, sessions: [] }),
    ).toBe(false);
    expect(
      verifySanadServiceResult({ guidanceId: id, sessionIds: [id] }, { id, sessions: [{ id }] }),
    ).toBe(true);
  });
  it("requires the exact saved follow-up", () => {
    expect(
      verifySanadServiceResult({ guidanceId: id, followupId: id }, { id, followups: [] }),
    ).toBe(false);
    expect(
      verifySanadServiceResult({ guidanceId: id, followupId: id }, { id, followups: [{ id }] }),
    ).toBe(true);
  });
});

describe("Sanad session identity resolution", () => {
  it("resolves a session through the authorized native agenda and hides private notes", async () => {
    const caseId = "bbccddaa-1234-4567-8910-aabbccddeeff";
    const calls: string[] = [];
    const db = {
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push(name);
        if (name === "edu_detail" && args["_id"] === id)
          return { data: null, error: { code: "42501", message: "غير مصرح" } };
        if (name === "edu_guidance_me") return { data: { counselor: true }, error: null };
        if (name === "edu_guidance_agenda")
          return { data: { rows: [{ id, record_id: caseId }] }, error: null };
        return {
          data: {
            id: caseId,
            school_id: id,
            kind: "case",
            record_date: "2026-12-22",
            plan: { assessment: "private assessment" },
            sessions: [
              { id, session_date: "2026-12-22", note: "private note" },
              { id: "old", session_date: "2025-12-22" },
            ],
          },
          error: null,
        };
      },
    } as unknown as SupabaseClient;
    const out = await readSanadService(
      db,
      "guidance_record",
      { id },
      {
        school: id,
        org: id,
        year: id,
        yearName: "2026/2027",
        start: "2026-08-01",
        end: "2027-07-31",
        schoolName: "مدرسة",
      },
    );
    expect(calls).toContain("edu_guidance_agenda");
    expect(JSON.stringify(out)).toContain(caseId);
    expect(JSON.stringify(out)).not.toContain("private note");
    expect(JSON.stringify(out)).not.toContain("private assessment");
    expect(JSON.stringify(out)).not.toContain("2025-12-22");
  });
  it("never looks up a session for an unauthorized non-counselor", async () => {
    const calls: string[] = [];
    const db = {
      rpc: async (name: string) => {
        calls.push(name);
        return name === "edu_detail"
          ? { data: null, error: { code: "42501", message: "غير مصرح" } }
          : { data: { counselor: false }, error: null };
      },
    } as unknown as SupabaseClient;
    await expect(
      readSanadService(
        db,
        "guidance_record",
        { id },
        {
          school: id,
          org: id,
          year: id,
          yearName: "2026/2027",
          start: "2026-08-01",
          end: "2027-07-31",
          schoolName: "مدرسة",
        },
      ),
    ).rejects.toThrow("لا تملك صلاحية");
    expect(calls).not.toContain("edu_guidance_agenda");
  });
});
