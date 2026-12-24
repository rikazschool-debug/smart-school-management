// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { bankNotificationOrigin, bankTransportApproved } from "@/lib/banking/environment-policy";
import { snbProfileDraft, snbProfileSchema } from "@/lib/banking/snb-profile";
import { configuredAdapter } from "@/lib/banking/configured-adapter.server";
import { validateDatabaseTarget } from "../../ops/banking-vps/database.mjs";
import { configuration } from "../../ops/banking-vps/runtime.mjs";
import { gatewayHandler } from "../../ops/banking-vps/gateway.mjs";
import { runSyncScheduler, runSyncTurn } from "@/lib/banking/sync.server";
import type { ConnectionRuntime } from "@/lib/banking/types";

afterEach(() => vi.unstubAllEnvs());
describe("production configuration is distinct from bank execution", () => {
  it("keeps production network closed unless exact backend, environment and operational approval agree", () => {
    const approved = {
      SUPABASE_URL: "https://api.kalmalki.com",
      BANK_ENVIRONMENT: "production",
      RIKAZ_BANK_PRODUCTION_TRANSPORT_APPROVED: "1",
    };
    expect(bankTransportApproved("production", approved)).toBe(true);
    for (const patch of [
      { RIKAZ_BANK_PRODUCTION_TRANSPORT_APPROVED: "0" },
      { BANK_ENVIRONMENT: "test" },
      { SUPABASE_URL: "https://czoaudsfbinpkwqsmhrd.supabase.co" },
      { SUPABASE_URL: "https://api.kalmalki.com.evil.invalid" },
    ])
      expect(bankTransportApproved("production", { ...approved, ...patch })).toBe(false);
    expect(bankTransportApproved("production", {})).toBe(false);
    expect(bankTransportApproved("test", approved)).toBe(false);
  });
  it("uses separate immutable callback origins", () => {
    expect(bankNotificationOrigin("production")).toBe("https://banking.kalmalki.com");
    expect(bankNotificationOrigin("test")).toBe("https://banking-test.kalmalki.com");
    expect(snbProfileSchema.parse(snbProfileDraft("production")).transport).toBe("bank-production");
    expect(snbProfileDraft().transport).toBe("bank-uat");
  });
  it("rejects test database credentials on production and vice versa", () => {
    const prod = "postgresql://rikaz_bank_prod_login:fake@bank-db.kalmalki.internal:5432/postgres";
    const test =
      "postgresql://limited.czoaudsfbinpkwqsmhrd:fake@aws-0-eu-west-3.pooler.supabase.com/postgres";
    expect(validateDatabaseTarget(prod, "production")).toBe(prod);
    expect(validateDatabaseTarget(test)).toBe(test);
    expect(() => validateDatabaseTarget(prod)).toThrow();
    expect(() => validateDatabaseTarget(test, "production")).toThrow();
    expect(() =>
      validateDatabaseTarget(prod.replace("rikaz_bank_prod_login", "postgres"), "production"),
    ).toThrow();
    expect(() => validateDatabaseTarget(prod + "?sslmode=disable", "production")).toThrow();
    expect(() =>
      validateDatabaseTarget(prod.replace("bank-db.kalmalki.internal", "127.0.0.1"), "production"),
    ).toThrow();
  });
  it("refuses enabling a production runtime without independent operational approval", () => {
    expect(() => configuration({ BANK_ENVIRONMENT: "production" })).toThrow(
      "production_configuration_not_prepared",
    );
    expect(() =>
      configuration({
        BANK_ENVIRONMENT: "production",
        BANK_PRODUCTION_CONFIGURATION_READY: "1",
        BANK_ENABLED: "1",
      }),
    ).toThrow("production_transport_not_approved");
    expect(() =>
      configuration({
        BANK_ENVIRONMENT: "production",
        BANK_PRODUCTION_CONFIGURATION_READY: "1",
        SUPABASE_URL: "https://czoaudsfbinpkwqsmhrd.supabase.co",
      }),
    ).toThrow("backend_refused");
  });
  it("does not claim jobs, load secrets or call an adapter while production execution is closed", async () => {
    vi.stubEnv("SUPABASE_URL", "https://api.kalmalki.com");
    vi.stubEnv("BANK_ENVIRONMENT", "production");
    vi.stubEnv("RIKAZ_BANK_PRODUCTION_TRANSPORT_APPROVED", "0");
    const rpc = vi.fn(),
      adapter = vi.fn();
    expect((await runSyncTurn("production", undefined, rpc, adapter)).state).toBe(
      "environment_refused",
    );
    expect((await runSyncScheduler("production", rpc)).state).toBe("environment_refused");
    const rt = {
      environment: "production",
      protocolConfig: snbProfileDraft("production"),
      missing: [],
    } as unknown as ConnectionRuntime;
    await expect(configuredAdapter("SNB", rt)).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
    expect(adapter).not.toHaveBeenCalled();
  });
  it("paused production gateway answers without any database or bank request", async () => {
    const rpc = vi.fn();
    const config = {
      url: "https://api.kalmalki.com",
      key: "",
      database: "",
      environment: "production" as const,
      enabled: false,
      isolated: false,
    };
    const handle = gatewayHandler(config, rpc);
    for (const path of [
      "/healthz",
      "/api/public/bank/notify/00000000-0000-0000-0000-000000000000",
      "/api/private/bank/transport/00000000-0000-0000-0000-000000000000",
    ])
      expect(
        (
          await handle(
            new Request("https://banking.kalmalki.com" + path, {
              method: "POST",
              body: "{}",
            }),
          )
        ).status,
      ).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("refuses a runtime whose job belongs to another environment before adapter setup", async () => {
    const adapter = vi.fn(),
      calls: string[] = [];
    const rpc = async <T>(name: string) => {
      calls.push(name);
      if (name === "_bank_sync_claim")
        return { id: "synthetic-job", lease_token: "synthetic-lease" } as T;
      if (name === "_bank_sync_runtime")
        return {
          job: { environment: "production" },
          runtime: { environment: "test" },
        } as T;
      return "failed" as T;
    };
    expect((await runSyncTurn("test", undefined, rpc, adapter)).state).toBe("failed");
    expect(adapter).not.toHaveBeenCalled();
    expect(calls).not.toContain("_bank_sync_commit");
  });
});
