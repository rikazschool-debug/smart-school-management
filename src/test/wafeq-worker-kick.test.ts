// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const connection = id(1),
  year = id(2),
  otherYear = id(3),
  obligation = id(4),
  collection = id(5),
  operation = id(6);

async function calls() {
  const result = await db.query<{ count: number }>("SELECT count(*)::integer count FROM net_calls");
  return result.rows[0]?.count ?? -1;
}
async function kick() {
  await db.query("SELECT public._au_worker_kick()");
  return calls();
}
async function stage(sourceType = "sf_obligations", sourceId = obligation) {
  await db.query(
    `INSERT INTO wf_operations(id,connection_id,source_type,source_id,state,attempts,request_payload)
    VALUES($1,$2,$3,$4,'blocked',0,'{"_simulation_blockers":[]}'::jsonb)`,
    [operation, connection, sourceType, sourceId],
  );
}

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA vault; CREATE SCHEMA net;
    CREATE TABLE net_calls(url text);
    CREATE TABLE vault.decrypted_secrets(name text,decrypted_secret text);
    INSERT INTO vault.decrypted_secrets VALUES('rikaz_au_worker_url','https://preview.test/api/internal/automation/worker'),('rikaz_au_worker_secret','synthetic-secret-with-at-least-32-characters');
    CREATE FUNCTION net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) RETURNS void LANGUAGE sql AS $$INSERT INTO net_calls(url) VALUES($1)$$;
    CREATE FUNCTION public._wf_sync_schedule() RETURNS void LANGUAGE plpgsql AS $$BEGIN RETURN; END$$;
    CREATE TABLE au_files(status text,claimed_at timestamptz);
    CREATE TABLE wf_sync_queue(next_attempt_at timestamptz,attempts integer,lease_until timestamptz);
    CREATE TABLE wf_phase2_contact_outbox(state text,lease_until timestamptz,connection_id uuid);
    CREATE TABLE wf_connections(id uuid PRIMARY KEY,financial_posting_enabled boolean,status text,environment text,posting_year_ids uuid[]);
    CREATE TABLE wf_operations(id uuid PRIMARY KEY,connection_id uuid,source_type text,source_id text,state text,attempts integer,last_error text,next_retry_at timestamptz,request_payload jsonb);
    CREATE TABLE sf_obligations(id uuid PRIMARY KEY,year_id uuid);
    CREATE TABLE sf_allocations(collection_id uuid,obligation_id uuid);`);
  for (const file of [
    "20261219082900_0f2b9079-b5b7-4b24-bae3-d8084ae2114d.sql",
    "20261219083144_06b8095f-9433-45b7-be33-1c3a4934b89c.sql",
  ]) {
    await db.exec(
      readFileSync(new URL(`../../supabase/migrations/${file}`, import.meta.url), "utf8"),
    );
  }
}, 30_000);

beforeEach(async () => {
  await db.exec(`TRUNCATE net_calls,au_files,wf_sync_queue,wf_phase2_contact_outbox,wf_operations,sf_allocations,sf_obligations,wf_connections;
    INSERT INTO wf_connections VALUES('${connection}',true,'connected','demo',ARRAY['${year}']::uuid[]);
    INSERT INTO sf_obligations VALUES('${obligation}','${year}'),('${collection}','${otherYear}');`);
});
afterAll(() => db.close());

it("wakes for eligible staged financial work even when every other queue is empty", async () => {
  expect(await kick()).toBe(0);
  await stage();
  expect(await kick()).toBe(1);
});

it("does not wake for a different academic year or a closed connection", async () => {
  await stage();
  await db.query("UPDATE sf_obligations SET year_id=$1 WHERE id=$2", [otherYear, obligation]);
  expect(await kick()).toBe(0);
  await db.query("UPDATE sf_obligations SET year_id=$1 WHERE id=$2", [year, obligation]);
  await db.query("UPDATE wf_connections SET posting_year_ids=NULL");
  expect(await kick()).toBe(0);
  await db.query("UPDATE wf_connections SET posting_year_ids='{}'::uuid[]");
  expect(await kick()).toBe(0);
  await db.query("UPDATE wf_connections SET posting_year_ids=ARRAY[$1]::uuid[]", [year]);
  await db.query("UPDATE wf_connections SET status='disabled'");
  expect(await kick()).toBe(0);
  await db.query("UPDATE wf_connections SET status='connected',environment='live'");
  expect(await kick()).toBe(0);
  await db.query("UPDATE wf_connections SET environment='demo',financial_posting_enabled=false");
  expect(await kick()).toBe(0);
});

it("does not wake for blockers, terminal attempts or a future retry", async () => {
  await stage();
  await db.query(
    'UPDATE wf_operations SET request_payload=\'{"_simulation_blockers":["policy_or_dependency_missing"]}\'::jsonb',
  );
  expect(await kick()).toBe(0);
  await db.query(
    "UPDATE wf_operations SET request_payload='{\"_simulation_blockers\":[]}'::jsonb,next_retry_at=now()+interval '1 hour'",
  );
  expect(await kick()).toBe(0);
  await db.query("UPDATE wf_operations SET next_retry_at=NULL,last_error='dead_letter'");
  expect(await kick()).toBe(0);
  await db.query("UPDATE wf_operations SET last_error=NULL,attempts=5");
  expect(await kick()).toBe(0);
  await db.query("UPDATE wf_operations SET attempts=1,state='succeeded'");
  expect(await kick()).toBe(0);
});

it("requires every allocated collection year to be approved", async () => {
  await stage("sf_collections", collection);
  expect(await kick()).toBe(0);
  await db.query("INSERT INTO sf_allocations VALUES($1,$1)", [collection]);
  expect(await kick()).toBe(0);
  await db.query("INSERT INTO sf_allocations VALUES($1,$2)", [collection, obligation]);
  expect(await kick()).toBe(0);
  await db.query("UPDATE sf_obligations SET year_id=$1 WHERE id=$2", [year, collection]);
  expect(await kick()).toBe(1);
});

it("retains the existing synchronization and contact wake paths", async () => {
  await db.query("INSERT INTO wf_sync_queue VALUES(now(),0,NULL)");
  expect(await kick()).toBe(1);
  await db.exec(
    "TRUNCATE net_calls,wf_sync_queue; INSERT INTO wf_phase2_contact_outbox VALUES('pending',NULL,'" +
      connection +
      "')",
  );
  expect(await kick()).toBe(1);
});

it("keeps the scheduler internal and unavailable to browser roles", async () => {
  const result = await db.query<{ allowed: boolean }>(
    "SELECT has_function_privilege('authenticated','public._au_worker_kick()','EXECUTE') OR has_function_privilege('anon','public._au_worker_kick()','EXECUTE') allowed",
  );
  expect(result.rows[0]?.allowed).toBe(false);
});
