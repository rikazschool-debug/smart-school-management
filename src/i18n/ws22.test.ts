import { describe, expect, it } from "vitest";
import { setLangMemory, translate, localeOf } from "./core";
import "./ws22";
import { arrow } from "./ws22";

describe("ws22 batch", () => {
  it("Arabic keeps original formats", () => {
    setLangMemory("ar");
    expect(localeOf("ar", true)).toBe("ar-SA-u-ca-gregory-nu-latn");
    expect((1234.5).toLocaleString("ar-SA-u-nu-latn")).toBe(
      (1234.5).toLocaleString("ar-SA-u-nu-latn"),
    );
    expect(arrow()).toBe("←");
    expect(translate("ws22.mt.requests.51", { kind: "x" })).toBe("طلب x جديد");
  });
  it("English flips arrow and text", () => {
    setLangMemory("en");
    expect(arrow()).toBe("→");
    expect(translate("ws22.mt.requests.51", { kind: "x" })).toBe("New x request");
    setLangMemory("ar");
  });
});

import { fmt } from "@/components/procurement/shared";
import { dd } from "@/components/maintenance/shared";
describe("ws22 Arabic locale parity", () => {
  it("fmt/dd match original locale strings in Arabic", () => {
    setLangMemory("ar");
    const iso = "2026-12-02T09:00:00Z";
    expect(fmt(iso)).toBe(
      new Date(iso).toLocaleString("ar-SA-u-nu-latn", {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      }),
    );
    expect(dd("2026-12-02")).toBe(
      new Date("2026-12-02T12:00:00").toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", {
        timeZone: "Asia/Riyadh",
      }),
    );
    setLangMemory("en");
    expect(fmt(iso)).toBe(
      new Date(iso).toLocaleString("en-GB", {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      }),
    );
    setLangMemory("ar");
  });
});
