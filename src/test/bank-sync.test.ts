import { describe, it, expect } from "vitest";
import { MockBankAdapter } from "../lib/banking/adapters";
import { BankAdapterError, type NormalizedTxn } from "../lib/banking/types";
import { runSyncTurn, runSyncScheduler, syncError, type SyncRpc } from "../lib/banking/sync.server";
const t = (id: string): NormalizedTxn => ({
  bankTxnId: id,
  source: "mock",
  amount: "1.01",
  currency: "SAR",
  direction: "in",
  account: { iban: "TEST" },
  raw: {},
});
describe("bank sync worker rules", () => {
  it("MOCK pages preserve an opaque resumable offset and exact decimal values", async () => {
    const a = new MockBankAdapter([t("1"), t("2"), t("3")], 2);
    const w = { accountRef: "TEST", from: "2026-12-01", to: "2026-12-10" };
    const p = await a.fetchTransactions(w);
    expect(p.txns.map((x) => x.bankTxnId)).toEqual(["1", "2"]);
    expect(p.nextCursor).toBe("2");
    const p2 = await a.fetchTransactions({ ...w, cursor: "2" });
    expect(p2.txns.map((x) => x.bankTxnId)).toEqual(["3"]);
    expect(p2.nextCursor).toBeUndefined();
    expect(p2.txns[0]?.amount).toBe("1.01");
  });
  it("refuses malformed cursors instead of restarting at zero", async () => {
    await expect(
      new MockBankAdapter().fetchTransactions({
        accountRef: "TEST",
        from: "2026-12-01",
        to: "2026-12-10",
        cursor: "invalid",
      }),
    ).rejects.toMatchObject({ code: "invalid_payload" });
  });
  it("production worker and scheduler never call the database or bank", async () => {
    let calls = 0;
    const rpc: SyncRpc = async <T>() => {
      calls++;
      return null as T;
    };
    expect((await runSyncTurn("production", undefined, rpc)).state).toBe("environment_refused");
    expect((await runSyncScheduler("production", rpc)).state).toBe("environment_refused");
    expect(calls).toBe(0);
  });
  it("persists only categorical errors, not credentials in adapter messages", () => {
    expect(syncError(new BankAdapterError("auth_failed", false, "SECRET-VALUE"))).toEqual({
      code: "auth_failed",
      retryable: false,
    });
    expect(syncError(new Error("SECRET-VALUE"))).toEqual({
      code: "worker_error",
      retryable: false,
    });
  });
  it("transient errors retry, permanent data errors do not", () => {
    expect(syncError(new BankAdapterError("unavailable", true)).retryable).toBe(true);
    expect(syncError(new BankAdapterError("invalid_payload", false)).retryable).toBe(false);
  });
  it("does not commit if account identity is absent in the bank response", async () => {
    const calls: string[] = [];
    const rpc: SyncRpc = async <T>(fn: string) => {
      calls.push(fn);
      if (fn === "_bank_sync_claim")
        return {
          id: "job",
          lease_token: "lease",
          page_no: 0,
          attempt: 1,
          from_date: "2026-12-01",
          to_date: "2026-12-10",
          cursor: null,
        } as T;
      if (fn === "_bank_sync_runtime")
        return {
          job: { environment: "test" },
          iban: "TEST",
          currency: "SAR",
          bank_code: "MOCK",
          runtime: { environment: "test", kind: "mock" },
          fixture: {
            transactions: [{ ...t("x"), account: {} }],
            page_size: 2,
            fail_attempts: 0,
            delay_ms: 0,
          },
        } as T;
      return "failed" as T;
    };
    expect((await runSyncTurn("test", "job", rpc)).state).toBe("failed");
    expect(calls).not.toContain("_bank_sync_commit");
    expect(calls).toContain("_bank_sync_fail");
  });
  it("A004 persists a permanent unsupported-type error without committing or retrying", async () => {
    let refusal: Record<string, unknown> = {};
    const calls: string[] = [];
    const rpc: SyncRpc = async <T>(fn: string, args: Record<string, unknown>) => {
      calls.push(fn);
      if (fn === "_bank_sync_claim")
        return { id: "job", lease_token: "lease", page_no: 0, attempt: 1 } as T;
      if (fn === "_bank_sync_runtime")
        return {
          job: { environment: "test" },
          bank_code: "MOCK",
          runtime: { environment: "test", kind: "sftp" },
        } as T;
      if (fn === "_bank_sync_fail") refusal = args;
      return "failed" as T;
    };
    expect((await runSyncTurn("test", "job", rpc)).state).toBe("failed");
    expect(refusal["_code"]).toBe("unsupported");
    expect(refusal["_retryable"]).toBe(false);
    expect(calls).not.toContain("_bank_sync_commit");
  });
});
