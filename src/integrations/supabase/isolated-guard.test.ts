import { describe, expect, it } from "vitest";
import {
  assertIsolatedRequestUrl,
  assertIsolatedSupabaseUrl,
  isolatedFetchInit,
  isLoopbackHttpUrl,
} from "./isolated-guard";

describe("fail-closed isolated Supabase targets", () => {
  it.each([
    "http://127.0.0.1:54321",
    "http://localhost:9999/auth/v1",
    "http://[::1]:5000/storage/v1",
  ])("accepts loopback %s", (value) => {
    expect(isLoopbackHttpUrl(value)).toBe(true);
    expect(() => assertIsolatedSupabaseUrl(value, true)).not.toThrow();
  });

  it.each([
    "https://czoaudsfbinpkwqsmhrd.supabase.co",
    "http://example.test",
    "https://127.0.0.1:54321",
    "http://user:pass@127.0.0.1:54321",
    "not-a-url",
  ])("refuses unsafe target %s", (value) => {
    expect(() => assertIsolatedSupabaseUrl(value, true)).toThrow(/loopback/);
  });

  it("does not change the normal connected-app configuration", () => {
    expect(() =>
      assertIsolatedSupabaseUrl("https://czoaudsfbinpkwqsmhrd.supabase.co", false),
    ).not.toThrow();
    expect(isolatedFetchInit(undefined, false)).toBeUndefined();
  });

  it("checks actual request URLs and refuses redirect-based escape", () => {
    expect(() => assertIsolatedRequestUrl("https://example.test/auth/v1/user", true)).toThrow(
      /loopback/,
    );
    expect(isolatedFetchInit({ method: "GET" }, true)).toMatchObject({
      redirect: "error",
    });
  });
});
