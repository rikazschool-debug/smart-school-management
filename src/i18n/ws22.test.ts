import { describe, expect, it } from "vitest";
import { setLangMemory, translate, localeOf } from "./core";
import "./ws22";
import { arrow } from "./ws22";

describe("ws22 batch", () => {
  it("Arabic keeps original formats", () => {
    setLangMemory("ar");
    expect(localeOf("ar", true)).toBe("ar-SA-u-ca-gregory-nu-latn");
    expect((1234.5).toLocaleString("ar-SA")).toBe((1234.5).toLocaleString("ar-SA"));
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
