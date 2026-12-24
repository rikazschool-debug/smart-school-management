import { z } from "zod";
import { describe, expect, it } from "vitest";
import { parseSanadAcademicWrite, SANAD_PAYLOAD_SCHEMAS } from "../lib/sanad-academic-write";

const id = "aabbccdd-1234-4567-8910-aabbccddeeff";
describe("Sanad academic input safety", () => {
  it("gives Gemini an explicit required exam count and question fields", () => {
    const model = JSON.parse(
      JSON.stringify(
        z.toJSONSchema(SANAD_PAYLOAD_SCHEMAS.exam_save, {
          io: "input",
          reused: "inline",
          target: "draft-7",
        }),
      ),
    ) as {
      required: string[];
      properties: { questions: { items: { required: string[] } } };
    };
    expect(model.required).toContain("count");
    expect(model.properties.questions.items.required).toEqual([
      "type",
      "prompt",
      "points",
      "options",
      "correct",
      "answer",
    ]);
    const revision = JSON.parse(
      JSON.stringify(
        z.toJSONSchema(SANAD_PAYLOAD_SCHEMAS.homework_revision, {
          io: "input",
          reused: "inline",
          target: "draft-7",
        }),
      ),
    ) as { required: string[]; properties: { d: { required: string[] } } };
    expect(revision.required).toContain("note");
    expect(revision.properties.d.required).toEqual(["course_id"]);
  });
  it("keeps a published revision partial and requires its reason", () => {
    const payload = {
      id,
      d: { course_id: id, instructions: "تعليمات موثقة" },
      note: "تصحيح التعليمات",
    };
    expect(parseSanadAcademicWrite({ operation: "homework_save", payload }).payload).toEqual(
      payload,
    );
    expect(() =>
      parseSanadAcademicWrite({
        operation: "homework_save",
        payload: { id, d: payload.d },
      }),
    ).toThrow();
  });
  it("refuses a bulk promotion payload", () => {
    expect(() =>
      parseSanadAcademicWrite({
        operation: "promotion",
        payload: { studentId: id, toYearId: id, sectionId: id, students: [id] },
      }),
    ).toThrow();
  });
  it("requires the exact revision for an attendance change", () => {
    expect(() =>
      parseSanadAcademicWrite({
        operation: "attendance_save",
        payload: {
          sheetId: id,
          reason: null,
          marks: [{ student_id: id, status: "absent" }],
        },
      }),
    ).toThrow();
  });
  it("refuses any financial or arbitrary RPC operation", () => {
    expect(() => parseSanadAcademicWrite({ operation: "sf_collect", payload: {} })).toThrow();
  });
  it("requires explicit promotion school-year destination", () => {
    expect(() =>
      parseSanadAcademicWrite({
        operation: "promotion",
        payload: { studentId: id, sectionId: id },
      }),
    ).toThrow();
  });
  it("keeps absence notes and the exact student", () => {
    const payload = {
      sheetId: id,
      rev: 3,
      reason: "تصحيح موثق",
      marks: [{ student_id: id, status: "excused", note: "عذر معتمد" }],
    };
    expect(parseSanadAcademicWrite({ operation: "attendance_save", payload }).payload).toEqual(
      payload,
    );
  });
  it("refuses a invented presence status", () => {
    expect(() =>
      parseSanadAcademicWrite({
        operation: "attendance_save",
        payload: {
          sheetId: id,
          rev: 0,
          reason: null,
          marks: [{ student_id: id, status: "approved" }],
        },
      }),
    ).toThrow();
  });
  it("refuses a student-edit bypass", () => {
    expect(() =>
      parseSanadAcademicWrite({
        operation: "student_edit",
        payload: { studentId: id, full_name: "اختبار" },
      }),
    ).toThrow();
  });
});
