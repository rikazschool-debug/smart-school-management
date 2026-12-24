import { afterEach, describe, expect, it } from "vitest";
import { setLangMemory } from "./core";
import { arrow, dateShort, monthHeading } from "./ws25-fmt";

describe("ws25 formatters keep Arabic output identical to the original code", () => {
  afterEach(() => setLangMemory("ar"));
  it("ar: same as toLocaleDateString('ar-SA-u-nu-latn') and gregory month heading", () => {
    setLangMemory("ar");
    const d = "2026-11-20T10:00:00Z";
    expect(dateShort(d)).toBe(new Date(d).toLocaleDateString("ar-SA-u-nu-latn"));
    expect(monthHeading("2026-11-01")).toBe(
      new Date("2026-11-01").toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", {
        month: "long",
        year: "numeric",
      }),
    );
    expect(arrow()).toBe("←");
  });
  it("en: gregorian en-GB and a left-to-right arrow", () => {
    setLangMemory("en");
    expect(dateShort("2026-11-20T10:00:00Z")).toBe("20/11/2026");
    expect(monthHeading("2026-11-01")).toBe("November 2026");
    expect(arrow()).toBe("→");
  });
});
