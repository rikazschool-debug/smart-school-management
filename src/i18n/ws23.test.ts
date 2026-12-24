import { describe, expect, it } from "vitest";
import { setLangMemory } from "./core";
import { fmtDateOnly, fmtDateTime, timeLabel, KIND_LABEL } from "./ws23";

describe("ws23 formatting", () => {
  const iso = "2026-11-30T09:15:00Z";
  it("Arabic output is byte-identical to the previous toLocale calls", () => {
    setLangMemory("ar");
    expect(fmtDateTime(iso)).toBe(new Date(iso).toLocaleString("ar-u-nu-latn"));
    expect(fmtDateTime(iso, "ar-SA")).toBe(new Date(iso).toLocaleString("ar-SA-u-nu-latn"));
    expect(fmtDateTime(iso, "ar-SA", true)).toBe(
      new Date(iso).toLocaleString("ar-SA-u-nu-latn", {
        timeZone: "Asia/Riyadh",
      }),
    );
    expect(fmtDateOnly(iso)).toBe(new Date(iso).toLocaleDateString("ar-u-nu-latn"));
    expect(fmtDateOnly(iso, "ar-SA")).toBe(new Date(iso).toLocaleDateString("ar-SA-u-nu-latn"));
    const old = new Date("2020-01-05T10:00:00Z");
    expect(timeLabel(old.toISOString())).toBe(
      old.toLocaleDateString("ar-u-nu-latn", {
        day: "numeric",
        month: "short",
      }),
    );
    expect(KIND_LABEL["family"]).toBe("تواصل أسرة");
  });
  it("English uses en-GB and English labels", () => {
    setLangMemory("en");
    expect(fmtDateTime(iso)).toMatch(/Nov 2026/);
    expect(KIND_LABEL["family"]).toBe("Family contact");
    setLangMemory("ar");
  });
});
