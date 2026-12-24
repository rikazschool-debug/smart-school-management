import { describe, expect, it } from "vitest";
import "./dict";
import { translate } from "./core";
import { trv } from "./ws24";

const KEYS = ["ws24.keys.1", "ws24.calls.700", "ws24.ticketmodel.nameMax"];

describe("ws24 dictionary", () => {
  it("has English for the sampled keys and keeps Arabic as default", () => {
    for (const k of KEYS) {
      expect(translate(k, undefined, "en")).not.toBe(k);
      expect(translate(k, undefined, "ar")).not.toBe(k);
      expect(translate(k, undefined, "en")).not.toMatch(/[\u0600-\u06FF]/);
    }
  });
  it("substitutes params", () => {
    expect(translate("ws24.calls.700", { assignee: "Sara" }, "en")).toContain("Sara");
  });
  it("trv returns the stored Arabic value when no translation exists", () => {
    expect(trv("نص غير موجود")).toBe("نص غير موجود");
    expect(trv("المالية")).toBe("المالية");
  });
});

import { setLangMemory } from "./core";
import { arw, loc } from "./ws24";

describe("ws24 language-dependent formatting", () => {
  it("keeps the exact original Arabic locales and arrow in Arabic", () => {
    setLangMemory("ar");
    expect(loc("ar-SA")).toBe("ar-SA-u-nu-latn");
    expect(loc("ar")).toBe("ar-u-nu-latn");
    expect(loc("ar-SA-u-ca-gregory-nu-latn")).toBe("ar-SA-u-ca-gregory-nu-latn");
    expect(arw()).toBe("←");
    expect(
      new Date("2026-03-01T10:00:00Z").toLocaleString(loc("ar-SA"), {
        timeZone: "Asia/Riyadh",
      }),
    ).toBe(
      new Date("2026-03-01T10:00:00Z").toLocaleString("ar-SA-u-nu-latn", {
        timeZone: "Asia/Riyadh",
      }),
    );
  });
  it("switches to en-GB and a left-to-right arrow in English", () => {
    setLangMemory("en");
    expect(loc("ar-SA")).toBe("en-GB");
    expect(arw()).toBe("→");
    setLangMemory("ar");
  });
});
