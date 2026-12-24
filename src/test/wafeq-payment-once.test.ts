// @vitest-environment node
import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite(),
  actor = "d3e704be-32b4-4cce-9b8b-7e459d143783",
  connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
  id = "d286920e-72be-4245-b6cb-578a10c6b7a1";
const proof = () =>
  JSON.stringify({
    duplicateSearchComplete: true,
    noExistingReceipt: true,
    amount: "250",
    verifiedAt: new Date().toISOString(),
  });
beforeAll(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema extensions;
 create function extensions.digest(text,text) returns bytea language sql as $$select decode('00','hex')$$;
 create table wf_connections(id uuid primary key,org_id uuid,name text,environment text,status text,financial_posting_enabled boolean,wafeq_organization_id text);
 create table wf_operations(id uuid primary key,connection_id uuid,operation text,source_type text,source_id text,state text,last_error text,attempts int,wafeq_id text,lease_until timestamptz,lease_owner text,fence bigint,source_hash text,mapping_snapshot jsonb,request_payload jsonb,request_hash text,next_retry_at timestamptz,updated_at timestamptz);
 create table wf_audit(connection_id uuid,action text,before_data jsonb,after_data jsonb);
 create function _wf_test_operation_allowed(uuid,uuid,uuid,uuid) returns boolean language sql as $$select $1='${actor}'::uuid$$;
 create function _wf_source(uuid,text,uuid) returns jsonb language sql as $$select '{"amount":250.00,"method":"mada","date":"2026-12-14","wafeq_id":null,"accounting_confirmed":false}'::jsonb$$;
 create function _wf_snapshot(uuid,jsonb) returns jsonb language sql as $$select '{"collection_outlet":{"account_id":"acc_gsscEKbWX6kAjStPXz7rWM"},"linked_student_customer":{"contact_id":"co_6An5hYk3qj8C7TEEfJzdQ2"}}'::jsonb$$;
 create function _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) returns void language sql as $$insert into wf_audit values($2,$4,$5,$6)$$;
 insert into wf_connections values('${connection}','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','اختبار','demo','connected',false,'org_jCBmR86vFM3esU');
 insert into wf_operations(id,connection_id,operation,source_type,source_id,state,last_error,attempts,fence,source_hash,mapping_snapshot,request_payload) values('${id}','${connection}','payment.create','sf_collections','b76d5167-cc61-422e-b43c-36784d8a83c4','failed','dead_letter',1,1,'00','{}','{"amount":250,"currency":"SAR","external_id":"rikaz:sf_collections:b76d5167-cc61-422e-b43c-36784d8a83c4","invoice_payments":[{"invoice":"inv_YCQjau2YC8SJG9u8bz7Fs3","amount":250}]}');`);
  await db.exec(readFileSync(new URL("../../db/wafeq-payment-once.sql", import.meta.url), "utf8"));
});
afterAll(() => db.close());
it("refuses anyone outside the actual owner scope", async () => {
  await expect(
    db.query("select _wf_payment_once_requalify($1,$2::jsonb)", [
      "00000000-0000-4000-8000-000000000000",
      proof(),
    ]),
  ).rejects.toThrow("approved_payment_scope_required");
});
it("refuses missing/stale/incomplete absence proof without changing the operation", async () => {
  for (const p of [
    {},
    {
      duplicateSearchComplete: true,
      noExistingReceipt: true,
      amount: "250",
      verifiedAt: "2020-01-01T00:00:00Z",
    },
  ])
    await expect(
      db.query("select _wf_payment_once_requalify($1,$2::jsonb)", [actor, JSON.stringify(p)]),
    ).rejects.toThrow("fresh_payment_absence_proof_required");
});
it("requalifies only the same operation and retains the entire original failure/attempt in immutable audit", async () => {
  await db.query("select _wf_payment_once_requalify($1,$2::jsonb)", [actor, proof()]);
  expect((await db.query("select id,state,attempts,last_error from wf_operations")).rows).toEqual([
    { id, state: "pending", attempts: 1, last_error: null },
  ]);
  const audit = (
    await db.query<{
      before_data: { state: string; attempts: number; last_error: string };
    }>("select before_data from wf_audit")
  ).rows[0];
  expect(audit?.before_data).toMatchObject({
    state: "failed",
    attempts: 1,
    last_error: "dead_letter",
  });
});
it("cannot requalify a second time under the same explicit approval", async () => {
  await expect(
    db.query("select _wf_payment_once_requalify($1,$2::jsonb)", [actor, proof()]),
  ).rejects.toThrow("payment_once_approval_consumed");
});
it("consumes the dispatch authorization exactly once before an external request", async () => {
  await db.exec(
    `update wf_operations set attempts=2,state='processing',fence=2,lease_owner='${actor}',lease_until=now()+interval '1 minute'`,
  );
  await db.query("select _wf_payment_once_dispatch($1,2)", [actor]);
  await expect(db.query("select _wf_payment_once_dispatch($1,2)", [actor])).rejects.toThrow(
    "payment_once_approval_consumed",
  );
});
it("blocks another sending claim but permits read-only recovery fencing without adding an attempt", async () => {
  await expect(db.exec("update wf_operations set attempts=3")).rejects.toThrow(
    "payment_once_attempt_exhausted",
  );
  await db.exec("update wf_operations set fence=3");
  expect((await db.query("select attempts from wf_operations")).rows).toEqual([{ attempts: 2 }]);
});
