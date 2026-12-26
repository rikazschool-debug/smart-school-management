// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import {
  cpaySign,
  cpayVerify,
  cpayCallbackCanonical,
  cpayTestWebhook,
  cpayTestCallback,
  cpayRecoverRequest,
} from "@/lib/cpay-test.server";
const adapters = vi.hoisted(() => ({ rpc: vi.fn(), request: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: adapters.rpc },
}));
vi.mock("@/lib/payment-gateway.server", () => ({
  paymentRequest: adapters.request,
}));
let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const org = id(1),
  foreign = id(2),
  owner = id(3),
  outsider = id(4),
  school = id(5),
  school2 = id(6),
  student = id(7),
  student2 = id(8),
  obligation = id(9),
  obligation2 = id(10),
  gateway = id(11),
  request = id(12),
  request2 = id(13);
async function rpc(name: string, args: unknown[]) {
  await db.exec("SAVEPOINT cp_test_call");
  try {
    const result = await db.query<{ result: unknown }>(
      `select public.${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) result`,
      args,
    );
    await db.exec("RELEASE SAVEPOINT cp_test_call");
    return result.rows[0]?.result;
  } catch (error) {
    await db.exec("ROLLBACK TO SAVEPOINT cp_test_call; RELEASE SAVEPOINT cp_test_call");
    throw error;
  }
}
const confirm = (
  changes: Partial<{
    merchant: number;
    invoice: string;
    tx: number;
    status: number;
    amount: number;
    due: number;
    product: number;
    guid: string;
    hash: string;
  }> = {},
) =>
  rpc("_cpay_test_confirm", [
    gateway,
    changes.merchant ?? 1,
    changes.invoice ?? "INV1",
    changes.tx ?? 9001,
    changes.status ?? 10,
    changes.amount ?? 100,
    changes.due ?? 100,
    changes.product ?? 7,
    changes.guid ?? id(30),
    changes.hash ?? "a".repeat(64),
  ]);
async function count() {
  return (await db.query<{ n: number }>("select count(*)::int n from sf_collections")).rows[0]?.n;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth;GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 CREATE TABLE organizations(id uuid PRIMARY KEY); CREATE TABLE schools(id uuid PRIMARY KEY,org_id uuid,is_active boolean);
 CREATE TABLE students(id uuid PRIMARY KEY,school_id uuid); CREATE TABLE sf_obligations(id uuid PRIMARY KEY,student_id uuid,school_id uuid,status text);
 CREATE TABLE sf_collections(id uuid PRIMARY KEY,details jsonb); CREATE TABLE qa_owners(org_id uuid,user_id uuid);CREATE TABLE qa_disabled(org_id uuid,section text);
 CREATE FUNCTION is_org_owner(_org uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$SELECT exists(SELECT 1 FROM qa_owners WHERE org_id=_org AND user_id=auth.uid())$$;
 CREATE FUNCTION is_guardian_of(_student uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
 CREATE FUNCTION section_enabled(_org uuid,_section text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$SELECT NOT EXISTS(SELECT 1 FROM qa_disabled WHERE org_id=_org AND section=_section)$$;
 CREATE FUNCTION _sf_balance(_id uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"remaining":100}'::jsonb$$;
 CREATE FUNCTION sf_collect(_student uuid,_key uuid,_body jsonb) RETURNS uuid LANGUAGE plpgsql AS $$BEGIN INSERT INTO sf_collections VALUES(_key,_body);RETURN _key;END$$;
 `);
  for (const file of [
    "20261205211428_4b25861a-8e19-4d32-8936-b9090e612dc5.sql",
    "20261205211747_e268d26b-c59e-4099-88b5-79d50681b8a1.sql",
    "20261205212355_ed350d7c-c201-41e8-a82b-30cbaa58d158.sql",
  ]) {
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  }
  const receipt = readFileSync(
    "supabase/migrations/20261205213923_1d6525d3-8a69-4a4a-945a-0f93fe18f8d6.sql",
    "utf8",
  );
  await db.exec(
    receipt.slice(
      receipt.indexOf("create or replace function public._pg_confirm("),
      receipt.indexOf("create or replace function public.sf_collection_lines"),
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261222103016_89322e18-8e64-4640-ba65-746dcd450280.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261222103147_b95bc979-8e19-4cad-82df-4d18fa813ded.sql",
      "utf8",
    ),
  );
  for (const file of [
    "20261222103815_9582b4cc-074e-4263-97f9-bde07225f74a.sql",
    "20261222141915_2e6dd4fa-fe28-4731-ba63-a63df6393184.sql",
    "20261222142127_6e5ea112-3a02-421d-9465-7eff729ad5b5.sql",
  ]) {
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  }
}, 30000);
beforeEach(async () => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.stubEnv("RIKAZ_PAYMENT_RUNTIME", "test");
  vi.stubEnv("CPAY_TEST_GATEWAY_ID", gateway);
  vi.stubEnv("CPAY_TEST_PRODUCT_HMAC", "synthetic-product-hmac");
  vi.stubEnv("CPAY_TEST_TOKEN_KEY", "synthetic-token");
  vi.stubEnv("CPAY_TEST_ACCESS_TOKEN", "synthetic-access");
  adapters.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    try {
      return { data: await rpc(name, Object.values(args)), error: null };
    } catch {
      return { data: null, error: { message: "synthetic DB refusal" } };
    }
  });
  adapters.request.mockImplementation(
    async (requestId: string) =>
      (await db.query("select * from pg_requests where id=$1", [requestId])).rows[0],
  );
  await db.exec(
    `BEGIN;INSERT INTO organizations VALUES('${org}'),('${foreign}');INSERT INTO schools VALUES('${school}','${org}',true),('${school2}','${org}',true);INSERT INTO students VALUES('${student}','${school}'),('${student2}','${school2}');INSERT INTO sf_obligations VALUES('${obligation}','${student}','${school}','pending'),('${obligation2}','${student2}','${school2}','pending');INSERT INTO qa_owners VALUES('${org}','${owner}');INSERT INTO pg_gateways(id,org_id,config,credential_cipher,configured_by) VALUES('${gateway}','${org}','{"provider":"cpay","environment":"test","name":"Synthetic gateway","auth":"header"}','synthetic-encrypted-not-provider','${owner}');INSERT INTO pg_school_gateways(school_id,gateway_id,org_id,environment,is_default) VALUES('${school}','${gateway}','${org}','test',true),('${school2}','${gateway}','${org}','test',true);INSERT INTO pg_requests(id,org_id,school_id,student_id,obligation_id,gateway_id,gateway_revision,guardian_id,amount,request_key,transaction_id) VALUES('${request}','${org}','${school}','${student}','${obligation}','${gateway}',1,'${owner}',100,'${id(20)}','101'),('${request2}','${org}','${school2}','${student2}','${obligation2}','${gateway}',1,'${owner}',100,'${id(21)}','102');`,
  );
  await rpc("_cpay_test_merchant_save", [owner, gateway, school, 1, 7]);
  await rpc("_cpay_test_merchant_save", [owner, gateway, school2, 2, 7]);
  await rpc("_cpay_test_bind", [request, 1, "INV1", 101]);
  await rpc("_cpay_test_bind", [request2, 2, "INV2", 102]);
});
afterEach(async () => {
  await db.exec("RESET ROLE;ROLLBACK");
});
afterAll(async () => {
  await db.close();
});
describe.sequential(
  "C-Pay durable binding with original _pg_confirm (collector is an isolated local test double)",
  () => {
    it("collects once against the original student and obligation", async () => {
      expect(await confirm()).toMatchObject({
        status: "paid",
        duplicate: false,
      });
      expect(await count()).toBe(1);
      const row = (
        await db.query<{ details: Record<string, unknown> }>("select details from sf_collections")
      ).rows[0];
      expect(row?.details["allocations"]).toEqual([{ obligation_id: obligation, amount: 100 }]);
    });
    it("nine identical retries preserve one collection", async () => {
      await confirm();
      for (let n = 0; n < 9; n++)
        expect(await confirm()).toMatchObject({
          status: "paid",
          duplicate: true,
        });
      expect(await count()).toBe(1);
    });
    it("a new GUID for the same transaction still preserves one collection", async () => {
      await confirm();
      expect(await confirm({ guid: id(31), hash: "b".repeat(64) })).toMatchObject({
        duplicate: true,
      });
      expect(await count()).toBe(1);
    });
    it("same GUID with another signed body is refused", async () => {
      await confirm();
      await expect(confirm({ hash: "b".repeat(64) })).rejects.toThrow("replay_conflict");
      expect(await count()).toBe(1);
    });
    it.each([
      { merchant: 2 },
      { invoice: "INV2" },
      { product: 99 },
      { amount: 99 },
      { amount: 100.001 },
      { due: 99 },
      { status: 5 },
    ])("refuses incorrect provider values %j", async (changes) => {
      await expect(confirm(changes)).rejects.toThrow();
      expect(await count()).toBe(0);
    });
    it("wrong school link never collects", async () => {
      await db.query("update students set school_id=$1 where id=$2", [school2, student]);
      await expect(confirm()).rejects.toThrow();
      expect(await count()).toBe(0);
    });
    it("suspended school never collects", async () => {
      await db.query("update schools set is_active=false where id=$1", [school]);
      await expect(confirm()).rejects.toThrow();
      expect(await count()).toBe(0);
    });
    it("removed school activation is rechecked", async () => {
      await db.query("delete from pg_school_gateways where school_id=$1", [school]);
      await expect(confirm()).rejects.toThrow();
      expect(await count()).toBe(0);
    });
    it("changed request revision is refused", async () => {
      await db.query("update pg_requests set gateway_revision=2 where id=$1", [request]);
      await expect(confirm()).rejects.toThrow();
    });
    it("owner permission removal is rechecked by the original confirmer", async () => {
      await db.query("delete from qa_owners where user_id=$1", [owner]);
      await expect(confirm()).rejects.toThrow();
      expect(await count()).toBe(0);
    });
    it("one provider transaction cannot collect another branch invoice", async () => {
      await confirm();
      await expect(confirm({ merchant: 2, invoice: "INV2", guid: id(31) })).rejects.toThrow();
      expect(await count()).toBe(1);
    });
    it("another transaction cannot replace an already paid order", async () => {
      await confirm();
      await expect(confirm({ tx: 9002, guid: id(31) })).rejects.toThrow("transaction_conflict");
      expect(await count()).toBe(1);
    });
    it("approved does not collect and a subsequent paid Inquiry can collect", async () => {
      expect(await confirm({ status: 3 })).toMatchObject({
        status: "approved",
      });
      expect(await count()).toBe(0);
      expect(await confirm({ guid: id(31), status: 10 })).toMatchObject({
        status: "paid",
      });
      expect(await count()).toBe(1);
    });
    it("settled status 5 is no longer accepted as paid", async () => {
      await expect(confirm({ status: 5 })).rejects.toThrow("unknown_status");
      expect(await count()).toBe(0);
    });
    it.each([
      [4, "rejected"],
      [14, "not_paid"],
    ])("status %s records %s without collection", async (status, expected) => {
      expect(await confirm({ status })).toMatchObject({ status: expected });
      expect(await count()).toBe(0);
    });
    it.each([7, 13])(
      "refund status %s preserves the original collection and receipt details",
      async (status) => {
        await confirm();
        const before = (await db.query("select id,details from sf_collections")).rows;
        expect(await confirm({ status, guid: id(31), hash: "b".repeat(64) })).toMatchObject({
          status: status === 7 ? "refunded" : "partially_refunded",
        });
        expect((await db.query("select id,details from sf_collections")).rows).toEqual(before);
        expect(await count()).toBe(1);
        await expect(confirm({ status: 10, guid: id(32), hash: "c".repeat(64) })).rejects.toThrow(
          "refund_conflict",
        );
      },
    );
    it("binding is immutable", async () => {
      await expect(rpc("_cpay_test_bind", [request, 1, "OTHER", 101])).rejects.toThrow("immutable");
    });
    it("nonowner cannot configure merchant binding", async () => {
      await expect(
        rpc("_cpay_test_merchant_save", [outsider, gateway, school, 3, 7]),
      ).rejects.toThrow("scope");
    });
    it("wrong branch merchant cannot bind the order", async () => {
      await expect(rpc("_cpay_test_bind", [request, 2, "INV3", 101])).rejects.toThrow("mismatch");
    });
    it("anonymous and signed-in clients cannot read tables or call internal confirmation", async () => {
      for (const role of ["anon", "authenticated"]) {
        await db.exec(`SET LOCAL ROLE ${role}`);
        await expect(
          rpc("_cpay_test_confirm", [
            gateway,
            1,
            "INV1",
            9001,
            10,
            100,
            100,
            7,
            id(30),
            "a".repeat(64),
          ]),
        ).rejects.toThrow("permission denied");
        await db.exec("RESET ROLE");
        const result = await db.query<{ allowed: boolean }>(
          `SELECT has_table_privilege('${role}','cpay_test_orders','select') allowed`,
        );
        expect(result.rows[0]?.allowed).toBe(false);
      }
    });
    it("failure rolls back transaction claim and notification", async () => {
      await db.query("delete from qa_owners where user_id=$1", [owner]);
      await expect(confirm()).rejects.toThrow();
      const row = (
        await db.query<{ tx: string | null; n: number }>(
          "select cpay_transaction_id::text tx,(select count(*)::int from cpay_test_notifications) n from cpay_test_orders where request_id=$1",
          [request],
        )
      ).rows[0];
      expect(row).toEqual({ tx: null, n: 0 });
    });
  },
);

describe.sequential("C-Pay handler to SQL acceptance", () => {
  it("merchant-invoice isolation: same invoice number in two merchants collects only its own student", async () => {
    await db.query("delete from cpay_test_orders where request_id=$1", [request2]);
    await rpc("_cpay_test_bind", [request2, 2, "INV1", 102]);
    expect(await confirm()).toMatchObject({ status: "paid" });
    expect(await confirm({ merchant: 2, invoice: "INV1", tx: 9002, guid: id(31) })).toMatchObject({
      status: "paid",
    });
    expect(await count()).toBe(2);
    const second = (
      await db.query<{ details: Record<string, unknown> }>(
        "select details from sf_collections where id=$1",
        [request2],
      )
    ).rows[0];
    expect(second?.details["allocations"]).toEqual([{ obligation_id: obligation2, amount: 100 }]);
  });
  const paymentInfo = {
    MerchantId: 1,
    InvoiceNo: "INV1",
    DueAmount: 100,
    PaidAmount: 100,
    FeesOnMerchant: 1,
    FeesOnCustomer: 2,
    SettledAmount: 99,
    TotalPaidAmount: 102,
    PaymentStatusId: 10,
    CPayTransactionId: 9001,
    PspTransactionId: "PSP1",
    TransactionTime: "2026-12-22 10:00:00",
    PspResponseMessage: "Success",
    PspResponseCode: "200",
    PspName: "synthetic",
    PaymentMethod: "card",
    OrderTypeId: 1,
    PaymentNetworkTransactionNo: "N1",
    PspOrderId: "O1",
    ProductId: 7,
  };
  function notification(overrides: Record<string, unknown> = {}, forged = false) {
    const raw = JSON.stringify({
      EventTypeId: 1,
      PaymentInfo: { ...paymentInfo, ...overrides },
    });
    return new Request("http://localhost:8080/api/public/payments/cpay-test/webhook", {
      method: "POST",
      body: raw,
      headers: {
        "Content-Type": "application/json",
        GUID: id(30),
        MessageTypeId: "17",
        TimeStamp: "2026-12-22 10:00:00",
        TokenKey: "synthetic-token",
        Signature: forged ? "a".repeat(64) : cpaySign(raw, "synthetic-product-hmac"),
      },
    });
  }
  const inquiry = vi.fn(async (orderId: number) => ({
    PaymentInfo: { ...paymentInfo, OrderId: orderId },
  }));
  it("handler: signed Webhook requires Inquiry, traverses the original SQL confirmer and deduplicates", async () => {
    const first = await cpayTestWebhook(notification(), undefined, inquiry);
    expect(first.headers.get("ErrorCode")).toBe("1");
    expect(await count()).toBe(1);
    const body = await first.text();
    expect(cpayVerify(body, first.headers.get("Signature"), "synthetic-product-hmac")).toBe(true);
    expect(JSON.parse(body)).toMatchObject({
      InvoiceNo: "INV1",
      PaidAmount: 100,
    });
    expect(inquiry).toHaveBeenCalledTimes(1);
    expect(
      (await cpayTestWebhook(notification(), undefined, inquiry)).headers.get("ErrorCode"),
    ).toBe("1");
    expect(inquiry).toHaveBeenCalledTimes(1);
    expect(await count()).toBe(1);
  });
  it("handler: EventTypeId 2 reaches only refund reconciliation and preserves the receipt", async () => {
    await confirm();
    const before = (await db.query("select id,details from sf_collections")).rows;
    const raw = JSON.stringify({
      EventTypeId: 2,
      RefundInfo: {
        ProductId: 7,
        MerchantId: 1,
        OrderId: 101,
        RefundStatusId: 1,
        RefundedAmount: 25,
        TotalRefundedAmount: 25,
      },
    });
    const makeRequest = () =>
      new Request("http://localhost:8080/api/public/payments/cpay-test/webhook", {
        method: "POST",
        body: raw,
        headers: {
          GUID: id(31),
          MessageTypeId: "17",
          TimeStamp: "2026-08-09 06:16:51.931329452 +0000 UTC",
          TokenKey: "synthetic-token",
          Signature: cpaySign(raw, "synthetic-product-hmac"),
        },
      });
    const refundInquiry = vi.fn(async (orderId: number) => ({
      PaymentInfo: {
        ...paymentInfo,
        OrderId: orderId,
        CurrencyCode: "SAR" as const,
        PaymentStatusId: 13,
      },
    }));
    for (let n = 0; n < 2; n++) {
      const response = await cpayTestWebhook(makeRequest(), undefined, refundInquiry);
      expect(response.headers.get("ErrorCode")).toBe("1");
      expect(await response.text()).toBe("{}");
    }
    expect((await db.query("select id,details from sf_collections")).rows).toEqual(before);
    expect(await count()).toBe(1);
  });
  it("handler: forged Webhook never reaches the SQL collection", async () => {
    expect((await cpayTestWebhook(notification({}, true))).status).toBe(401);
    expect(await count()).toBe(0);
  });
  it("handler: signed wrong-school invoice receives a rejection without collecting", async () => {
    const result = await cpayTestWebhook(notification({ MerchantId: 2 }), undefined, inquiry);
    expect(result.status).toBe(200);
    expect(result.headers.get("ErrorCode")).toBe("7");
    expect(await count()).toBe(0);
  });
  it("handler: mismatched signed Inquiry never reaches SQL confirmation", async () => {
    const mismatched = vi.fn(async () => ({
      PaymentInfo: { ...paymentInfo, OrderId: 101, PaidAmount: 99 },
    }));
    const result = await cpayTestWebhook(notification(), undefined, mismatched);
    expect(result.headers.get("ErrorCode")).toBe("7");
    expect(await count()).toBe(0);
    expect(
      (await db.query<{ n: number }>("select count(*)::int n from cpay_test_notifications")).rows[0]
        ?.n,
    ).toBe(0);
  });
  it("handler: signed Callback resolves the durable order and never collects browser success", async () => {
    const params = new URLSearchParams({
      OrderId: "101",
      PaidAmount: "999.000",
      PaymentStatusId: "10",
      ErrorCode: "1",
      ErrorDesc: "Success",
    });
    params.set("Signature", cpaySign(cpayCallbackCanonical(params), "synthetic-product-hmac"));
    const result = await cpayTestCallback(
      new Request(
        `http://localhost:8080/api/public/payments/cpay-test/callback?${params}&gateway=foreign`,
      ),
    );
    expect(result.status).toBe(200);
    expect(await count()).toBe(0);
    expect(await result.text()).not.toContain("999");
  });
  it("handler: signed Inquiry binds the order then uses the same collection and deduplicates", async () => {
    await db.query("delete from cpay_test_orders where request_id=$1", [request]);
    const transport = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const h = new Headers(init?.headers);
      const raw = JSON.stringify({
        PaymentInfo: { ...paymentInfo, OrderId: 101 },
      });
      return new Response(raw, {
        headers: {
          GUID: h.get("GUID") ?? "",
          MessageTypeId: "8",
          ErrorCode: "1",
          Signature: cpaySign(raw, "synthetic-product-hmac"),
        },
      });
    });
    expect(await cpayRecoverRequest(request, transport)).toMatchObject({
      status: "paid",
      duplicate: false,
    });
    expect(await cpayRecoverRequest(request, transport)).toMatchObject({
      duplicate: true,
    });
    expect(await count()).toBe(1);
  });
  it("handler: wrong signed Inquiry amount never creates a binding or collection", async () => {
    await db.query("delete from cpay_test_orders where request_id=$1", [request]);
    const transport = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const h = new Headers(init?.headers);
      const raw = JSON.stringify({
        PaymentInfo: { ...paymentInfo, OrderId: 101, PaidAmount: 99 },
      });
      return new Response(raw, {
        headers: {
          GUID: h.get("GUID") ?? "",
          MessageTypeId: "8",
          ErrorCode: "1",
          Signature: cpaySign(raw, "synthetic-product-hmac"),
        },
      });
    });
    await expect(cpayRecoverRequest(request, transport)).rejects.toThrow("لا تطابق");
    expect(await count()).toBe(0);
    const bound = await db.query("select request_id from cpay_test_orders where request_id=$1", [
      request,
    ]);
    expect(bound.rows).toHaveLength(0);
  });
});
