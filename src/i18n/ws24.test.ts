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
