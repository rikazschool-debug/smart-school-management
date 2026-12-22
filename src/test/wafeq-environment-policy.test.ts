import { describe, expect, it } from "vitest";
import {
  isWafeqTestDemo,
  requireWafeqTestDemo,
  wafeqDiscoveryEnvironment,
  wafeqEnvironmentPair,
} from "../lib/wafeq/environment";

const testBackend = "https://czoaudsfbinpkwqsmhrd.supabase.co";
const productionBackend = "https://api.kalmalki.com";

describe("Wafeq deployment environment separation", () => {
  it("accepts only Demo credentials on the approved test backend", () => {
    expect(wafeqEnvironmentPair(testBackend, "demo")).toBe("test-demo");
    expect(isWafeqTestDemo(testBackend, "demo")).toBe(true);
    expect(() => requireWafeqTestDemo(testBackend, "demo")).not.toThrow();
  });

  it.each(["live", "test", "unknown", null, undefined])(
    "rejects %s on the test backend",
    (environment) => {
      expect(isWafeqTestDemo(testBackend, environment)).toBe(false);
      expect(() => requireWafeqTestDemo(testBackend, environment)).toThrow("wafeq_test_demo_only");
    },
  );

  it("recognizes a future production pair without opening the current read gate", () => {
    expect(wafeqEnvironmentPair(productionBackend, "live")).toBe("production-live");
    expect(isWafeqTestDemo(productionBackend, "live")).toBe(false);
    expect(() => requireWafeqTestDemo(productionBackend, "live")).toThrow("wafeq_test_demo_only");
  });

  it("rejects Demo credentials on production and live credentials on an unknown backend", () => {
    expect(wafeqEnvironmentPair(productionBackend, "demo")).toBe("mixed");
    expect(wafeqEnvironmentPair("https://unapproved.example", "live")).toBe("unknown");
    expect(isWafeqTestDemo(productionBackend, "demo")).toBe(false);
    expect(isWafeqTestDemo("https://unapproved.example", "demo")).toBe(false);
  });

  it("never discovers provider credentials outside the test deployment", () => {
    expect(wafeqDiscoveryEnvironment(testBackend)).toBe("demo");
    expect(wafeqDiscoveryEnvironment(productionBackend)).toBeNull();
    expect(wafeqDiscoveryEnvironment(undefined)).toBeNull();
  });
});
