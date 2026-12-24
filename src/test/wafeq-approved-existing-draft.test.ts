// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
const db = new PGlite();
const owner = "d3e704be-32b4-4cce-9b8b-7e459d143783",
  org = "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074";
const connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
  operation = "34ef76d6-d158-47f7-aa55-fd18df3acf94";
const school = "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427",
  student = "9ff7971a-c01c-4fa8-b50f-62336f4b9b8e",
  source = "2d72c2a6-95ec-4205-b553-705a18f03122";
const sql = readFileSync(
  new URL("../../db/wafeq-approved-existing-draft.sql", import.meta.url),
  "utf8",
);
beforeAll(async () => {
  await db.exec(`CREATE SCHEMA private; CREATE TABLE private.bank_test_environment(id boolean,project_ref text);
 INSERT INTO private.bank_test_environment VALUES(true,'czoaudsfbinpkwqsmhrd');
 CREATE TABLE wf_connections(id uuid,org_id uuid,name text,environment text,status text,financial_posting_enabled boolean,wafeq_organization_id text);
 CREATE TABLE wf_operations(id uuid,connection_id uuid,school_id uuid,source_type text,source_id text,operation text,request_payload jsonb,request_hash text,source_hash text,attempts int,state text);
 CREATE TABLE schools(id uuid,org_id uuid,is_active boolean); CREATE TABLE organizations(id uuid,is_active boolean);
 CREATE TABLE private.bank_finance_test_scopes(org_id uuid,school_id uuid,enabled boolean,owner_authorized boolean,execution_enabled boolean,account_id uuid);
 CREATE TABLE bank_accounts(id uuid,org_id uuid,school_id uuid,is_active boolean,is_synthetic boolean,bank_id uuid); CREATE TABLE banks(id uuid,code text);
 CREATE TABLE students(id uuid,is_synthetic boolean,csmart_no text,national_id text); CREATE TABLE sf_obligations(id uuid,student_id uuid,school_id uuid,amount numeric); CREATE TABLE sf_collections(id uuid,student_id uuid,school_id uuid);
 CREATE TABLE sf_allocations(obligation_id uuid); CREATE TABLE wf_customer_links(connection_id uuid,party_kind text,party_id uuid,ended_at timestamptz,verified_at timestamptz,student_number text,wafeq_organization_id text,wafeq_contact_id text);
 CREATE FUNCTION _wf_owner(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${org}'::uuid AND $2='${owner}'::uuid$$;
 CREATE FUNCTION section_enabled(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
 INSERT INTO schools VALUES('${school}','${org}',true); INSERT INTO organizations VALUES('${org}',true);
 INSERT INTO banks VALUES('${school}','MOCK'); INSERT INTO bank_accounts VALUES('${school}','${org}','${school}',true,true,'${school}');
 INSERT INTO private.bank_finance_test_scopes VALUES('${org}','${school}',true,true,true,'${school}');`);
  const original = readFileSync(
    new URL(
      "../../supabase/migrations/20261215090511_995db378-c3e2-4e6c-9ceb-f6853d9d560c.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(
    original.slice(
      original.indexOf("CREATE FUNCTION public._wf_test_operation_allowed"),
      original.indexOf("REVOKE ALL"),
    ),
  );
  await db.exec(sql);
}, 30000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec(`TRUNCATE wf_connections,wf_operations,students,sf_obligations,sf_collections,sf_allocations,wf_customer_links;
 INSERT INTO wf_connections VALUES('${connection}','${org}','اختبار','demo','connected',false,'org_jCBmR86vFM3esU');
 INSERT INTO wf_operations VALUES('${operation}','${connection}','${school}','sf_obligations','${source}','invoice.create','{"status":"DRAFT"}','edb8cac07e465cc93937efa9230bc9eb00d73d91605bb57864ac93741b5ea5c6','b01b9b8c63c634fb15a54e8fe4a518119d2443ad5cef26a2b67e8b1e442dec99',0,'blocked');
 INSERT INTO students VALUES('${student}',false,'10021','existing-fixture-identity');
 INSERT INTO sf_obligations VALUES('${source}','${student}','${school}',250);
 INSERT INTO wf_customer_links VALUES('${connection}','student','${student}',null,now(),'10021','org_jCBmR86vFM3esU','co_h3SnzgGdRo695Uq4PtShck');`);
});
async function allowed(actor: string | null = owner, id = operation) {
  const r = await db.query<{ ok: boolean }>(
    "SELECT _wf_test_operation_allowed($1,$2,$3,$4) AS ok",
    [actor, org, connection, id],
  );
  return r.rows[0]?.ok;
}
it("permits only the exact approved source-backed250 draft", async () =>
  expect(await allowed()).toBe(true));
it("refuses anonymous and other actors", async () => {
  expect(await allowed(null)).toBe(false);
  expect(await allowed(student)).toBe(false);
});
it.each([
  "UPDATE wf_operations SET id='00000000-0000-4000-8000-000000000099'",
  "UPDATE wf_operations SET request_hash='changed'",
  "UPDATE wf_operations SET source_hash='changed'",
  "UPDATE wf_operations SET request_payload='{}'",
  "UPDATE wf_operations SET attempts=1,state='failed'",
  "UPDATE wf_operations SET attempts=2,state='unknown'",
  "UPDATE wf_operations SET operation='payment.create',source_type='sf_collections'",
  "UPDATE wf_connections SET environment='live'",
  "UPDATE wf_connections SET financial_posting_enabled=true",
  "UPDATE students SET csmart_no='different'",
  "UPDATE sf_obligations SET amount=200",
  "UPDATE wf_customer_links SET wafeq_contact_id='other-student'",
  "UPDATE wf_customer_links SET verified_at=null",
  `INSERT INTO sf_allocations VALUES('${source}')`,
])("fails closed after %s", async (change) => {
  await db.exec(change);
  expect(await allowed()).toBe(false);
});
it("allows one in-flight attempt/read-only recovery but no second send grant", async () => {
  await db.exec("UPDATE wf_operations SET attempts=1,state='unknown'");
  expect(await allowed()).toBe(true);
  await db.exec("UPDATE wf_operations SET attempts=2");
  expect(await allowed()).toBe(false);
});
it("preserves the prior synthetic invoice/payment scope", async () => {
  await db.exec(
    `UPDATE students SET is_synthetic=true;UPDATE wf_operations SET id='${student}',request_hash='legacy';`,
  );
  expect(await allowed(owner, student)).toBe(true);
  await db.exec(
    `INSERT INTO sf_collections VALUES('${source}','${student}','${school}');UPDATE wf_operations SET source_type='sf_collections',operation='payment.create';`,
  );
  expect(await allowed(owner, student)).toBe(true);
});
it("migration is idempotent", async () => {
  await db.exec(sql);
  expect(await allowed()).toBe(true);
});
