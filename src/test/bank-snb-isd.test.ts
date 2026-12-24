// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { parseSnbXml } from "@/lib/banking/snb-xml";
import {
  decodeSnbNotification,
  selectSnbStatementEnvelope,
  decodeSnbDetails,
  type SnbNotificationPolicy,
} from "@/lib/banking/snb-isd";
import {
  snbStatementRequest,
  signSnbRequest,
  snbHttpHeaders,
  snbHttpError,
} from "@/lib/banking/snb-requests";
import { createIsolatedIsdAdapter, type IsolatedIsdContract } from "@/lib/banking/snb-protocol";
import { parseSnbSwift, swiftTransactions } from "@/lib/banking/snb-swift";
import { snbCoverage } from "@/lib/banking/snb-services";
import { signSnbBytes, verifySnbBytes } from "@/lib/banking/snb-signature";
import { receiveBankNotification } from "@/lib/banking/notification-handler.server";
import { runSyncTurn, type SyncRpc } from "@/lib/banking/sync.server";
import { dedupeKey, toNotifyPayload } from "@/lib/banking/normalize";

const account = "00000000000001",
  iban = "SYNTHETIC-IBAN";
// Synthetic values only; field names/structure come from ISD pp25–26.
function notification(kind = "CR", edits = "") {
  return `<Message><Header><Sender>NCBK</Sender><Receiver>ISOLATED</Receiver><TimeStamp>2026-12-10T16:00:00</TimeStamp></Header><Body><CreditConfirmationResponse><Transaction><SequenceNumber>000012</SequenceNumber><TransactionData>unparsed auxiliary SWIFT</TransactionData><TransactionData2><TranType>IFT</TranType><Account>${account}</Account><DateTime>2612101600</DateTime><ValueDate>261210</ValueDate><Currency>SAR</Currency><Amount>100.00</Amount><NotificationType>${kind}</NotificationType><TransactionCode>001030</TransactionCode><TransactionReference>SYNTHETIC1</TransactionReference><PaymentDetails>رسوم تعليم</PaymentDetails>${edits}</TransactionData2></Transaction></CreditConfirmationResponse></Body></Message>`;
}
const policy: SnbNotificationPolicy = {
  sender: "NCBK",
  receiver: "ISOLATED",
  accounts: new Set([account]),
  identify: () => ({ bankTxnId: "SYNTHETIC1" }),
};
const swift = `:20:SYNTHETIC-STATEMENT\r\n:25:${account}\r\n:28C:1/1\r\n:60F:C261210SAR0,\r\n:61:261210C100,00NTRFREF//SYNTHETIC1\r\n:86:رسوم تعليم\r\n:62F:C261210SAR100,\r\n:64:C261210SAR100,\r\n-   `;
function response(data = swift) {
  return {
    MT940StatementRs: {
      Success: {
        TotalAccountStatements: "1",
        AccountStatements: [
          {
            SequenceNumber: "1",
            StatusCode: "0",
            AccountNumber: account,
            TransactionType: "MT940",
            TransactionData: data,
          },
        ],
      },
    },
  };
}
const contract = (over: Partial<IsolatedIsdContract> = {}): IsolatedIsdContract => ({
  mode: "isolated",
  notification: policy,
  verify: async () => true,
  ackHeader: {
    Sender: "ISOLATED",
    Receiver: "NCB",
    TimeStamp: "2026-12-10 160000",
  },
  service: "MT940",
  schema: "isd-table",
  corporateId: "000001",
  clientId: "synthetic-client",
  clientSecret: "synthetic-secret",
  identifier: "ISOLATED",
  maxDays: 2,
  account,
  iban,
  currency: "SAR",
  signingPart: "root-value",
  sign: async () => new Uint8Array([1]),
  reference: () => "SYNTHETIC-REQUEST",
  identify: (e) => ({ bankTxnId: e.bankReference }),
  post: async () => ({ status: 200, body: response() }),
  probe: { from: "2026-12-10", to: "2026-12-10" },
  ...over,
});

describe("ISD notification pp22–27", () => {
  it("decodes actual TransactionData2, preserves zeros/Arabic and keeps ACK sequence separate from identity", () => {
    const v = decodeSnbNotification(parseSnbXml(notification()), policy);
    expect(v.ackSequence).toBe("000012");
    expect(v.deliveryId).toBe(JSON.stringify([account, "000012", "001030"]));
    expect(v.txns[0]).toMatchObject({
      account: { accountNumber: account },
      amount: "100.00",
      direction: "in",
      valueDate: "2026-12-10",
      description: "رسوم تعليم",
      raw: {},
    });
    expect(JSON.stringify(v)).not.toContain("synthetic-secret");
  });
  it.each([
    ["CR", "in"],
    ["DR", "out"],
    ["RCR", "reversal"],
    ["RDR", "return"],
  ])("maps %s without creating financial actions", (kind, direction) => {
    const v = decodeSnbNotification(parseSnbXml(notification(kind)), {
      ...policy,
      identify: () => ({ bankTxnId: "NEW", reversalOfBankTxnId: "ORIGINAL" }),
    });
    expect(v.txns[0]?.direction).toBe(direction);
  });
  it.each(["RCR", "RDR"])("rejects %s without original evidence", (kind) => {
    expect(() => decodeSnbNotification(parseSnbXml(notification(kind)), policy)).toThrow();
  });
  it("does not invent identity when optional TransactionCode is absent", () => {
    expect(() =>
      decodeSnbNotification(
        parseSnbXml(notification().replace("<TransactionCode>001030</TransactionCode>", "")),
        policy,
      ),
    ).toThrowError(expect.objectContaining({ code: "not_configured" }));
  });
  it.each([
    "<Account>00000000000002</Account>",
    "<Amount>100.001</Amount>",
    "<Amount>-100.00</Amount>",
    "<Amount>0.00</Amount>",
    "<NotificationType>XYZ</NotificationType>",
    "<ValueDate>261332</ValueDate>",
    "<DateTime>2612102460</DateTime>",
  ])("rejects duplicated or invalid singleton %s", (edit) => {
    expect(() => decodeSnbNotification(parseSnbXml(notification("CR", edit)), policy)).toThrow();
  });
  it("rejects unknown account and forged sender", () => {
    expect(() =>
      decodeSnbNotification(parseSnbXml(notification().replace(account, "00000000000002")), policy),
    ).toThrow();
    expect(() =>
      decodeSnbNotification(
        parseSnbXml(notification().replace("<Sender>NCBK", "<Sender>FORGED")),
        policy,
      ),
    ).toThrowError(expect.objectContaining({ code: "auth_failed" }));
  });
  it("never turns virtual IBAN, national ID or card data into the school account/raw log", () => {
    const v = decodeSnbNotification(
      parseSnbXml(
        notification(
          "CR",
          "<IBAN>VIRTUAL</IBAN><NationalId>SYNTHETIC-ID</NationalId><CardHoldername>SYNTHETIC-NAME</CardHoldername>",
        ),
      ),
      policy,
    );
    expect(v.txns[0]?.account?.iban).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain("SYNTHETIC-ID");
  });
  it.each(["100.001", "-100.00", "0.00"])(
    "rejects invalid amount %s even without duplicate fields",
    (amount) => {
      expect(() =>
        decodeSnbNotification(
          parseSnbXml(
            notification().replace("<Amount>100.00</Amount>", `<Amount>${amount}</Amount>`),
          ),
          policy,
        ),
      ).toThrow();
    },
  );
  it("invalid header calendar date is rejected", () => {
    expect(() =>
      decodeSnbNotification(
        parseSnbXml(notification().replace("2026-12-10T16:00:00", "2026-02-30T16:00:00")),
        policy,
      ),
    ).toThrow();
  });
  it("decodes normal XML escaped narrative without permitting entity declarations", () => {
    const v = decodeSnbNotification(
      parseSnbXml(notification().replace("رسوم تعليم", "رسوم A&amp;B &lt;تعليم&gt;")),
      policy,
    );
    expect(v.txns[0]?.description).toBe("رسوم A&B <تعليم>");
    expect(() =>
      parseSnbXml("<!DOCTYPE Message [<!ENTITY private 'x'>]><Message>&private;</Message>"),
    ).toThrow();
  });
});

describe("ISD statement request, schema, signing and errors", () => {
  it("MT940 preserves generation dates exactly and requires Identifier", () => {
    const r = snbStatementRequest("MT940", {
      corporateId: "000001",
      reference: "000002",
      account,
      from: "2026-12-10",
      to: "2026-12-10",
      identifier: "TEST",
    });
    expect(r.value["MT940StatementRqBody"]).toEqual({
      AccountNumber: account,
      FromDate: "2026-12-10",
      ToDate: "2026-12-10",
      Identifier: "TEST",
    });
    expect(() =>
      snbStatementRequest("MT940", {
        corporateId: "1",
        reference: "1",
        account,
      }),
    ).toThrow();
  });
  it("MT942 permits omitted dates without inventing a cursor", () => {
    expect(
      snbStatementRequest("MT942", {
        corporateId: "1",
        reference: "1",
        account,
      }).value["MT942StatementRqBody"],
    ).toEqual({ AccountNumber: account });
  });
  it.each(["2026-02-30", "2026-13-01"])("rejects invalid request date %s", (from) => {
    expect(() =>
      snbStatementRequest("MT942", {
        corporateId: "1",
        reference: "1",
        account,
        from,
      }),
    ).toThrow();
  });
  it("RSA signature verifies the exact compact part embedded in the wire message", async () => {
    const keys = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        hash: "SHA-256",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
      },
      false,
      ["sign", "verify"],
    );
    const r = snbStatementRequest("MT942", {
      corporateId: "0001",
      reference: "001",
      account,
    });
    const padding = { name: "RSASSA-PKCS1-v1_5" } as const;
    const wire = await signSnbRequest(r, "root-value", (bytes) =>
      signSnbBytes(keys.privateKey, bytes, padding),
    );
    const raw = new TextDecoder().decode(wire.bytes);
    expect(raw.startsWith(`{"MT942StatementRq":${r.compact},`)).toBe(true);
    const parsed = JSON.parse(raw) as { Signature: { SignatureValue: string } };
    const signature = Uint8Array.from(atob(parsed.Signature.SignatureValue), (s) =>
      s.charCodeAt(0),
    );
    expect(await verifySnbBytes(keys.publicKey, wire.signedBytes, signature, padding)).toBe(true);
    expect(
      await verifySnbBytes(keys.publicKey, new TextEncoder().encode("changed"), signature, padding),
    ).toBe(false);
  });
  it("uses documented client headers, refuses header injection and never assumes OAuth", () => {
    expect(snbHttpHeaders("id", "secret")).toEqual({
      "Content-Type": "application/json",
      "x-ibm-client-id": "id",
      "x-ibm-client-secret": "secret",
    });
    expect(() => snbHttpHeaders("id\r\nx: y", "secret")).toThrow();
  });
  it("selects MT940 table schema without silently aliasing MT942 sample keys", () => {
    expect(selectSnbStatementEnvelope(response(), "MT940", "isd-table").count).toBe(1);
    expect(() => selectSnbStatementEnvelope(response(), "MT940", "isd-mt942-sample")).toThrow();
  });
  it("supports documented MT942 sample schema and explicit empty response", () => {
    const body = {
      MT942StatementRs: {
        Success: {
          TotalAccountStatements: "1",
          AccountStatements: [
            {
              statusCode: "0",
              accountId: account,
              transactionType: "MT942",
              transactionData: ":20:S\n:25:" + account + "\n:28C:1/1\n:61:261210D7,NTRFNONREF//REF",
            },
          ],
        },
      },
    };
    expect(
      selectSnbStatementEnvelope(body, "MT942", "isd-mt942-sample").statements[0]?.account,
    ).toBe(account);
    expect(() => selectSnbStatementEnvelope(body, "MT942", "isd-table")).toThrow();
    expect(
      selectSnbStatementEnvelope(
        {
          MT940StatementRs: {
            Success: { TotalAccountStatements: "0", AccountStatements: [] },
          },
        },
        "MT940",
        "isd-table",
      ),
    ).toEqual({ count: 0, statements: [] });
  });
  it("refuses count mismatch and non-success instead of advancing progress", () => {
    const b = response();
    b.MT940StatementRs.Success.TotalAccountStatements = "2";
    expect(() => selectSnbStatementEnvelope(b, "MT940", "isd-table")).toThrow();
    const p = response();
    const row = p.MT940StatementRs.Success.AccountStatements[0];
    if (!row) throw new Error("fixture");
    row.StatusCode = "115";
    expect(() => selectSnbStatementEnvelope(p, "MT940", "isd-table")).toThrow();
  });
  it.each([
    [412, "105", "auth_failed", false],
    [412, "101", "auth_failed", false],
    [422, "100", "invalid_payload", false],
    [522, "115", "unsupported", false],
    [555, "888", "unavailable", true],
    [429, "", "rate_limited", true],
  ])("categorizes HTTP %s/%s conservatively", (status, code, expected, retryable) => {
    expect(snbHttpError(Number(status), String(code))).toMatchObject({
      code: expected,
      retryable,
    });
  });
  it("decodes details sample only as enrichment and refuses Fault", () => {
    expect(
      decodeSnbDetails({
        GetTransactionDetailsRes: {
          Transaction: {
            ProcessingDate: "2026-12-10",
            PostingDate: "2026-12-10",
            PostingTime: "14194286",
            Amount: { Amount: "-0.01", Currency: "SAR" },
            JournalId: "0001",
            TransactionCode: "1055",
            TransactionDescription: "رسوم",
          },
        },
      }),
    ).toMatchObject({
      amount: "-0.01",
      journalId: "0001",
      description: "رسوم",
    });
    expect(() =>
      decodeSnbDetails({
        GetTransactionDetailsRes: { Fault: { ErrorCode: "0100" } },
      }),
    ).toThrow();
  });
});

describe("ISD SWIFT and wired shared engine", () => {
  it("batches a complete response locally without inventing bank pagination and restarts changed snapshots", async () => {
    let changed = false;
    const post = vi.fn(async () => {
      const rows = Array.from(
        { length: 501 },
        (_, i) => `:61:261210C1,00NTRFREF//SYNTHETIC-${i}${changed ? "-CHANGED" : ""}`,
      ).join("\n");
      return {
        status: 200,
        body: response(
          `:20:SYNTHETIC\n:25:${account}\n:28C:1/1\n:60F:C261210SAR0,\n${rows}\n:62F:C261210SAR501,\n-`,
        ),
      };
    });
    const a = createIsolatedIsdAdapter(contract({ localBatching: true, post }));
    const w = { accountRef: iban, from: "2026-12-10", to: "2026-12-10" };
    const first = await a.fetchTransactions(w);
    expect(first.txns).toHaveLength(500);
    expect(first.nextCursor).toBeTruthy();
    const cursor = first.nextCursor;
    if (!cursor) throw new Error("synthetic cursor missing");
    const second = await a.fetchTransactions({ ...w, cursor });
    expect(second.txns).toHaveLength(1);
    expect(second.nextCursor).toBeUndefined();
    changed = true;
    const restarted = await a.fetchTransactions({ ...w, cursor });
    expect(restarted.txns).toHaveLength(500);
    expect(restarted.txns[0]?.bankTxnId).toBe("SYNTHETIC-0-CHANGED");
    const n = post.mock.calls.length;
    await expect(a.fetchTransactions({ ...w, from: "2026-12-09", cursor })).rejects.toThrow();
    expect(post).toHaveBeenCalledTimes(n);
  });
  it("does not advance a daily generation checkpoint when the requested statement is not yet available", async () => {
    const a = createIsolatedIsdAdapter(
      contract({
        requireStatement: true,
        post: async () => ({
          status: 200,
          body: {
            MT940StatementRs: {
              Success: { TotalAccountStatements: "0", AccountStatements: [] },
            },
          },
        }),
      }),
    );
    await expect(
      a.fetchTransactions({
        accountRef: iban,
        from: "2026-12-10",
        to: "2026-12-10",
      }),
    ).rejects.toThrowError(expect.objectContaining({ code: "unavailable", retryable: true }));
  });
  it("accepts documented standalone SWIFT terminator and final available balance", async () => {
    const s = await parseSnbSwift(swift, "MT940", "SAR");
    expect(s[0]?.balanced).toBe(true);
    expect(snbCoverage(s)).toBe(true);
    await expect(parseSnbSwift(swift + "\n:61:261210D1,NTRFREF", "MT940", "SAR")).rejects.toThrow();
  });
  it("keeps repeated same-direction fee references distinct until identity is confirmed", async () => {
    const data = swift
      .replace(
        ":61:261210C100,00NTRFREF//SYNTHETIC1",
        ":61:261210C100,00NTRFREF//SYNTHETIC1\n:61:261210D1,NMSCNONREF//REPEATED\n:61:261210D1,NTRFNONREF//REPEATED",
      )
      .replaceAll("SAR100,", "SAR98,");
    const list = await parseSnbSwift(data, "MT940", "SAR");
    expect(list[0]?.entries).toHaveLength(3);
    expect(list[0]?.balanced).toBe(true);
  });
  it("blocks invalid balance dates", async () => {
    await expect(
      parseSnbSwift(swift.replace("C261210SAR0", "C261332SAR0"), "MT940", "SAR"),
    ).rejects.toThrow();
  });
  it("read-only test validates parsed service response, not just HTTP200", async () => {
    const rt = { bankCode: "SNB", kind: "api", environment: "test" } as const;
    expect(await createIsolatedIsdAdapter(contract()).testConnection(rt as never)).toMatchObject({
      ok: true,
      code: "isolated_test",
    });
    await expect(
      createIsolatedIsdAdapter(
        contract({ post: async () => ({ status: 200, body: {} }) }),
      ).testConnection(rt as never),
    ).rejects.toThrow();
  });
  it("refuses unsupported cursor/retention before transport", async () => {
    const post = vi.fn(async () => ({ status: 200, body: response() }));
    const a = createIsolatedIsdAdapter(contract({ post }));
    await expect(
      a.fetchTransactions({
        accountRef: iban,
        from: "2026-12-01",
        to: "2026-12-10",
      }),
    ).rejects.toThrow();
    await expect(
      a.fetchTransactions({
        accountRef: iban,
        from: "2026-12-10",
        to: "2026-12-10",
        cursor: "invented",
      }),
    ).rejects.toThrow();
    expect(post).not.toHaveBeenCalled();
  });
  it("ACK echoes original sequence ONLY after shared save and correct account payload", async () => {
    let saved = false;
    const a = createIsolatedIsdAdapter(contract());
    const calls: string[] = [];
    const rpc: SyncRpc = async <T>(name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "_bank_notify_lookup")
        return {
          connection_id: "c",
          bank_code: "SNB",
          environment: "test",
          paused: false,
          inbound: ["127.0.0.1/32"],
          key: "synthetic",
        } as T;
      if (name === "_bank_notify_ingest") {
        expect(args["_delivery"]).toBe(JSON.stringify([account, "000012", "001030"]));
        expect(args["_txns"]).toEqual([
          toNotifyPayload(
            decodeSnbNotification(parseSnbXml(notification()), policy).txns[0] ??
              (() => {
                throw new Error("fixture");
              })(),
          ),
        ]);
        saved = true;
        return { status: "accepted" } as T;
      }
      return null as T;
    };
    const ack = vi.spyOn(a, "notificationAck");
    const r = await receiveBankNotification(
      new Request("http://localhost/notify", {
        method: "POST",
        headers: { "Content-Type": "application/xml" },
        body: notification(),
      }),
      "00000000-0000-0000-0000-000000000001",
      "127.0.0.1",
      "test",
      rpc,
      () => a,
    );
    expect(saved).toBe(true);
    expect(ack).toHaveBeenCalledOnce();
    expect(await r.text()).toContain("<SequenceNumber>000012</SequenceNumber>");
    expect(calls).toEqual(["_bank_notify_lookup", "_bank_notify_ingest"]);
  });
  it("fenced worker commits actual decoded statement, with no financial RPC", async () => {
    const calls: string[] = [];
    const rpc: SyncRpc = async <T>(name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "_bank_sync_claim")
        return {
          id: "j",
          lease_token: "l",
          page_no: 0,
          from_date: "2026-12-10",
          to_date: "2026-12-10",
        } as T;
      if (name === "_bank_sync_runtime")
        return {
          job: { environment: "test" },
          bank_code: "SNB",
          iban,
          currency: "SAR",
          runtime: { bankCode: "SNB", kind: "api", environment: "test" },
        } as T;
      if (name === "_bank_sync_commit") {
        expect(args["_txns"]).toHaveLength(1);
        expect(args["_next"]).toBeNull();
        return { job: "j", state: "completed" } as T;
      }
      return null as T;
    };
    expect(
      (await runSyncTurn("test", "j", rpc, () => createIsolatedIsdAdapter(contract()))).state,
    ).toBe("completed");
    expect(calls).toEqual([
      "_bank_sync_claim",
      "_bank_sync_runtime",
      "_bank_sync_runtime",
      "_bank_sync_commit",
    ]);
  });
  it("maps explicitly confirmed same identity across XML, SWIFT and statement source", async () => {
    const n = decodeSnbNotification(parseSnbXml(notification()), policy).txns[0];
    const s = (await parseSnbSwift(swift, "MT940", "SAR"))[0];
    if (!n || !s) throw new Error("fixture");
    const t = swiftTransactions(s, (e) => ({ bankTxnId: e.bankReference }))[0];
    if (!t) throw new Error("fixture");
    expect(dedupeKey(account, n)).toBe(dedupeKey(account, { ...t, source: "statement" }));
  });
  it("shared delivery conflict refuses ACK rather than concealing changed content", async () => {
    const a = createIsolatedIsdAdapter(contract());
    const ack = vi.spyOn(a, "notificationAck");
    const rpc: SyncRpc = async <T>(name: string) => {
      if (name === "_bank_notify_lookup")
        return {
          connection_id: "c",
          bank_code: "SNB",
          environment: "test",
          paused: false,
          inbound: ["127.0.0.1/32"],
          key: "synthetic",
        } as T;
      if (name === "_bank_notify_ingest") throw new Error("bank_notify:delivery_conflict");
      return null as T;
    };
    const r = await receiveBankNotification(
      new Request("http://localhost/notify", {
        method: "POST",
        headers: { "Content-Type": "application/xml" },
        body: notification(),
      }),
      "00000000-0000-0000-0000-000000000001",
      "127.0.0.1",
      "test",
      rpc,
      () => a,
    );
    expect(r.status).toBe(422);
    expect(ack).not.toHaveBeenCalled();
  });
  it("failed schema enters existing worker failure without committing or advancing", async () => {
    const calls: string[] = [];
    const rpc: SyncRpc = async <T>(name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "_bank_sync_claim")
        return {
          id: "j",
          lease_token: "l",
          page_no: 0,
          from_date: "2026-12-10",
          to_date: "2026-12-10",
        } as T;
      if (name === "_bank_sync_runtime")
        return {
          job: { environment: "test" },
          bank_code: "SNB",
          iban,
          currency: "SAR",
          runtime: { bankCode: "SNB", kind: "api", environment: "test" },
        } as T;
      if (name === "_bank_sync_fail") {
        expect(args["_retryable"]).toBe(false);
        expect(args["_code"]).toBe("invalid_payload");
        return "failed" as T;
      }
      return null as T;
    };
    const r = await runSyncTurn("test", "j", rpc, () =>
      createIsolatedIsdAdapter(contract({ post: async () => ({ status: 200, body: {} }) })),
    );
    expect(r.state).toBe("failed");
    expect(calls).not.toContain("_bank_sync_commit");
  });
});
