// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { RjhiBankAdapter } from "@/lib/banking/rjhi";
import { createRjhiFixtureAdapter, rjhiFixtureSignature } from "@/lib/banking/rjhi-fixtures";
import { RJHI_FIXTURE_SCHEMA, type RjhiFixtureTxn } from "@/lib/banking/rjhi-contract";
import { receiveBankNotification } from "@/lib/banking/notification-handler.server";
import { runSyncTurn, syncError, type SyncRpc } from "@/lib/banking/sync.server";
import { dedupeKey, toNotifyPayload } from "@/lib/banking/normalize";
import type { NormalizedTxn } from "@/lib/banking/types";

const token = "00000000-0000-0000-0000-000000000010",
  key = "synthetic-rikaz-fixture-key";
const account = {
  iban: "SYNTHETIC-RJHI",
  accountNumber: "00000000001",
  currency: "SAR",
};
const txn = {
  bankTxnId: "TRANSFER-1",
  amount: "100.00",
  currency: "SAR",
  direction: "in",
  account: { iban: account.iban, accountNumber: account.accountNumber },
  valueDate: "2026-12-10",
} satisfies RjhiFixtureTxn;
const window = {
  accountRef: account.iban,
  from: "2026-12-10",
  to: "2026-12-10",
};
const adapter = (transactions: RjhiFixtureTxn[] = [txn]) =>
  createRjhiFixtureAdapter({
    accounts: [account],
    transactions,
    fixtureKey: key,
    pageSize: 1,
    maxWindowDays: 7,
    probe: window,
  });
async function request(delivery = "fixture-delivery", transaction: RjhiFixtureTxn = txn) {
  const raw = JSON.stringify({
    schema: RJHI_FIXTURE_SCHEMA,
    deliveryId: delivery,
    transactions: [transaction],
  });
  return new Request("http://localhost/notify", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-rikaz-fixture-signature": await rjhiFixtureSignature(key, raw),
    },
    body: raw,
  });
}
const target = {
  connection_id: "connection",
  bank_code: "RJHI",
  environment: "test",
  paused: false,
  inbound: ["127.0.0.1/32"],
  key: "synthetic-not-used-for-RJHI-verifier",
};

describe("RJHI through the actual shared notification handler (explicit RPC test double)", () => {
  it("sends a validated account payload to shared atomic ingest, then ACK; no financial RPC", async () => {
    const calls: string[] = [];
    let saved = false;
    const a = adapter();
    const ack = vi.spyOn(a, "notificationAck").mockImplementation((v) => {
      expect(saved).toBe(true);
      return Response.json({ deliveryId: v.deliveryId, synthetic: true });
    });
    const rpc: SyncRpc = async <T>(name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "_bank_notify_lookup") return target as T;
      if (name === "_bank_notify_ingest") {
        expect(args["_txns"]).toEqual([toNotifyPayload({ ...txn, source: "api", raw: {} })]);
        saved = true;
        return { status: "accepted", created: 1 } as T;
      }
      return null as T;
    };
    const r = await receiveBankNotification(
      await request(),
      token,
      "127.0.0.1",
      "test",
      rpc,
      () => a,
    );
    expect(r.status).toBe(200);
    expect(ack).toHaveBeenCalledOnce();
    expect(calls).toEqual(["_bank_notify_lookup", "_bank_notify_ingest"]);
  });
  it("legitimate duplicate ingest result yields ACK without a second payment call", async () => {
    const calls: string[] = [];
    const rpc: SyncRpc = async <T>(name: string) => {
      calls.push(name);
      return (
        name === "_bank_notify_lookup" ? target : { status: "duplicate", created: 0, duplicates: 1 }
      ) as T;
    };
    const r = await receiveBankNotification(await request(), token, "127.0.0.1", "test", rpc, () =>
      adapter(),
    );
    expect(r.status).toBe(200);
    expect(calls).toEqual(["_bank_notify_lookup", "_bank_notify_ingest"]);
  });
  it.each([
    ["bank_notify:delivery_conflict", 422],
    ["bank_notify:account_mismatch", 422],
    ["bank_notify:paused", 503],
    ["database failure", 500],
  ] as const)("refusal %s never issues successful ACK", async (failure, status) => {
    const a = adapter(),
      ack = vi.spyOn(a, "notificationAck");
    const rpc: SyncRpc = async <T>(name: string) => {
      if (name === "_bank_notify_lookup") return target as T;
      if (name === "_bank_notify_ingest") throw new Error(failure);
      return null as T;
    };
    expect(
      (await receiveBankNotification(await request(), token, "127.0.0.1", "test", rpc, () => a))
        .status,
    ).toBe(status);
    expect(ack).not.toHaveBeenCalled();
  });
  it.each(["peer", "environment", "paused", "signature", "unconfigured"])(
    "rejects %s before shared ingest",
    async (scenario) => {
      const calls: string[] = [];
      const rpc: SyncRpc = async <T>(name: string) => {
        calls.push(name);
        return (
          name === "_bank_notify_lookup" ? { ...target, paused: scenario === "paused" } : null
        ) as T;
      };
      const req = await request();
      if (scenario === "signature") req.headers.set("x-rikaz-fixture-signature", "invalid");
      const result = await receiveBankNotification(
        req,
        token,
        scenario === "peer" ? "192.0.2.1" : "127.0.0.1",
        scenario === "environment" ? "production" : "test",
        rpc,
        () => (scenario === "unconfigured" ? new RjhiBankAdapter() : adapter()),
      );
      expect(result.status).not.toBe(200);
      expect(calls).not.toContain("_bank_notify_ingest");
    },
  );
  it("one invalid item refuses an entire notification before ingest", async () => {
    const body = JSON.stringify({
      schema: RJHI_FIXTURE_SCHEMA,
      deliveryId: "batch",
      transactions: [txn, { ...txn, amount: "100.001" }],
    });
    const req = new Request("http://localhost/notify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rikaz-fixture-signature": await rjhiFixtureSignature(key, body),
      },
      body,
    });
    const calls: string[] = [];
    const rpc: SyncRpc = async <T>(name: string) => {
      calls.push(name);
      return (name === "_bank_notify_lookup" ? target : null) as T;
    };
    expect(
      (await receiveBankNotification(req, token, "127.0.0.1", "test", rpc, () => adapter())).status,
    ).toBe(422);
    expect(calls).not.toContain("_bank_notify_ingest");
  });
});

describe("RJHI through the actual leased sync worker (explicit RPC test double)", () => {
  const job = {
    id: "job",
    lease_token: "lease",
    page_no: 0,
    from_date: window.from,
    to_date: window.to,
    attempt: 1,
  };
  const runtime = {
    job: { environment: "test" },
    bank_code: "RJHI",
    iban: account.iban,
    currency: "SAR",
    runtime: { bankCode: "RJHI", kind: "api", environment: "test" },
  };
  it("two pages are passed to existing atomic checkpoint without duplicate-looking collapse", async () => {
    const a = adapter([txn, { ...txn, bankTxnId: "TRANSFER-2" }]);
    let cursor: string | null = null,
      pageNo = 0;
    const ids: string[] = [];
    const calls: string[] = [];
    const rpc: SyncRpc = async <T>(name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "_bank_sync_claim") return { ...job, cursor, page_no: pageNo } as T;
      if (name === "_bank_sync_runtime") return runtime as T;
      if (name === "_bank_sync_commit") {
        const payloads = args["_txns"] as Record<string, unknown>[];
        expect(args["_page"]).toBe(pageNo);
        expect(args["_lease"]).toBe("lease");
        const id = payloads[0]?.["bank_txn_id"];
        if (typeof id !== "string") throw new Error("fixture");
        ids.push(id);
        cursor = args["_next"] as string | null;
        pageNo++;
        return { job: "job", state: cursor ? "queued" : "completed" } as T;
      }
      return null as T;
    };
    expect((await runSyncTurn("test", "job", rpc, () => a)).state).toBe("queued");
    expect((await runSyncTurn("test", "job", rpc, () => a)).state).toBe("completed");
    expect(ids).toEqual(["TRANSFER-1", "TRANSFER-2"]);
    expect(calls.filter((name) => name === "_bank_sync_runtime")).toHaveLength(4);
    expect(calls.some((name) => name.startsWith("sf_") || name.startsWith("bank_finance"))).toBe(
      false,
    );
  });
  it("production workers and unclaimed jobs never call an adapter", async () => {
    const resolve = vi.fn(() => adapter());
    const rpc: SyncRpc = async <T>() => null as T;
    expect((await runSyncTurn("production", "job", rpc, resolve)).state).toBe(
      "environment_refused",
    );
    expect((await runSyncTurn("test", "job", rpc, resolve)).state).toBe("idle");
    expect(resolve).not.toHaveBeenCalled();
  });
  it.each(["auth_failed", "unavailable", "rate_limited"] as const)(
    "worker failure %s preserves retry semantics without advancing",
    async (failure) => {
      const a = createRjhiFixtureAdapter({
        accounts: [account],
        transactions: [txn],
        fixtureKey: key,
        pageSize: 1,
        maxWindowDays: 7,
        probe: window,
        failure,
      });
      const calls: string[] = [];
      const rpc: SyncRpc = async <T>(name: string, args: Record<string, unknown>) => {
        calls.push(name);
        if (name === "_bank_sync_claim") return job as T;
        if (name === "_bank_sync_runtime") return runtime as T;
        if (name === "_bank_sync_fail") {
          expect(args["_code"]).toBe(failure);
          expect(args["_retryable"]).toBe(failure !== "auth_failed");
          return "failed" as T;
        }
        return null as T;
      };
      expect((await runSyncTurn("test", "job", rpc, () => a)).state).toBe("failed");
      expect(calls).not.toContain("_bank_sync_commit");
    },
  );
  it("lost lease and emergency stop are refused by shared worker without finance", async () => {
    for (const reason of ["lease_lost", "paused"]) {
      const calls: string[] = [];
      const rpc: SyncRpc = async <T>(name: string) => {
        calls.push(name);
        if (name === "_bank_sync_claim") return job as T;
        if (name === "_bank_sync_runtime") throw new Error(`bank_sync:${reason}`);
        if (name === "_bank_sync_fail") return "failed" as T;
        return null as T;
      };
      expect((await runSyncTurn("test", "job", rpc, () => adapter())).state).toBe(
        reason === "lease_lost" ? "lease_lost" : "failed",
      );
      expect(calls).not.toContain("_bank_sync_commit");
    }
  });
  it("same transaction identity crosses sources, different IDs remain separate and absent ID stays reviewable", () => {
    const t: NormalizedTxn = { ...txn, source: "api", raw: {} };
    expect(dedupeKey("school-account", t)).toBe(
      dedupeKey("school-account", { ...t, source: "statement" }),
    );
    expect(dedupeKey("school-account", t)).not.toBe(
      dedupeKey("school-account", { ...t, bankTxnId: "DIFFERENT" }),
    );
    const { bankTxnId: _id, ...withoutId } = t;
    expect(dedupeKey("school-account", withoutId)).toBeNull();
    expect(dedupeKey("school-account", t)).not.toBe(dedupeKey("foreign-account", t));
  });
  it("existing error categorizer does not retain secret-bearing custom text", () => {
    expect(syncError(new Error("SECRET-SENTINEL"))).toEqual({
      code: "worker_error",
      retryable: false,
    });
  });
});
