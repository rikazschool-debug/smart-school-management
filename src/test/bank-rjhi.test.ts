// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { adapterFor, MockBankAdapter, PendingSpecAdapter } from "@/lib/banking/adapters";
import { SnbBankAdapter } from "@/lib/banking/snb";
import { RjhiBankAdapter, assessRjhiActivation, RJHI_BANK_REQUIREMENTS } from "@/lib/banking/rjhi";
import {
  RJHI_FIXTURE_SCHEMA,
  type RjhiIsolatedContract,
  type RjhiFixtureTxn,
  type RjhiLabRequest,
} from "@/lib/banking/rjhi-contract";
import {
  createRjhiFixtureAdapter,
  rjhiFixtureSignature,
  rjhiFixtureBalance,
} from "@/lib/banking/rjhi-fixtures";
import { dedupeKey } from "@/lib/banking/normalize";
import type { ConnectionRuntime, NotificationInput } from "@/lib/banking/types";

const account = {
  iban: "SYNTHETIC-RJHI-A",
  accountNumber: "000000000001",
  currency: "SAR",
};
const txn: RjhiFixtureTxn = {
  bankTxnId: "RJHI-TEST-1",
  bankRef: "REF-1",
  amount: "100.00",
  currency: "SAR",
  direction: "in",
  account: { iban: account.iban, accountNumber: account.accountNumber },
  valueDate: "2026-12-10",
  description: "رسوم تعليم",
};
const w = { accountRef: account.iban, from: "2026-12-10", to: "2026-12-10" };
const runtime = (over: Partial<ConnectionRuntime> = {}): ConnectionRuntime => ({
  bankCode: "RJHI",
  connectionId: "synthetic",
  kind: "api",
  environment: "test",
  authMethod: "api_key",
  mtlsRequired: false,
  apiUrl: null,
  tokenUrl: null,
  sftpHost: null,
  sftpPort: null,
  scopes: null,
  certExpiresAt: null,
  missing: [],
  secrets: {},
  ...over,
});
const page = (transactions = [txn]) => ({
  schema: RJHI_FIXTURE_SCHEMA,
  accountRef: account.iban,
  transactions,
});
const contract = (over: Partial<RjhiIsolatedContract> = {}): RjhiIsolatedContract => ({
  mode: "isolated",
  schema: RJHI_FIXTURE_SCHEMA,
  accounts: [account],
  maxWindowDays: 7,
  requiredSecrets: [],
  probe: w,
  verify: async () => true,
  read: async () => page(),
  ...over,
});
const fixture = (transactions: RjhiFixtureTxn[] = [txn]) =>
  createRjhiFixtureAdapter({
    accounts: [account],
    transactions,
    fixtureKey: "synthetic-not-bank-key",
    pageSize: 1,
    maxWindowDays: 7,
    probe: w,
  });
const raw = (transactions: unknown[] = [txn]) =>
  JSON.stringify({
    schema: RJHI_FIXTURE_SCHEMA,
    deliveryId: "fixture-delivery",
    transactions,
  });
const input = (body = raw()): NotificationInput => ({
  raw: body,
  headers: new Headers(),
  key: "ignored-by-fixture-contract",
  now: 0,
});
afterEach(() => vi.unstubAllGlobals());

describe("RJHI independent closed registry, not B2B/Open Banking", () => {
  it("adds only an independent RJHI adapter, preserving SNB/MOCK/unknown", () => {
    expect(adapterFor("RJHI")).toBeInstanceOf(RjhiBankAdapter);
    expect(adapterFor("SNB")).toBeInstanceOf(SnbBankAdapter);
    expect(adapterFor("MOCK")).toBeInstanceOf(MockBankAdapter);
    expect(adapterFor("OTHER")).toBeInstanceOf(PendingSpecAdapter);
  });
  it("default adapter makes no network and refuses all unconfigured live operations", async () => {
    const fetch = vi.fn(() => {
      throw new Error("network forbidden");
    });
    vi.stubGlobal("fetch", fetch);
    const a = adapterFor("RJHI");
    expect(await a.testConnection(runtime())).toMatchObject({
      ok: false,
      code: "adapter_pending",
    });
    expect(a.notificationFormats).toEqual([]);
    await expect(a.fetchTransactions(w)).rejects.toMatchObject({
      code: "not_configured",
    });
    await expect(a.verifyNotification(input())).rejects.toMatchObject({
      code: "not_configured",
    });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("evidence assessment cannot enable real accounts even when all boxes are asserted", () => {
    expect(assessRjhiActivation({})).toEqual({
      activationEnabled: false,
      missing: [...RJHI_BANK_REQUIREMENTS],
    });
    expect(
      assessRjhiActivation(Object.fromEntries(RJHI_BANK_REQUIREMENTS.map((k) => [k, true]))),
    ).toEqual({ activationEnabled: false, missing: [] });
  });
  it.each(["production", "wrong-bank", "wrong-kind"])(
    "rejects %s before a synthetic read",
    async (scenario) => {
      const read = vi.fn(async () => page());
      const a = new RjhiBankAdapter(contract({ read }));
      const rt = runtime(
        scenario === "production"
          ? { environment: "production" }
          : scenario === "wrong-bank"
            ? { bankCode: "SNB" }
            : { kind: "mock" },
      );
      expect((await a.testConnection(rt)).ok).toBe(false);
      await expect(a.fetchTransactions(w, rt)).rejects.toMatchObject({
        code: "not_configured",
      });
      expect(read).not.toHaveBeenCalled();
    },
  );
  it("rejects invalid, duplicate-account or nonisolated contracts", () => {
    expect(() => new RjhiBankAdapter(contract({ maxWindowDays: 0 }))).toThrow();
    expect(() => new RjhiBankAdapter(contract({ accounts: [account, account] }))).toThrow();
    expect(
      () =>
        new RjhiBankAdapter({
          ...contract(),
          mode: "live",
        } as unknown as RjhiIsolatedContract),
    ).toThrow();
  });
  it("does not serialize runtime credentials, fixtures or callbacks", () => {
    const a = new RjhiBankAdapter(
      contract({
        read: async () => {
          throw new Error("SECRET-SENTINEL");
        },
      }),
    );
    expect(JSON.stringify(a)).toEqual(
      JSON.stringify({
        bank: "RJHI",
        kind: "api",
        liveEnabled: false,
        mode: "isolated",
      }),
    );
    expect(JSON.stringify(a)).not.toContain("SECRET-SENTINEL");
  });
});

describe("explicit synthetic notification contract", () => {
  it("validates and normalizes label, zeros, text and exact amount without financial state", async () => {
    const v = await new RjhiBankAdapter(contract()).verifyNotification(input());
    expect(v.deliveryId).toBe("fixture-delivery");
    expect(v.txns[0]).toMatchObject({
      source: "api",
      amount: "100.00",
      account: { accountNumber: "000000000001" },
      description: "رسوم تعليم",
      raw: {},
    });
    expect(v.txns[0]).not.toHaveProperty("payment");
  });
  it.each(["in", "out", "reversal", "return"] as const)(
    "preserves %s without assuming bank direction codes",
    async (direction) => {
      const t = {
        ...txn,
        direction,
        ...(["reversal", "return"].includes(direction) ? { reversalOfBankTxnId: "ORIGINAL" } : {}),
      };
      expect(
        (await new RjhiBankAdapter(contract()).verifyNotification(input(raw([t])))).txns[0]
          ?.direction,
      ).toBe(direction);
    },
  );
  it.each(["reversal", "return"] as const)(
    "refuses unmapped %s instead of an automatic refund",
    async (direction) => {
      await expect(
        new RjhiBankAdapter(contract()).verifyNotification(input(raw([{ ...txn, direction }]))),
      ).rejects.toMatchObject({ code: "invalid_payload" });
    },
  );
  it.each(["100.001", "100,00", "-100.00", "0.00", 100])(
    "refuses amount %s without rounding",
    async (amount) => {
      await expect(
        new RjhiBankAdapter(contract()).verifyNotification(input(raw([{ ...txn, amount }]))),
      ).rejects.toMatchObject({ code: "invalid_payload" });
    },
  );
  it.each([
    "{",
    "<Message/>",
    JSON.stringify({ deliveryId: "d", transactions: [txn] }),
    JSON.stringify({
      schema: "open-banking",
      deliveryId: "d",
      transactions: [txn],
    }),
  ])("refuses unlabeled or other protocols", async (body) => {
    await expect(
      new RjhiBankAdapter(contract()).verifyNotification(input(body)),
    ).rejects.toMatchObject({ code: "invalid_payload" });
  });
  it("bounds raw input, count and unknown sensitive fields", async () => {
    const a = new RjhiBankAdapter(contract());
    await expect(a.verifyNotification(input("a".repeat(262145)))).rejects.toThrow();
    await expect(
      a.verifyNotification(input(raw(Array.from({ length: 501 }, () => txn)))),
    ).rejects.toThrow();
    await expect(
      a.verifyNotification(input(raw([{ ...txn, nationalId: "SYNTHETIC-ID" }]))),
    ).rejects.toThrow();
    await expect(a.verifyNotification(input(raw([])))).rejects.toThrow();
  });
  it.each([
    { iban: "OTHER", accountNumber: account.accountNumber },
    { iban: account.iban, accountNumber: "OTHER" },
  ])("refuses a foreign or unlinked account", async (acc) => {
    await expect(
      new RjhiBankAdapter(contract()).verifyNotification(input(raw([{ ...txn, account: acc }]))),
    ).rejects.toThrow();
  });
  it("refuses wrong currency and invalid calendar dates", async () => {
    const a = new RjhiBankAdapter(contract());
    for (const t of [
      { ...txn, currency: "USD" },
      { ...txn, valueDate: "2026-02-30" },
    ])
      await expect(a.verifyNotification(input(raw([t])))).rejects.toThrow();
  });
  it("requires explicit verification; no MOCK or SNB signature is inferred", async () => {
    await expect(
      new RjhiBankAdapter(contract({ verify: async () => false })).verifyNotification(input()),
    ).rejects.toMatchObject({ code: "auth_failed" });
    await expect(
      new RjhiBankAdapter(
        contract({
          verify: async () => {
            throw new Error("private data");
          },
        }),
      ).verifyNotification(input()),
    ).rejects.toMatchObject({ message: "auth_failed" });
  });
  it("fixture signing rejects tamper and wrong fixture key", async () => {
    const body = raw();
    const headers = new Headers({
      "x-rikaz-fixture-signature": await rjhiFixtureSignature("synthetic-not-bank-key", body),
    });
    expect((await fixture().verifyNotification({ ...input(body), headers })).txns).toHaveLength(1);
    await expect(fixture().verifyNotification({ ...input(body + " "), headers })).rejects.toThrow();
    await expect(
      fixture().verifyNotification({
        ...input(),
        headers: new Headers({
          "x-rikaz-fixture-signature": await rjhiFixtureSignature("wrong", body),
        }),
      }),
    ).rejects.toThrow();
  });
  it("missing bank identity stays missing, never replaced by amount/date/payer", async () => {
    const { bankTxnId: _id, bankRef: _ref, ...t } = txn;
    const v = (await new RjhiBankAdapter(contract()).verifyNotification(input(raw([t])))).txns[0];
    if (!v) throw new Error("fixture");
    expect(dedupeKey(account.iban, v)).toBeNull();
  });
});

describe("synthetic statements, inquiries, secrets and coverage", () => {
  it("separates statement/inquiry operations and paginates without losing same-looking transfers", async () => {
    const a = fixture([txn, { ...txn, bankTxnId: "RJHI-TEST-2" }]);
    const first = await a.fetchStatements(w);
    expect(first.nextCursor).toBe("1");
    expect((await a.fetchTransactions({ ...w, cursor: "1" })).txns[0]?.bankTxnId).toBe(
      "RJHI-TEST-2",
    );
    const read = vi.fn(async (_request: RjhiLabRequest) => page());
    const b = new RjhiBankAdapter(contract({ read }));
    await b.fetchStatements(w);
    await b.fetchTransactions(w);
    expect(read.mock.calls[0]?.[0]).toMatchObject({ operation: "statements" });
    expect(read.mock.calls[1]?.[0]).toMatchObject({
      operation: "transactions",
    });
  });
  it("returns empty data and detail absent without inventing a movement", async () => {
    const a = fixture([]);
    expect((await a.fetchStatements(w)).txns).toEqual([]);
    expect(await a.getTransactionDetails(account.iban, "MISSING")).toBeNull();
  });
  it("details require exact account+transaction identity", async () => {
    expect(await fixture().getTransactionDetails(account.iban, "RJHI-TEST-1")).toMatchObject({
      bankTxnId: "RJHI-TEST-1",
    });
    await expect(fixture().getTransactionDetails("FOREIGN", "RJHI-TEST-1")).rejects.toThrow();
    const a = new RjhiBankAdapter(
      contract({
        read: async () => ({
          schema: RJHI_FIXTURE_SCHEMA,
          transaction: { ...txn, bankTxnId: "OTHER" },
        }),
      }),
    );
    await expect(a.getTransactionDetails(account.iban, "RJHI-TEST-1")).rejects.toThrow();
  });
  it.each([
    { from: "2026-02-30" },
    { from: "2026-12-11" },
    { from: "2026-01-01" },
    { cursor: "" },
    { accountRef: "FOREIGN" },
  ])("rejects unsafe read scope before transport", async (over) => {
    const read = vi.fn(async () => page());
    await expect(
      new RjhiBankAdapter(contract({ read })).fetchTransactions({
        ...w,
        ...over,
      }),
    ).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
  });
  it("rejects stale cursor, mismatched account, period and malformed schema before commit", async () => {
    const bodies = [
      { ...page(), nextCursor: "same" },
      { ...page(), accountRef: "FOREIGN" },
      page([{ ...txn, valueDate: "2026-12-09" }]),
      { transactions: [txn] },
    ];
    for (const body of bodies)
      await expect(
        new RjhiBankAdapter(contract({ read: async () => body })).fetchTransactions({
          ...w,
          cursor: "same",
        }),
      ).rejects.toMatchObject({ code: "invalid_payload" });
  });
  it("cancellation refuses before reading and after a late result", async () => {
    const read = vi.fn(async () => page());
    const abort = new AbortController();
    abort.abort();
    await expect(
      new RjhiBankAdapter(contract({ read })).fetchTransactions({
        ...w,
        signal: abort.signal,
      }),
    ).rejects.toMatchObject({ code: "unavailable" });
    expect(read).not.toHaveBeenCalled();
    const later = new AbortController();
    await expect(
      new RjhiBankAdapter(
        contract({
          read: async () => {
            later.abort();
            return page();
          },
        }),
      ).fetchTransactions({ ...w, signal: later.signal }),
    ).rejects.toThrow();
  });
  it("connection test uses explicit required secret names, never returns values or invents OAuth", async () => {
    const a = new RjhiBankAdapter(contract({ requiredSecrets: ["client_secret"] }));
    expect(await a.testConnection(runtime())).toMatchObject({
      ok: false,
      code: "incomplete",
    });
    const r = await a.testConnection(runtime({ secrets: { client_secret: "SECRET-SENTINEL" } }));
    expect(r).toMatchObject({ ok: true, code: "isolated_test" });
    expect(JSON.stringify(r)).not.toContain("SECRET-SENTINEL");
  });
  it("rejects missing TLS and invalid certificate with no secret detail", async () => {
    const a = fixture();
    expect(await a.testConnection(runtime({ mtlsRequired: true }))).toMatchObject({
      ok: false,
      code: "incomplete",
    });
    const r = await a.testConnection(
      runtime({
        mtlsRequired: true,
        secrets: {
          certificate: "SECRET-SENTINEL",
          private_key: "SECRET-SENTINEL",
          ca_bundle: "SECRET-SENTINEL",
        },
      }),
    );
    expect(r).toMatchObject({ ok: false, code: "certificate_rejected" });
    expect(JSON.stringify(r)).not.toContain("SECRET-SENTINEL");
  });
  it.each(["auth_failed", "unavailable", "rate_limited"] as const)(
    "isolated failure %s is categorical and safe",
    async (failure) => {
      const a = createRjhiFixtureAdapter({
        accounts: [account],
        transactions: [txn],
        fixtureKey: "synthetic",
        pageSize: 1,
        maxWindowDays: 7,
        probe: w,
        failure,
      });
      await expect(a.fetchTransactions(w)).rejects.toMatchObject({
        code: failure,
        retryable: failure !== "auth_failed",
      });
    },
  );
  it("strips arbitrary callback exceptions from persisted errors", async () => {
    await expect(
      new RjhiBankAdapter(
        contract({
          read: async () => {
            throw new Error("SECRET-SENTINEL");
          },
        }),
      ).fetchTransactions(w),
    ).rejects.toMatchObject({ code: "unavailable", message: "unavailable" });
  });
  it("balanced fixtures cannot certify a settlement, even with zero difference", () => {
    expect(rjhiFixtureBalance("0.00", "100.00", [txn])).toEqual({
      balanced: true,
      trustedCoverage: false,
    });
    expect(rjhiFixtureBalance("0.00", "101.00", [txn])).toEqual({
      balanced: false,
      trustedCoverage: false,
    });
  });
  it("keeps exact fee/reversal arithmetic and refuses cross-account/currency arithmetic", () => {
    const out = {
      ...txn,
      bankTxnId: "FEE",
      direction: "out" as const,
      amount: "1.25",
    };
    const reversal = {
      ...out,
      direction: "return" as const,
      reversalOfBankTxnId: "FEE",
    };
    expect(rjhiFixtureBalance("0.00", "100.00", [txn, out, reversal]).balanced).toBe(true);
    expect(() =>
      rjhiFixtureBalance("0.00", "200.00", [txn, { ...txn, currency: "USD" }]),
    ).toThrow();
  });
  it("fixture source mutation cannot change configured account or saved input", async () => {
    const txns = [structuredClone(txn)],
      accounts = [{ ...account }];
    const a = createRjhiFixtureAdapter({
      accounts,
      transactions: txns,
      fixtureKey: "synthetic",
      pageSize: 1,
      maxWindowDays: 7,
      probe: w,
    });
    const t = txns[0],
      acc = accounts[0];
    if (!t || !acc) throw new Error("fixture");
    t.amount = "1.00";
    acc.iban = "MUTATED";
    expect((await a.fetchTransactions(w)).txns[0]?.amount).toBe("100.00");
  });
});
