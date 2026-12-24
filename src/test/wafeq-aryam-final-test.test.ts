// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, beforeEach, it, expect } from "vitest";
const db = new PGlite(),
  actor = "d3e704be-32b4-4cce-9b8b-7e459d143783";
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA private;CREATE TABLE private.bank_test_environment(id boolean,project_ref text);INSERT INTO private.bank_test_environment VALUES(true,'czoaudsfbinpkwqsmhrd');
CREATE TABLE wf_connections(id uuid,org_id uuid,name text,environment text,status text,financial_posting_enabled boolean,wafeq_organization_id text,revision int);
CREATE TABLE wf_operations(id uuid,connection_id uuid,wafeq_id text,state text,source_id text,lease_until timestamptz,lease_owner text,fence bigint,request_payload jsonb);
CREATE TABLE students(id uuid,csmart_no text);CREATE TABLE sf_obligations(id uuid,student_id uuid,school_id uuid,amount numeric);
CREATE TABLE wf_customer_links(connection_id uuid,party_kind text,party_id uuid,student_number text,verified_at timestamptz,ended_at timestamptz,wafeq_organization_id text,wafeq_contact_id text);
CREATE TABLE wf_audit(connection_id uuid,action text,after_data jsonb);
CREATE FUNCTION _wf_owner(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $2='${actor}'::uuid$$;
CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) RETURNS void LANGUAGE sql AS $$INSERT INTO wf_audit VALUES($2,$4,$6)$$;
INSERT INTO wf_connections VALUES('b95a27b8-6adc-4f04-b752-1b8e1d7850f5','a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074','اختبار','demo','connected',false,'org_jCBmR86vFM3esU',1);
INSERT INTO wf_operations VALUES('34ef76d6-d158-47f7-aa55-fd18df3acf94','b95a27b8-6adc-4f04-b752-1b8e1d7850f5','inv_2c27vTz9eZHADuev6XhsJe','succeeded','2d72c2a6-95ec-4205-b553-705a18f03122',null,null,1,'{}');
INSERT INTO students VALUES('9ff7971a-c01c-4fa8-b50f-62336f4b9b8e','10021');INSERT INTO wf_customer_links VALUES('b95a27b8-6adc-4f04-b752-1b8e1d7850f5','student','9ff7971a-c01c-4fa8-b50f-62336f4b9b8e','10021',now(),null,'org_jCBmR86vFM3esU','co_h3SnzgGdRo695Uq4PtShck');`);
  await db.exec(
    readFileSync(new URL("../../db/wafeq-aryam-final-test.sql", import.meta.url), "utf8"),
  );
}, 30000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec(
    "TRUNCATE wf_audit; UPDATE wf_operations SET fence=1,lease_owner=null,lease_until=null",
  );
});
const call = (
  who: string | null,
  action: string,
  fence: number | null = null,
  doc: unknown = null,
) => db.query("SELECT _wf_aryam_final_action($1,$2,$3,$4)", [who, action, fence, doc]);
it("rejects wrong owners without a financial send", async () => {
  await expect(call(null, "claim")).rejects.toThrow("aryam_approved_test_scope_required");
  await expect(call("00000000-0000-4000-8000-000000000000", "claim")).rejects.toThrow(
    "aryam_approved_test_scope_required",
  );
});
it("claims once and refuses concurrent/stale dispatch", async () => {
  await call(actor, "claim");
  await expect(call(actor, "claim")).rejects.toThrow("aryam_final_action_running");
  await expect(call(actor, "dispatch", 1)).rejects.toThrow("aryam_final_fence_changed");
});
it("records a single dispatch budget and prevents a second PATCH", async () => {
  await call(actor, "claim");
  await call(actor, "dispatch", 2);
  await expect(call(actor, "dispatch", 2)).rejects.toThrow("aryam_final_send_consumed");
});
it("refuses draft, other contact or wrong balance at finish", async () => {
  await call(actor, "claim");
  for (const d of [
    {},
    { id: "inv_2c27vTz9eZHADuev6XhsJe", contact: "other" },
    {
      id: "inv_2c27vTz9eZHADuev6XhsJe",
      contact: "co_h3SnzgGdRo695Uq4PtShck",
      status: "DRAFT",
      journal: "j",
      currency: "SAR",
      amount: 250,
      tax_amount: 32.61,
      balance: 250,
    },
  ])
    await expect(call(actor, "finish", 2, d)).rejects.toThrow("aryam_final_readback_mismatch");
});
it("accepts the issued original only and preserves invoice identity", async () => {
  await call(actor, "claim");
  await call(actor, "finish", 2, {
    id: "inv_2c27vTz9eZHADuev6XhsJe",
    contact: "co_h3SnzgGdRo695Uq4PtShck",
    status: "FINALIZED",
    journal: "j",
    currency: "SAR",
    amount: 250,
    tax_amount: 32.61,
    balance: 250,
  });
  expect((await db.query("SELECT wafeq_id FROM wf_operations")).rows[0]).toEqual({
    wafeq_id: "inv_2c27vTz9eZHADuev6XhsJe",
  });
});
it("blocks collection delegation outside the approved scope", async () => {
  await expect(db.query("SELECT _sf_aryam_collect_test($1)", [null])).rejects.toThrow(
    "aryam_test_collection_scope_required",
  );
});
