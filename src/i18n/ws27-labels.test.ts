import { beforeEach, describe, expect, it } from "vitest";
import { localeOf, setLangMemory } from "./core";
import {
  DAY_STATUS,
  KIND,
  MOVE_KIND,
  PICKUP_STATUS,
  RECORD_HEADERS,
  hm,
  recordRow,
} from "@/lib/attendance";
import { DAY_NAMES } from "@/lib/schedule";
import { UNAV_KIND } from "@/lib/timetable-model";
import {
  dayNamesL,
  dayStatusL,
  hmL,
  localeArSA,
  moveKindL,
  pickupKindL,
  pickupStatusL,
  recordHeadersL,
  recordRowL,
  unavKindL,
} from "./ws27-labels";

const TS = "2026-11-30T08:12:18.486Z";

beforeEach(() => setLangMemory("ar"));

describe("ws/27 label adapters: Arabic output stays identical to the shared originals", () => {
  it("day status / movement / pickup labels match the shared maps byte-for-byte", () => {
    for (const k of Object.keys(DAY_STATUS)) expect(dayStatusL(k)).toBe(DAY_STATUS[k]);
    for (const k of Object.keys(MOVE_KIND)) expect(moveKindL(k)).toBe(MOVE_KIND[k]);
    for (const k of Object.keys(KIND)) expect(pickupKindL(k)).toBe(KIND[k]);
    for (const k of Object.keys(PICKUP_STATUS)) expect(pickupStatusL(k)).toBe(PICKUP_STATUS[k]);
    for (const k of Object.keys(UNAV_KIND))
      expect(unavKindL(k)).toBe((UNAV_KIND as Record<string, string>)[k]);
  });
  it("time formatting delegates to the shared hm()", () => {
    expect(hmL(TS)).toBe(hm(TS));
    expect(hmL(null)).toBe(hm(null));
  });
  it("record export headers and rows are the shared ones", () => {
    expect(recordHeadersL()).toBe(RECORD_HEADERS);
    const row = {
      date: "2026-11-30",
      student_name: "Test",
      section: "5-A",
      status: "late",
      late_minutes: 7,
      first_in_at: TS,
      source: "scan",
      note: "n",
    };
    expect(recordRowL(row)).toEqual(recordRow(row));
  });
  it("weekday names keep the shared order and text", () => {
    expect(dayNamesL()).toBe(DAY_NAMES);
  });
  it("locale helpers reproduce the original locale strings under ar", () => {
    expect(localeOf()).toBe("ar-SA-u-nu-latn");
    expect(localeOf(undefined, true)).toBe("ar-SA-u-ca-gregory-nu-latn");
    expect(localeArSA()).toBe("ar-SA-u-nu-latn");
    // Call sites that used plain "ar-SA" must format identically through localeArSA().
    const opts: Intl.DateTimeFormatOptions = {
      hour: "2-digit",
      minute: "2-digit",
    };
    expect(new Date(TS).toLocaleTimeString(localeArSA(), opts)).toBe(
      new Date(TS).toLocaleTimeString("ar-SA-u-nu-latn", opts),
    );
    expect(new Date(TS).toLocaleString(localeArSA())).toBe(
      new Date(TS).toLocaleString("ar-SA-u-nu-latn"),
    );
  });
});

describe("ws/27 label adapters: English output", () => {
  beforeEach(() => setLangMemory("en"));
  it("labels switch to English", () => {
    expect(dayStatusL("present")).toBe("Present");
    expect(dayStatusL("in_school_absent")).toBe("Entered school and did not attend class");
    expect(moveKindL("in")).toBe("Entry");
    expect(moveKindL("out")).toBe("Exit");
    expect(pickupKindL("quick")).toBe("Quick pickup");
    expect(pickupStatusL("handed_over")).toBe("Handed over");
    expect(unavKindL("last2")).toBe("Last two periods");
    expect(dayNamesL()[0]).toBe("Sunday");
    expect(recordHeadersL()).toContain("Status");
  });
  it("time formatting uses the English clock", () => {
    expect(hmL(TS)).toMatch(/^\d{2}:\d{2}$/);
    expect(hmL(null)).toBe("—");
    expect(localeArSA()).toBe("en-GB");
  });
  it("unknown keys fall back like the original maps", () => {
    expect(dayStatusL("weird")).toBe("weird");
    expect(recordRowL({ status: "weird" })[3]).toBe("weird");
  });
});
