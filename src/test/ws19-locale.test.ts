import { afterEach, describe, expect, it } from "vitest";
import { setLangMemory } from "@/i18n/core";
import { lc } from "@/i18n/ws19-locale";

const d = new Date("2026-11-30T08:09:00Z");
describe("ws19 locale: Arabic output identical to original code", () => {
  afterEach(() => setLangMemory("ar"));
  it("ar returns the original locale strings, so formatting is byte-identical", () => {
    setLangMemory("ar");
    for (const o of ["ar-SA-u-ca-gregory-nu-latn", "ar-SA-u-ca-gregory", "ar-SA", "ar"])
      expect(new Intl.DateTimeFormat(lc(o)).resolvedOptions().numberingSystem).toBe("latn");
    const opts: Intl.DateTimeFormatOptions = {
      timeZone: "Asia/Riyadh",
      dateStyle: "medium",
      timeStyle: "short",
    };
    expect(new Intl.DateTimeFormat(lc("ar-SA-u-ca-gregory-nu-latn"), opts).format(d)).toBe(
      new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", opts).format(d),
    );
    expect(d.toLocaleString(lc("ar-SA"), opts)).toBe(d.toLocaleString("ar-SA-u-nu-latn", opts));
  });
  it("en switches to en-GB", () => {
    setLangMemory("en");
    expect(lc("ar-SA")).toBe("en-GB");
  });
});
