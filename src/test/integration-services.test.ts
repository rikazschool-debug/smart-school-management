import { describe, expect, it } from "vitest";
import { hostOnly, isService, safeError, serviceState } from "@/lib/integration-services";
import { mqSections } from "@/components/support/calls-caps";
import { YEAR_PAGES } from "@/lib/workspace-year-model";
import { watiEnv } from "@/lib/integration-services.server";
import { EMPTY_FP, fpState } from "@/lib/fingerprint-status";

describe("connected services status", () => {
  it("a saved key alone is «configured», never «verified»", () => {
    expect(serviceState({ configured: true })).toBe("configured");
    expect(serviceState({ configured: true, lastTestOk: null, lastTestAt: null })).toBe(
      "configured",
    );
  });
  it("verified needs a passed test at or after the last configuration change", () => {
    expect(
      serviceState({
        configured: true,
        lastTestOk: true,
        lastTestAt: "2026-12-01T10:00:00Z",
        configuredAt: "2026-12-01T09:00:00Z",
      }),
    ).toBe("verified");
    expect(
      serviceState({
        configured: true,
        lastTestOk: true,
        lastTestAt: "2026-12-01T08:00:00Z",
        configuredAt: "2026-12-01T09:00:00Z",
      }),
    ).toBe("configured");
  });
  it("a failed last test is shown as failing; nothing saved is not configured", () => {
    expect(
      serviceState({
        configured: true,
        lastTestOk: false,
        lastTestAt: "2026-12-01T10:00:00Z",
      }),
    ).toBe("failing");
    expect(
      serviceState({
        configured: false,
        lastTestOk: true,
        lastTestAt: "2026-12-01T10:00:00Z",
      }),
    ).toBe("not_configured");
  });
});

describe("no credential ever reaches the browser", () => {
  it("errors drop auth headers, key query values and long tokens", () => {
    const out = safeError(
      "WATI 401 Bearer eyJhbGciOiJIUzI1NiJ9.abc ?key=s3cr3t-value&x=1 token abcdefghijklmnopqrstuvwxyz0123456789ABCD",
    );
    expect(out).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(out).not.toContain("s3cr3t-value");
    expect(out).not.toContain("abcdefghijklmnopqrstuvwxyz0123456789ABCD");
  });
  it("only the server host is shown, never the tenant path", () => {
    expect(hostOnly("https://live-mt-server.wati.io/1056520")).toBe("live-mt-server.wati.io");
  });
  it("WATI status reports booleans only", () => {
    const e = watiEnv({
      WATI_API_BASE_URL: "https://live-mt-server.wati.io/1",
      WATI_API_TOKEN: "t".repeat(40),
      WATI_WEBHOOK_SECRET: "w".repeat(30),
      WATI_CHANNEL: "9665",
    });
    expect(e).toEqual({
      keysSet: true,
      host: "live-mt-server.wati.io",
      channelSet: true,
      webhookSecretSet: true,
      accountTemplateSet: false,
    });
    expect(JSON.stringify(e)).not.toContain("tttt");
    expect(watiEnv({ WATI_API_BASE_URL: "https://x.wati.io" }).keysSet).toBe(false);
  });
});

describe("where the link is managed", () => {
  it("the calls section no longer has its own settings page", () => {
    expect(mqSections({ enabled: true, owner: true, export: true })).toEqual([
      "live",
      "calls",
      "followups",
      "reports",
    ]);
    expect(mqSections({ enabled: false, owner: true })).toEqual([]);
  });
  it("the integrations page does not follow the selected school year", () => {
    expect(YEAR_PAGES.has("integrations")).toBe(false);
  });
  it("only the existing services can be opened", () => {
    expect(isService("maqsam") && isService("wati") && isService("fingerprint")).toBe(true);
    expect(isService("other")).toBe(false);
  });
});

describe("fingerprint-devices link state", () => {
  it("a saved registry key alone is «configured», never «verified»", () => {
    expect(fpState({ ...EMPTY_FP, registry_key_set: true })).toBe("configured");
  });
  it("a completed sync is «verified»", () => {
    expect(
      fpState({
        ...EMPTY_FP,
        registry_key_set: true,
        last_sync_at: "2026-12-01T10:00:00Z",
      }),
    ).toBe("verified");
  });
  it("an error newer than the last successful sync is «failing»; an older one is not", () => {
    expect(
      fpState({
        ...EMPTY_FP,
        registry_key_set: true,
        last_sync_at: "2026-12-01T10:00:00Z",
        last_error_at: "2026-12-01T11:00:00Z",
      }),
    ).toBe("failing");
    expect(
      fpState({
        ...EMPTY_FP,
        registry_key_set: true,
        last_sync_at: "2026-12-01T12:00:00Z",
        last_error_at: "2026-12-01T11:00:00Z",
      }),
    ).toBe("verified");
  });
  it("without a registry key nothing is claimed, even with a past sync", () => {
    expect(fpState({ ...EMPTY_FP, last_sync_at: "2026-12-01T10:00:00Z" })).toBe("not_configured");
  });
});
