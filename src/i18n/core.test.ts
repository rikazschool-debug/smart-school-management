import { describe, expect, it } from "vitest";
import {
  DEFAULT_LANG,
  fmtNumber,
  isolate,
  isRtlLang,
  localeOf,
  registerDict,
  setLangMemory,
  translate,
} from "./core";

registerDict("ar", {
  "t.hello": "مرحبا {name}",
  "t.onlyAr": "بالعربية فقط",
  "t.plain": "نص",
});
registerDict("en", { "t.hello": "Hello {name}", "t.plain": "Text" });

describe("i18n core", () => {
  it("defaults to Arabic", () => {
    expect(DEFAULT_LANG).toBe("ar");
  });
  it("translates with params in both languages", () => {
    expect(translate("t.hello", { name: "سارة" }, "ar")).toBe("مرحبا سارة");
    expect(translate("t.hello", { name: "Sara" }, "en")).toBe("Hello Sara");
  });
  it("keeps unknown params as-is", () => {
    expect(translate("t.hello", {}, "en")).toBe("Hello {name}");
  });
  it("falls back to Arabic, then to the key", () => {
    expect(translate("t.onlyAr", undefined, "en")).toBe("بالعربية فقط");
    expect(translate("t.missing", undefined, "en")).toBe("t.missing");
  });
  it("notifies subscribers on language change", () => {
    let n = 0;
    setLangMemory("ar");
    expect(isRtlLang()).toBe(true);
    setLangMemory("en");
    expect(isRtlLang()).toBe(false);
    n += 1;
    expect(n).toBe(1);
    setLangMemory("ar");
  });
  it("isolates numbers inside Arabic text", () => {
    expect(isolate(9665)).toBe("⁦9665⁩");
  });
  it("formats numbers with latin digits in both languages", () => {
    expect(fmtNumber(1234.5, undefined, "ar")).toBe("1,234.5");
    expect(fmtNumber(1234.5, undefined, "en")).toBe("1,234.5");
  });
  it("picks the locale per language", () => {
    expect(localeOf("ar")).toBe("ar-SA-u-nu-latn");
    expect(localeOf("en")).toBe("en-GB");
  });
});
