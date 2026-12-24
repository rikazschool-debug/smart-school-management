// @vitest-environment node
import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
const org = "00000000-0000-4000-8000-000000000001",
  school = "00000000-0000-4000-8000-000000000002",
  collection = "00000000-0000-4000-8000-000000000003",
  connection = "00000000-0000-4000-8000-000000000004",
  actor = "00000000-0000-4000-8000-000000000005";
beforeAll(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role;
 create table wf_connections(id uuid primary key,org_id uuid);
 create table sf_collections(id uuid primary key,org_id uuid,school_id uuid,status text,amount numeric,paid_at date,method text,wafeq_id text,accounting_confirmed boolean default false,updated_at timestamptz);
 create table wf_operations(id uuid primary key,connection_id uuid,school_id uuid,source_type text,source_id text,operation text,state text,wafeq_id text,fence bigint,lease_owner text,lease_until timestamptz,request_payload jsonb);
 create table audit(data jsonb);
 create function _wf_source(uuid,text,uuid) returns jsonb language sql as $$select '{"transfer_approved":false,"bank_linked":false,"bank_approved":false}'::jsonb$$;
 create function _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) returns void language sql as $$insert into audit values($6)$$;
 insert into wf_connections values('${connection}','${org}');
 insert into sf_collections(id,org_id,school_id,status,amount,paid_at,method) values('${collection}','${org}','${school}','pending_accounting',250,'2026-12-14','mada');
 insert into wf_operations values('${collection}','${connection}','${school}','sf_collections','${collection}','payment.create','processing',null,1,'${actor}',now()+interval '1 minute','{"amount":250,"date":"2026-12-14","external_id":"rikaz:sf_collections:${collection}"}');`);
  await db.exec(
    readFileSync(new URL("../../db/wafeq-payment-receipt.sql", import.meta.url), "utf8"),
  );
});
afterAll(() => db.close());
it("simulation/refusal never marks a collection officially confirmed", async () => {
  await db.exec(`update wf_operations set state='needs_review' where id='${collection}'`);
  expect((await db.query("select wafeq_id,accounting_confirmed from sf_collections")).rows).toEqual(
    [{ wafeq_id: null, accounting_confirmed: false }],
  );
  await db.exec(`update wf_operations set state='processing' where id='${collection}'`);
});
it("rejects an unfenced success without changing the collection", async () => {
  await expect(
    db.exec(
      `update wf_operations set state='succeeded',wafeq_id='pay_bad' where id='${collection}'`,
    ),
  ).rejects.toThrow("verified_payment_finish_required");
});
it("bank transfers still require accountant approval at finish", async () => {
  await db.exec(`update sf_collections set method='bank' where id='${collection}'`);
  await expect(
    db.exec(
      `update wf_operations set state='succeeded',wafeq_id='pay_good',lease_owner=null,lease_until=null where id='${collection}'`,
    ),
  ).rejects.toThrow("accountant_approval_required");
  await db.exec(`update sf_collections set method='mada' where id='${collection}'`);
});
it("saves the verified receipt on the original collection atomically and preserves its amount", async () => {
  await db.exec(
    `update wf_operations set state='succeeded',wafeq_id='pay_good',lease_owner=null,lease_until=null where id='${collection}'`,
  );
  expect(
    (await db.query("select wafeq_id,accounting_confirmed,amount from sf_collections")).rows,
  ).toEqual([{ wafeq_id: "pay_good", accounting_confirmed: true, amount: "250" }]);
  expect((await db.query("select count(*)::int as n from audit")).rows).toEqual([{ n: 1 }]);
});
it("replay retains one saved receipt and refuses changed identity", async () => {
  await db.exec(`update wf_operations set state='succeeded' where id='${collection}'`);
  expect((await db.query("select count(*)::int as n from audit")).rows).toEqual([{ n: 1 }]);
  await expect(
    db.exec(`update wf_operations set wafeq_id='pay_duplicate' where id='${collection}'`),
  ).rejects.toThrow("payment_identity_immutable");
});
