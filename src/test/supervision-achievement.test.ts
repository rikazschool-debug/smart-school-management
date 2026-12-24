import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENT_KEYS,
  achievementRecords,
  achievementRows,
} from "@/components/supervision/achievement-model";
import type { SvRecord } from "@/components/supervision/model";

const record = (id: string, key: string, school = "school-a"): SvRecord => ({
  id,
  school_id: school,
  school,
  form_key: key,
  form_version: 3,
  title: key,
  author: "author",
  author_id: "author-id",
  handler: null,
  teacher: "teacher",
  teacher_id: "teacher-id",
  status: "submitted",
  needs_reason: null,
  submitted_at: "2026-12-04T21:00:00Z",
  approved_at: null,
  approver: null,
  teacher_ack_at: null,
  teacher_comment: "private comment",
  teacher_comment_at: null,
  rev: 1,
  updated_at: "2026-12-04T21:00:00Z",
  can_work: false,
  can_approve: false,
  can_reopen: false,
  is_teacher: true,
  needs_handover: false,
  assignment_id: null,
});
const empty = { school: "", key: "", status: "", query: "" };
describe("achievement documents in learning outcomes", () => {
  it("includes precisely the eight achievement form kinds and excludes unrelated visits", () => {
    const rows = ACHIEVEMENT_KEYS.map((key, i) => record(String(i), key));
    expect(
      achievementRecords([...rows, record("visit", "teacher_followup_card")], empty).map(
        (r) => r.form_key,
      ),
    ).toEqual([
      "achievement_plan",
      "achievement_diagnosis",
      "enrichment_tracking",
      "remedial_student_card",
      "achievement_change_card",
      "results_decision_log",
      "achievement_final_report",
      "trip_report",
    ]);
  });
  it("keeps school A reports separate from school B", () => {
    expect(
      achievementRecords(
        [record("a", "achievement_plan"), record("b", "achievement_plan", "school-b")],
        { ...empty, school: "school-a" },
      ).map((r) => r.id),
    ).toEqual(["a"]);
  });
  it("does not export private comments or invent a measurement from a document", () => {
    const rows = achievementRows(
      [record("a", "achievement_diagnosis")],
      (s) => s,
      (d) => d,
    );
    expect(rows).toEqual([
      [
        "achievement_diagnosis",
        "school-a",
        "teacher",
        "submitted",
        "3",
        "author",
        "2026-12-04T21:00:00Z",
      ],
    ]);
    expect(rows.flat()).not.toContain("private comment");
  });
  it("applies form, status and search filters together", () => {
    const a = record("a", "achievement_plan");
    expect(
      achievementRecords(
        [a, { ...a, id: "draft", status: "draft" }, record("other", "trip_report")],
        {
          ...empty,
          key: "achievement_plan",
          status: "submitted",
          query: "teacher",
        },
      ).map((r) => r.id),
    ).toEqual(["a"]);
  });
});
