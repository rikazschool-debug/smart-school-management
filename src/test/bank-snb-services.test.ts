// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { SnbBankAdapter, type IsolatedSnbProtocol } from "@/lib/banking/snb";
import { parseSnbXml, snbAckXml } from "@/lib/banking/snb-xml";
import { parseSnbSwift, swiftTransactions } from "@/lib/banking/snb-swift";
import { decodeSnbStatements, snbCoverage } from "@/lib/banking/snb-services";
import { receiveBankNotification } from "@/lib/banking/notification-handler.server";
import { runSyncTurn, type SyncRpc } from "@/lib/banking/sync.server";
import { dedupeKey } from "@/lib/banking/normalize";
import type { NormalizedTxn } from "@/lib/banking/types";

const txn: NormalizedTxn = {
  source: "api",
  bankTxnId: "synthetic-transfer-1",
  bankRef: "REF1",
  amount: "100.00",
  currency: "SAR",
  direction: "in",
  account: { iban: "TEST", accountNumber: "00000000000001" },
  raw: {},
};
const xml =
  "<Message><Header><CorporateID>0000123</CorporateID></Header><Body><CreditConfirmationResponse><Transaction><SequenceNumber>0001</SequenceNumber><Amount>100.00</Amount></Transaction></CreditConfirmationResponse></Body></Message>";
const swift = (
  lines = ":61:261210C100,00NTRFREF1//BANK1\r\n:86:حوالة تعليم\r\nسرد ثان",
  closing = "100,00",
) =>
  `:20:STATEMENT1\r\n:25:00000000000001\r\n:28C:1\r\n:60F:C261210SAR0,00\r\n${lines}\r\n:62F:C261210SAR${closing}`;
const protocol = (over: Partial<IsolatedSnbProtocol> = {}): IsolatedSnbProtocol => ({
  mode: "isolated",
  verify: async () => true,
  decode: () => ({ deliveryId: "0001", txns: [txn] }),
  ackHeader: { CorporateID: "0000123" },
  fetch: async () => ({ txns: [txn] }),
  test: async () => true,
  ...over,
});
afterEach(() => vi.unstubAllGlobals());

describe("bounded XML and guide ACK shape", () => {
  it("preserves zeros, exact amounts and structure", () => {
    const tree = parseSnbXml(xml);
    expect(JSON.stringify(tree)).toContain('"CorporateID":"0000123"');
    expect(JSON.stringify(tree)).toContain('"Amount":"100.00"');
  });
  it.each([
    "<!DOCTYPE Message [<!ENTITY x SYSTEM 'file:///etc/passwd'>]><Message>&x;</Message>",
    "<!ENTITY x 'a'><Message/>",
    "<Message><Body></Message>",
    "<Message>" + "a".repeat(262144) + "</Message>",
    "<a>".repeat(33) + "</a>".repeat(33),
  ])("refuses dangerous, malformed, oversized or deeply nested XML", (raw) => {
    expect(() => parseSnbXml(raw)).toThrow();
  });
  it("escapes ACK fields and validates the four-digit status", () => {
    const ack = snbAckXml("<123>", { CorporateID: "0001" }, "0000", "A&B");
    expect(ack).toContain("&lt;123&gt;");
    expect(ack).toContain("A&amp;B");
    expect(() => snbAckXml("1", {}, "200", "ok")).toThrow();
  });
});

describe("SWIFT exact decimal and source identity", () => {
  it("parses MT940 and preserves account zeros, reference, Arabic multiline narrative and balances", async () => {
    const list = await parseSnbSwift(swift(), "MT940", "SAR");
    const first = list[0];
    expect(first?.entries[0]).toMatchObject({
      amount: "100.00",
      bankReference: "BANK1",
      direction: "in",
      valueDate: "2026-12-10",
    });
    expect(first?.entries[0]?.description).toContain("سرد ثان");
    expect(first).toMatchObject({
      account: "00000000000001",
      balanced: true,
      complete: true,
    });
    expect(snbCoverage(list)).toBe(true);
  });
  it("MT942 never certifies daily completeness", async () => {
    const list = await parseSnbSwift(
      swift()
        .replace(/:60F:[^\r]+\r\n/, "")
        .replace(/\r\n:62F:[^\r]+/, ""),
      "MT942",
      "SAR",
    );
    expect(list[0]?.entries).toHaveLength(1);
    expect(snbCoverage(list)).toBe(false);
  });
  it("validates ordered intermediate segments and refuses a missing segment", async () => {
    const p1 = swift().replace(":28C:1", ":28C:1/1").replace(":62F:", ":62M:");
    const p2 = swift(":61:261210C100,00NTRFREF2//BANK2", "200,00")
      .replace(":28C:1", ":28C:1/2")
      .replace(":60F:C261210SAR0,00", ":60M:C261210SAR100,00");
    const list = await parseSnbSwift(`${p1}\r\n${p2}`, "MT940", "SAR");
    expect(snbCoverage(list)).toBe(true);
    expect(snbCoverage(list.slice(1))).toBe(false);
    expect(snbCoverage([...list].reverse())).toBe(false);
  });
  it("retains separate fees and repeated references instead of merging", async () => {
    const s = await parseSnbSwift(
      swift(":61:261210C100,00NTRFSAME//SAME\r\n:61:261210D1,25NCHGSAME//SAME", "98,75"),
      "MT940",
      "SAR",
    );
    expect(s[0]?.entries).toHaveLength(2);
    expect(s[0]?.balanced).toBe(true);
  });
  it.each(["100,001", "100.01", "-100,00"])(
    "rejects unsupported amounts without rounding: %s",
    async (value) => {
      await expect(
        parseSnbSwift(swift(`:61:261210C${value}NTRFREF//BANK`), "MT940", "SAR"),
      ).rejects.toMatchObject({ code: "invalid_payload" });
    },
  );
  it("refuses wrong currency and invalid dates", async () => {
    await expect(parseSnbSwift(swift(), "MT940", "USD")).rejects.toThrow();
    await expect(
      parseSnbSwift(swift(":61:261332C100,00NTRFREF//BANK"), "MT940", "SAR"),
    ).rejects.toThrow();
  });
  it("retains standard CR/DR reversals but never invents their original reference", async () => {
    const s = await parseSnbSwift(
      swift(":61:261210RC10,00NTRFR1//B1\r\n:61:261210RD10,00NTRFR2//B2", "0,00"),
      "MT940",
      "SAR",
    );
    expect(s[0]?.entries.map((e) => e.direction)).toEqual(["reversal", "return"]);
  });
  it("balance discrepancy blocks coverage even when the source parses", async () => {
    const s = await parseSnbSwift(swift(undefined, "101,00"), "MT940", "SAR");
    expect(s[0]?.balanced).toBe(false);
    expect(snbCoverage(s)).toBe(false);
  });
  it("does not turn statement sequence or amount/name/date into identity", async () => {
    const s = (await parseSnbSwift(swift(), "MT940", "SAR"))[0];
    if (!s) throw new Error("missing statement");
    const txns = swiftTransactions(s, () => ({}));
    expect(txns[0]?.bankTxnId).toBeUndefined();
    const first = txns[0];
    if (!first) throw new Error("missing transaction");
    expect(dedupeKey("account", first)).toBeNull();
  });
  it("bounds combined statement payload before parsing individual segments", async () => {
    await expect(
      decodeSnbStatements({}, "MT940", "account", "SAR", () => ({
        count: 2,
        statements: [
          { account: "account", transactionData: "a".repeat(140000) },
          { account: "account", transactionData: "a".repeat(140000) },
        ],
      })),
    ).rejects.toMatchObject({ code: "invalid_payload" });
  });
  it("requires exact response schema, count and account instead of aliasing fields", async () => {
    const select = (body: unknown) =>
      body as {
        count: number;
        statements: { account: string; transactionData: string }[];
      };
    expect(
      await decodeSnbStatements(
        { count: 0, statements: [] },
        "MT940",
        "00000000000001",
        "SAR",
        select,
      ),
    ).toEqual([]);
    await expect(
      decodeSnbStatements({ count: 2, statements: [] }, "MT940", "00000000000001", "SAR", select),
    ).rejects.toThrow();
    await expect(
      decodeSnbStatements(
        {
          count: 1,
          statements: [{ account: "other", transactionData: swift() }],
        },
        "MT940",
        "00000000000001",
        "SAR",
        select,
      ),
    ).rejects.toThrow();
  });
});

describe("shared ingress and worker integration using injected offline contracts", () => {
  const token = "00000000-0000-0000-0000-000000000001";
  const request = () =>
    new Request("http://localhost/notify", {
      method: "POST",
      headers: { "Content-Type": "application/xml" },
      body: xml,
    });
  const rpc =
    (
      calls: string[],
      ingest: () => unknown = () => ({ status: "accepted", created: 1 }),
      paused = false,
    ): SyncRpc =>
    async <T>(name: string) => {
      calls.push(name);
      if (name === "_bank_notify_lookup")
        return {
          key: "synthetic",
          connection_id: "connection",
          bank_code: "SNB",
          environment: "test",
          paused,
          inbound: ["127.0.0.1/32"],
        } as T;
      if (name === "_bank_notify_ingest") return ingest() as T;
      return null as T;
    };
  it("ACK follows atomic save, and legitimate replay returns ACK without a new payment path", async () => {
    const calls: string[] = [];
    let saved = false;
    const a = new SnbBankAdapter(protocol());
    const ack = vi.spyOn(a, "notificationAck").mockImplementation((v) => {
      expect(saved).toBe(true);
      return new Response(snbAckXml(v.deliveryId, {}, "0000", "Accepted"));
    });
    const r = await receiveBankNotification(
      request(),
      token,
      "127.0.0.1",
      "test",
      rpc(calls, () => {
        saved = true;
        return { status: "duplicate", created: 0, duplicates: 1 };
      }),
      () => a,
    );
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("NotificationAckResponse");
    expect(ack).toHaveBeenCalledOnce();
    expect(calls).toEqual(["_bank_notify_lookup", "_bank_notify_ingest"]);
  });
  it("failed save never sends a successful ACK", async () => {
    const calls: string[] = [];
    const a = new SnbBankAdapter(protocol());
    const ack = vi.spyOn(a, "notificationAck");
    const r = await receiveBankNotification(
      request(),
      token,
      "127.0.0.1",
      "test",
      rpc(calls, () => {
        throw new Error("storage failure");
      }),
      () => a,
    );
    expect(r.status).toBe(500);
    expect(ack).not.toHaveBeenCalled();
  });
  it("rejects signature failure, unknown peer, pause and wrong environment before ingest", async () => {
    for (const scenario of ["signature", "ip", "pause", "environment"]) {
      const calls: string[] = [];
      const a = new SnbBankAdapter(protocol({ verify: async () => scenario !== "signature" }));
      const r = await receiveBankNotification(
        request(),
        token,
        scenario === "ip" ? "192.0.2.1" : "127.0.0.1",
        scenario === "environment" ? "production" : "test",
        rpc(calls, undefined, scenario === "pause"),
        () => a,
      );
      expect(r.status).not.toBe(200);
      expect(calls).not.toContain("_bank_notify_ingest");
    }
  });
  it("rejects unmapped reversal before ingest rather than making an automatic refund", async () => {
    const calls: string[] = [];
    const a = new SnbBankAdapter(
      protocol({
        decode: () => ({
          deliveryId: "0001",
          txns: [{ ...txn, direction: "reversal" }],
        }),
      }),
    );
    expect(
      (await receiveBankNotification(request(), token, "127.0.0.1", "test", rpc(calls), () => a))
        .status,
    ).toBe(422);
    expect(calls).not.toContain("_bank_notify_ingest");
  });
  it("sends a page through the existing fenced commit with no finance RPC", async () => {
    const calls: string[] = [];
    const r: SyncRpc = async <T>(name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "_bank_sync_claim")
        return {
          id: "job",
          lease_token: "lease",
          page_no: 0,
          from_date: "2026-12-10",
          to_date: "2026-12-10",
          cursor: null,
        } as T;
      if (name === "_bank_sync_runtime")
        return {
          job: { environment: "test" },
          bank_code: "SNB",
          iban: "TEST",
          currency: "SAR",
          runtime: { bankCode: "SNB", kind: "api", environment: "test" },
        } as T;
      if (name === "_bank_sync_commit") {
        expect(args["_txns"]).toHaveLength(1);
        return { job: "job", state: "completed", created: 1 } as T;
      }
      return null as T;
    };
    expect((await runSyncTurn("test", "job", r, () => new SnbBankAdapter(protocol()))).state).toBe(
      "completed",
    );
    expect(calls).toEqual([
      "_bank_sync_claim",
      "_bank_sync_runtime",
      "_bank_sync_runtime",
      "_bank_sync_commit",
    ]);
  });
  it("maps the same confirmed identity across sources without amount-only merging", () => {
    expect(dedupeKey("a", txn)).toBe(dedupeKey("a", { ...txn, source: "statement" }));
    expect(dedupeKey("a", txn)).not.toBe(dedupeKey("a", { ...txn, bankTxnId: "different" }));
  });
});
