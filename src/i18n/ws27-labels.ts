// Web batch ws/27: locale-aware adapters over the shared Arabic label maps in
// src/lib/attendance.ts, src/lib/schedule.ts and src/lib/timetable-model.ts.
// Contract: when the language is "ar" every helper returns EXACTLY what the
// original shared map/function produced (Arabic + light stay identical);
// only the English output is new.

import { getLang, localeOf } from "./core";
import {
  DAY_STATUS,
  DAY_SOURCE,
  KIND,
  MOVE_KIND,
  PICKUP_STATUS,
  RECORD_HEADERS,
  hm as hmAr,
  recordRow as recordRowAr,
} from "@/lib/attendance";
import { DAY_NAMES, slotLabel as slotLabelAr } from "@/lib/schedule";
import { UNAV_KIND } from "@/lib/timetable-model";

const isAr = () => getLang() === "ar";

/** Preserve language and calendar; display Western digits everywhere. */
export const localeArSA = () => (isAr() ? "ar-SA-u-nu-latn" : localeOf());

const EN_DAY_STATUS: Record<string, string> = {
  present: "Present",
  late: "Late",
  pending_review: "Absence needing review",
  absent: "Absent",
  excused: "Excused",
  in_school_absent: "Entered school and did not attend class",
};
export const dayStatusL = (s: string) =>
  isAr() ? (DAY_STATUS[s] ?? s) : (EN_DAY_STATUS[s] ?? DAY_STATUS[s] ?? s);

const EN_DAY_SOURCE: Record<string, string> = {
  scan: "Scan",
  manual: "Manual",
  review: "Review",
  class: "Class sheet",
};

const EN_MOVE_KIND: Record<string, string> = {
  in: "Entry",
  out: "Exit",
  return: "Return",
};
export const moveKindL = (k: string) =>
  isAr() ? (MOVE_KIND[k] ?? k) : (EN_MOVE_KIND[k] ?? MOVE_KIND[k] ?? k);

const EN_KIND: Record<string, string> = {
  quick: "Quick pickup",
  permission: "Permission",
};
export const pickupKindL = (k: string) => (isAr() ? (KIND[k] ?? k) : (EN_KIND[k] ?? KIND[k] ?? k));

const EN_PICKUP_STATUS: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  approved: "Approved",
  rejected: "Rejected",
  arrived: "Recipient arrived",
  preparing: "Preparing",
  ready: "Ready",
  handed_over: "Handed over",
  cancelled: "Cancelled",
};
export const pickupStatusL = (s: string) =>
  isAr() ? (PICKUP_STATUS[s] ?? s) : (EN_PICKUP_STATUS[s] ?? PICKUP_STATUS[s] ?? s);

/** hh:mm in Asia/Riyadh. ar: exactly the shared hm(); en: English 24h clock. */
export const hmL = (t?: string | null) =>
  isAr()
    ? hmAr(t)
    : t
      ? new Date(t).toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Riyadh",
        })
      : "—";

export const recordHeadersL = () =>
  isAr()
    ? RECORD_HEADERS
    : ["Date", "Student", "Section", "Status", "Late minutes", "Entry time", "Source", "Note"];

type DayRow = Parameters<typeof recordRowAr>[0];
/** Same row shape as the shared recordRow(); ar delegates to it unchanged. */
export const recordRowL = (d: DayRow) =>
  isAr()
    ? recordRowAr(d)
    : [
        d.date ?? "",
        d.student_name ?? "",
        d.section ?? "",
        EN_DAY_STATUS[d.status ?? ""] ?? d.status ?? "",
        d.late_minutes || "",
        hmL(d.first_in_at),
        EN_DAY_SOURCE[d.source ?? ""] ?? "Review",
        d.note ?? "",
      ];

const EN_DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Weekday names, index 0 = Sunday (same order as the shared DAY_NAMES). */
export const dayNamesL = () => (isAr() ? DAY_NAMES : EN_DAY_NAMES);

const EN_UNAV_KIND: Record<string, string> = {
  day: "Full day",
  period: "Specific period",
  first: "First period",
  last: "Last period",
  last2: "Last two periods",
};
export const unavKindL = (k: string) =>
  isAr()
    ? ((UNAV_KIND as Record<string, string>)[k] ?? k)
    : (EN_UNAV_KIND[k] ?? (UNAV_KIND as Record<string, string>)[k] ?? k);

/** Shared slotLabel(); under en the "no subject" fallback becomes English. DB subject names pass through unchanged. */
export const slotLabelL = (s: Parameters<typeof slotLabelAr>[0]) => {
  const l = slotLabelAr(s);
  return !isAr() && l.subject === "مقرر" ? { ...l, subject: "Course" } : l;
};
