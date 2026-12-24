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
    "create function _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) returns void language sql as 'select';",
  );
  await db.exec(readFileSync("db/wafeq-operations-search.sql", "utf8"));
}, 30000);
afterAll(() => db.close());
const read = async (actor: string, args: unknown[] = []) => {
  await db.query("select set_config('test.uid',$1,false)", [actor]);
  const placeholders = args.map((_, i) => `$${i + 3}`).join(",");
  return (
    await db.query<{ value: OperationResult }>(
      `select wf_operations_search($1,$2${placeholders ? "," + placeholders : ""}) value`,
      [org, connection, ...args],
    )
  ).rows[0]!.value;
};
beforeAll(async () => {
  await db.exec(`insert into wf_operations(id,connection_id,school_id,source_type,source_id,operation,external_id,state,created_at,request_payload)
 select md5('operation-'||i)::uuid,'${connection}','${school}','sf_collections','source-'||i,'payment.create','REF-'||lpad(i::text,4,'0'),'succeeded','2026-12-21T01:00:00Z'::timestamptz + i*interval '1 second','{"amount":"500.00","currency":"SAR"}'::jsonb from generate_series(1,121) i;`);
});
it("finds a matching operation beyond the unfiltered first 50 with an exact count", async () => {
  const first = await read(owner);
  expect(first.total).toBe(123);
  expect(first.items).toHaveLength(50);
  expect(first.items.some((x) => x["external_id"] === "REF-0001")).toBe(false);
  const match = await read(owner, [null, null, null, null, 0, "REF-0001", "succeeded"]);
  expect(match.total).toBe(1);
  expect(match.items[0]?.["external_id"]).toBe("REF-0001");
});
it("counts and pages all matching statuses before the limit and uses literal search", async () => {
  const first = await read(owner, [
    school,
    "2026-12-21",
    "2026-12-21",
    "payment.create",
    0,
    "REF-",
    "succeeded",
  ]);
  const second = await read(owner, [
    school,
    "2026-12-21",
    "2026-12-21",
    "payment.create",
    50,
    "REF-",
    "succeeded",
  ]);
  const third = await read(owner, [
    school,
    "2026-12-21",
    "2026-12-21",
    "payment.create",
    100,
    "REF-",
    "succeeded",
  ]);
  expect([first.total, second.total, third.total]).toEqual([121, 121, 121]);
  expect([first.items.length, second.items.length, third.items.length]).toEqual([50, 50, 21]);
  expect(new Set([...first.items, ...second.items, ...third.items].map((x) => x["id"])).size).toBe(
    121,
  );
  expect((await read(owner, [null, null, null, null, 0, "%"])).total).toBe(0);
});
it("keeps branch totals, requested-school refusal and connection isolation", async () => {
  expect((await read(staff)).total).toBe(122);
  await expect(read(staff, [otherSchool])).rejects.toThrow();
  await expect(
    db.query("select wf_operations_search($1,$2)", [org, "00000000-0000-4000-8000-000000000099"]),
  ).rejects.toThrow();
});
it("exports all matching records through actual SQL pages and typed Excel without payload leakage", async () => {
  const { allOperationResults, operationExportRows } =
    await import("@/lib/wafeq-operations-export");
  const rows = await allOperationResults((offset, until) =>
    read(owner, [
      school,
      "2026-12-21",
      "2026-12-21",
      "payment.create",
      offset,
      "REF-",
      "succeeded",
      until,
    ]),
  );
  expect(rows).toHaveLength(121);
  expect(operationExportRows(rows).every((x) => x[2] === 500)).toBe(true);
  expect(rows.every((x) => !("request_payload" in x) && !("source_snapshot" in x))).toBe(true);
});
it("denies anonymous calls and exposes only the intentional authenticated scoped facade", async () => {
  await db.query("select set_config('test.uid','',false)");
  await expect(db.query("select wf_operations_search($1,$2)", [org, connection])).rejects.toThrow();
  const grants = await db.query<{ anon: boolean; authenticated: boolean }>(
    "select has_function_privilege('anon','wf_operations_search(uuid,uuid,uuid,date,date,text,integer,text,text,timestamptz)','execute') anon,has_function_privilege('authenticated','wf_operations_search(uuid,uuid,uuid,date,date,text,integer,text,text,timestamptz)','execute') authenticated",
  );
  expect(grants.rows[0]).toEqual({ anon: false, authenticated: true });
  const internal = await db.query<{ allowed: boolean; definer: boolean }>(
    "select has_function_privilege('authenticated','_wf_operations_search(uuid,uuid,uuid,date,date,text,integer,text,text,timestamptz)','execute') allowed,(select prosecdef from pg_proc where proname='wf_operations_search') definer",
  );
  expect(internal.rows[0]).toEqual({ allowed: false, definer: false });
});
