import { describe, expect, it } from "vitest";
import { lo } from "./ws28";
import { setLanguage } from "./index";

describe("lo()", () => {
  it("keeps the original Arabic locale untouched and switches only English", () => {
    setLanguage("ar");
    expect(lo("ar-SA")).toBe("ar-SA-u-nu-latn");
    expect(lo("ar-SA-u-ca-gregory-nu-latn")).toBe("ar-SA-u-ca-gregory-nu-latn");
    const d = new Date("2026-01-05T10:00:00Z");
    expect(d.toLocaleDateString(lo("ar-SA"))).toBe(d.toLocaleDateString("ar-SA-u-nu-latn"));
    setLanguage("en");
    expect(lo("ar-SA")).toBe("en-GB");
    setLanguage("ar");
  });
});
