import { describe, it, expect } from "vitest";
import { setLangMemory } from "./core";
import { arLoc, flowArrow } from "@/components/automation/lazy";
import { fmt } from "@/components/automation/lib";

describe("ws20 locale", () => {
  it("Arabic output equals the original ar-SA formatting", () => {
    setLangMemory("ar");
    const iso = "2026-03-05T09:30:00Z";
    expect(fmt(iso)).toBe(
      new Date(iso).toLocaleString("ar-SA-u-nu-latn", {
        timeZone: "Asia/Riyadh",
        dateStyle: "short",
        timeStyle: "short",
      }),
    );
    expect(arLoc("ar-SA-u-nu-latn")).toBe("ar-SA-u-nu-latn");
    expect(flowArrow()).toBe("←");
  });
  it("English switches locale and arrow", () => {
    setLangMemory("en");
    expect(arLoc("ar-SA")).toBe("en-GB");
    expect(flowArrow()).toBe("→");
    setLangMemory("ar");
  });
});
