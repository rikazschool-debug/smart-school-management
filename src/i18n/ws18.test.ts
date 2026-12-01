import { describe, expect, it } from "vitest";
import { localeOf } from "./core";
import { ar, en } from "./ws18";

const ph = (s: string) => (s.match(/\{[^}]+\}/g) ?? []).sort().join(",");

describe("ws18 dictionary", () => {
  it("has the same keys in ar and en", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ar).sort());
  });
  it("keeps placeholders identical", () => {
    for (const k of Object.keys(ar)) expect(ph(en[k] ?? ""), k).toBe(ph(ar[k] ?? ""));
  });
  it("keeps Arabic locale output unchanged", () => {
    expect(localeOf("ar")).toBe("ar-SA-u-nu-latn");
    expect(ar["w18.arrow"]).toBe("←");
    expect(en["w18.arrow"]).toBe("���");
  });
  it("keeps Arabic calendar and nav labels unchanged", () => {
    expect(ar["dg.1"]).toBe("يناير");
    expect(ar["dh.1"]).toBe("محرم");
    expect(ar["nv.2"]).toBe("ملفات الموظفين");
    expect(en["nv.2"]).toBe("Employee files");
  });
});
