import { describe, expect, it } from "vitest";
import {
  apiParameters,
  bearer,
  readApiBody,
  apiPath,
  keyEnv,
  webhookDispatchUrl,
  webhookUrlOk,
} from "@/lib/api-gateway";

describe("webhook target guard", () => {
  it("accepts a public https host", () =>
    expect(webhookUrlOk("https://example.com/rikaz-hook")).toBe(true));
  it("refuses plain http", () => expect(webhookUrlOk("http://example.com/x")).toBe(false));
  it("refuses IP literals", () => expect(webhookUrlOk("https://10.0.0.1/x")).toBe(false));
  it("refuses localhost and internal names", () => {
    expect(webhookUrlOk("https://localhost/x")).toBe(false);
    expect(webhookUrlOk("https://db.internal/x")).toBe(false);
  });
  it("refuses non-default ports and credentials", () => {
    expect(webhookUrlOk("https://example.com:8443/x")).toBe(false);
    expect(webhookUrlOk("https://u:p@example.com/x")).toBe(false);
  });
  it("dispatches only to an exact server-approved HTTPS origin", () => {
    expect(
      webhookDispatchUrl("https://hooks.example.com/rikaz", ["https://hooks.example.com"]),
    ).toBe("https://hooks.example.com/rikaz");
    expect(
      webhookDispatchUrl("https://hooks.example.com.evil.test/rikaz", [
        "https://hooks.example.com",
      ]),
    ).toBeNull();
    expect(
      webhookDispatchUrl("https://other.example.com/rikaz", ["https://hooks.example.com"]),
    ).toBeNull();
  });
  it("fails closed without an allowlist and rejects malformed allowed origins", () => {
    expect(webhookDispatchUrl("https://hooks.example.com/rikaz", [])).toBeNull();
    expect(
      webhookDispatchUrl("https://hooks.example.com/rikaz", [
        "http://hooks.example.com",
        "https://hooks.example.com/path",
      ]),
    ).toBeNull();
  });
});
describe("api keys and paths", () => {
  it("reads the environment from the prefix", () => {
    expect(keyEnv("rk_live_" + "a".repeat(43))).toBe("live");
    expect(keyEnv("rk_test_" + "a".repeat(43))).toBe("test");
    expect(keyEnv("sk_" + "a".repeat(43))).toBeNull();
  });
  it("allows at most resource/id", () => {
    expect(apiPath("students/abc")).toEqual(["students", "abc"]);
    expect(apiPath("a/b/c")).toBeNull();
    expect(apiPath("students/../x")).toBeNull();
  });
});

describe("unambiguous tenant parameters", () => {
  it("rejects conflicting selectors or competing credentials", () => {
    expect(apiParameters(new URLSearchParams("school=A&School=B"))).toBeNull();
    expect(apiParameters(new URLSearchParams("org=A&%6frg=B"))).toBeNull();
    expect(apiParameters(new URLSearchParams("school=A&page=2"))).toEqual({
      school: "A",
      page: "2",
    });
    expect(bearer(new Headers({ authorization: "Bearer A", "x-api-key": "B" }))).toBe("");
    expect(bearer(new Headers({ "x-api-key": "B" }))).toBe("B");
  });
  it("checks actual UTF-8 payload bytes even without Content-Length", async () => {
    const request = () => new Request("https://example.invalid/", { method: "POST", body: "أب" });
    expect(await readApiBody(request(), 4)).toBe("أب");
    expect(await readApiBody(request(), 3)).toBeNull();
  });
});
