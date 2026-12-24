// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const owner = "00000000-0000-4000-8000-000000000001",
  staff = "00000000-0000-4000-8000-000000000002";
const org = "00000000-0000-4000-8000-000000000003",
  connection = "00000000-0000-4000-8000-000000000004";
const school = "00000000-0000-4000-8000-000000000005",
  otherSchool = "00000000-0000-4000-8000-000000000006";
const operation = "00000000-0000-4000-8000-000000000007";
type OperationResult = { total: number; items: Record<string, unknown>[] };

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;
   CREATE TABLE organizations(id uuid primary key);CREATE TABLE schools(id uuid primary key,org_id uuid,name text);
   CREATE TABLE wf_connections(id uuid primary key,org_id uuid,wafeq_organization_id text,wafeq_organization_name text);
   CREATE TABLE wf_operations(id uuid primary key,connection_id uuid,school_id uuid,source_type text,source_id text,operation text,external_id text,wafeq_id text,state text,simulation_state text,attempts integer,next_retry_at timestamptz,created_at timestamptz,updated_at timestamptz,mapping_snapshot jsonb,fence bigint,request_payload jsonb,source_snapshot jsonb,last_error text);
   CREATE TABLE wf_audit(id uuid primary key default gen_random_uuid(),connection_id uuid,action text,after_data jsonb,created_at timestamptz);
   CREATE TABLE wf_findings(id uuid primary key default gen_random_uuid(),connection_id uuid,source_id text,wafeq_id text,kind text,difference jsonb,created_at timestamptz);
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$;
   CREATE FUNCTION _wf_owner(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $2='${owner}'::uuid$$;
   CREATE FUNCTION _wf_connection_authorize(uuid,uuid,uuid,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF $1 IS NULL OR $2<>'${org}'::uuid OR $3<>'${connection}'::uuid THEN RAISE EXCEPTION 'not_authorized';END IF;END$$;
   CREATE FUNCTION _wf_school_allowed(uuid,uuid,uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT $2='${owner}'::uuid OR $2='${staff}'::uuid AND $3='${school}'::uuid$$;
   CREATE FUNCTION _wf_read_schools(uuid,uuid,text) RETURNS TABLE(school_id uuid) LANGUAGE sql AS $$SELECT '${school}'::uuid WHERE $2='${staff}'::uuid OR $2='${owner}'::uuid$$;
   INSERT INTO organizations VALUES('${org}');INSERT INTO schools VALUES('${school}','${org}','School one'),('${otherSchool}','${org}','School two');
   INSERT INTO wf_connections VALUES('${connection}','${org}','org_demo','Demo');
   INSERT INTO wf_operations VALUES('${operation}','${connection}','${school}','sf_collections','collection','payment.create','rikaz:sf_collections:collection','pay_one','succeeded','not_run',1,null,'2026-12-16T10:00:00Z','2026-12-16T10:02:00Z','{}',2,'{"amount":"100.00","currency":"SAR","secret":"not projected"}','{"outlet_id":"outlet-1","private":"not projected"}','response_lost'),('00000000-0000-4000-8000-000000000008','${connection}','${otherSchool}','sf_collections','other','payment.create','rikaz:sf_collections:other',null,'blocked','not_run',0,null,'2026-12-16T10:00:00Z','2026-12-16T10:00:00Z','{}',0,'{}','{}',null);
   INSERT INTO wf_audit(connection_id,action,after_data,created_at) VALUES('${connection}','worker.claim','{"operation_id":"${operation}"}','2026-12-16T10:01:00Z'),('${connection}','worker.succeeded','{"operation_id":"${operation}","document":"pay_one"}','2026-12-16T10:02:00Z');`);
  await db.exec(
    readFileSync(new URL("../../db/wafeq-phase3-operation-log.sql", import.meta.url), "utf8"),
  );
}, 30000);
afterAll(() => db.close());

it("returns scoped operation evidence and audited timestamps without raw payloads or unsafe errors", async () => {
  await db.query(`SELECT set_config('test.uid','${owner}',false)`);
  const result = await db.query<{ value: OperationResult }>(
    "SELECT wf_operations_list($1,$2) value",
    [org, connection],
  );
  const value = result.rows[0]!["value"];
  expect(value.total).toBe(2);
  expect(value.items[0]).toMatchObject({
    id: operation,
    external_id: "rikaz:sf_collections:collection",
    operation_reference: "rikaz:sf_collections:collection",
    organization_id: "org_demo",
    organization_name: "Demo",
    school_name: "School one",
    outlet_id: "outlet-1",
    last_error: "response_lost",
    last_attempt_at: "2026-12-16T10:01:00+00:00",
    last_success_at: "2026-12-16T10:02:00+00:00",
  });
  expect(value.items[0]).not.toHaveProperty("request_payload");
  expect(value.items[0]).not.toHaveProperty("source_snapshot");
});

it("keeps branch isolation and replaces unknown raw diagnostics with a fixed public code", async () => {
  await db.query("UPDATE wf_operations SET last_error=$1 WHERE id=$2", [
    "secret response prose",
    operation,
  ]);
  await db.query(`SELECT set_config('test.uid','${staff}',false)`);
  const result = await db.query<{ value: OperationResult }>(
    "SELECT wf_operations_list($1,$2) value",
    [org, connection],
  );
  const value = result.rows[0]!["value"];
  expect(value.total).toBe(1);
  expect(value.items[0]).toMatchObject({
    id: operation,
    school_id: school,
    last_error: "wafeq_operation_failed",
  });
  await expect(
    db.query("SELECT wf_operations_list($1,$2,$3)", [org, connection, otherSchool]),
  ).rejects.toThrow();
  expect(
    (
      await db.query(
        "SELECT has_function_privilege('anon','wf_operations_list(uuid,uuid,uuid,date,date,text,integer)','EXECUTE') allowed",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
});
