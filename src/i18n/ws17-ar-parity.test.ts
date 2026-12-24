import { describe, expect, it } from "vitest";
import { setLangMemory } from "./core";
import "./ws17";
import { dtm, mins, tm } from "@/components/hr/attendance";
import { daysTxt } from "@/components/hr/leave";

/**
 * ws/17 parity contract: in Arabic mode every formatted value must be
 * byte-identical to what the original (pre-i18n) call sites produced.
 * Each expectation repeats the ORIGINAL expression verbatim on purpose.
 */
describe("ws17 Arabic output parity", () => {
  it("tm matches the original toLocaleTimeString call", () => {
    setLangMemory("ar");
    const s = "2026-11-30T08:05:00+03:00";
    expect(tm(s)).toBe(
      new Date(s).toLocaleTimeString("ar-SA-u-nu-latn", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Riyadh",
      }),
    );
    expect(tm(null)).toBe("—");
  });
  it("dtm matches the original toLocaleString call", () => {
    setLangMemory("ar");
    const s = "2026-11-30T08:05:00+03:00";
    expect(dtm(s)).toBe(
      new Date(s).toLocaleString("ar-SA-u-nu-latn", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Riyadh",
      }),
    );
  });
  it("mins and daysTxt match the original Arabic strings", () => {
    setLangMemory("ar");
    expect(mins(95)).toBe(`${Math.floor(95 / 60)}س ${95 % 60}د`);
    expect(mins(0)).toBe("0");
    expect(daysTxt(3)).toBe(`${Number(3)} يوم`);
  });
});
