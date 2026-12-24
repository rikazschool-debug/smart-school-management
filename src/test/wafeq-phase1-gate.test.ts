// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
const db = new PGlite();
const owner = "00000000-0000-4000-8000-000000000001",
  org = "00000000-0000-4000-8000-000000000002";
const connection = "00000000-0000-4000-8000-000000000003",
  school = "00000000-0000-4000-8000-000000000004";
const id = "00000000-0000-4000-8000-000000000005";
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT null::uuid$$;
  CREATE TABLE wf_connections(id uuid,org_id uuid,status text,last_test_ok boolean,wafeq_organization_id text);
  CREATE TABLE schools(id uuid,org_id uuid,name text,is_active boolean);
  CREATE TABLE wf_reference(connection_id uuid,resource text,external_id text,payload jsonb,removed_at timestamptz,synced_at timestamptz);
  CREATE TABLE wf_school_links(id uuid DEFAULT gen_random_uuid(),connection_id uuid,school_id uuid,branch_id text,approved boolean,cancelled_at timestamptz,effective_from date DEFAULT current_date,effective_to date,cost_center_id text,created_by uuid,updated_at timestamptz);
  CREATE TABLE wf_mappings(connection_id uuid,school_id uuid,key text,value jsonb,approved boolean,cancelled_at timestamptz,disabled_at timestamptz,effective_from date,effective_to date);
  CREATE TABLE wf_findings(connection_id uuid,status text); CREATE TABLE audit(action text,actor uuid,before_data jsonb);
  CREATE FUNCTION _wf_guard(uuid,uuid,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF $2 IS DISTINCT FROM '${owner}'::uuid OR $1 IS DISTINCT FROM '${org}'::uuid THEN RAISE EXCEPTION 'owner_required'; END IF; END$$;
  CREATE FUNCTION _wf_connection_authorize(uuid,uuid,uuid,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF $3 IS DISTINCT FROM '${connection}'::uuid THEN RAISE EXCEPTION 'connection_scope'; END IF; END$$;
  CREATE FUNCTION _wf_setup_sources(uuid,uuid,uuid,text,uuid,uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('items',jsonb_build_array(jsonb_build_object('key',$4||'.tuition','label','رسوم')))$$;
  CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) RETURNS void LANGUAGE sql AS $$INSERT INTO audit VALUES($4,$3,$5)$$;
  INSERT INTO wf_connections VALUES('${connection}','${org}','connected',true,'org-real');
  INSERT INTO schools VALUES('${school}','${org}','فرع الاختبار',true);`);
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(dir)
    .sort()
    .filter(
      (f) =>
        f.startsWith("20261215") &&
        readFileSync(new URL(f, dir), "utf8").includes("FUNCTION public.") &&
        /FUNCTION public\.(?:_?wf_phase1)/.test(readFileSync(new URL(f, dir), "utf8")),
    )) {
    await db.exec(readFileSync(new URL(file, dir), "utf8"));
  }
}, 30000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec(`TRUNCATE wf_reference,wf_school_links,wf_mappings,audit; UPDATE wf_connections SET status='connected',last_test_ok=true;
  INSERT INTO wf_reference VALUES('${connection}','branches','br-real','{"name":{"ar":"الفرع الحقيقي"},"is_active":true}',null,now());
  INSERT INTO wf_school_links VALUES('${id}','${connection}','${school}','br-old',false,null,'2026-12-01',null,'cost-old','${owner}',now());`);
});
const save = (
  actor: string | null = owner,
  organization = "org-real",
  branch = "br-real",
  record = id,
) =>
  db.query("SELECT _wf_phase1_branch_save($1,$2,$3,$4,$5,$6,true,$7)", [
    actor,
    org,
    connection,
    record,
    school,
    branch,
    organization,
  ]);
it("requires owner identity and refuses an organization mismatch before saving", async () => {
  await expect(save(null)).rejects.toThrow("owner_required");
  await expect(save("00000000-0000-4000-8000-000000000006")).rejects.toThrow("owner_required");
  await expect(save(owner, "another-org")).rejects.toThrow("connection_organization_changed");
});
it("refuses removed, inactive or missing branches without a fallback", async () => {
  await expect(save(owner, "org-real", "missing")).rejects.toThrow("branch_unavailable");
  await db.exec("UPDATE wf_reference SET removed_at=now()");
  await expect(save()).rejects.toThrow("branch_unavailable");
  await db.exec(`UPDATE wf_reference SET removed_at=null,payload='{"is_active":false}'`);
  await expect(save()).rejects.toThrow("branch_unavailable");
});
it("retains original effective dates, cost center and actor audit when updating a valid link", async () => {
  await save();
  expect(
    (
      await db.query(
        "SELECT branch_id,approved,effective_from::text,cost_center_id FROM wf_school_links",
      )
    ).rows[0],
  ).toEqual({
    branch_id: "br-real",
    approved: true,
    effective_from: "2026-12-01",
    cost_center_id: "cost-old",
  });
  expect((await db.query("SELECT actor FROM audit")).rows[0]).toEqual({
    actor: owner,
  });
});
it("refuses editing links belonging to another connection or canceled history", async () => {
  await db.exec(`UPDATE wf_school_links SET connection_id='00000000-0000-4000-8000-000000000009'`);
  await expect(save()).rejects.toThrow("historical_link_mismatch");
  await db.exec(`UPDATE wf_school_links SET connection_id='${connection}',cancelled_at=now()`);
  await expect(save()).rejects.toThrow("historical_link_mismatch");
});
it("paginates reference search without the old 500-row truncation and excludes removed entries", async () => {
  await db.exec(
    `INSERT INTO wf_reference SELECT '${connection}','items','itm-'||lpad(g::text,4,'0'),jsonb_build_object('name',jsonb_build_object('ar','صنف '||g),'sku','TEST-'||g),null,now() FROM generate_series(1,550) g`,
  );
  const q = await db.query<{ page: { items: unknown[]; total: number } }>(
    `SELECT _wf_phase1_reference($1,$2,$3,'items','',500) page`,
    [owner, org, connection],
  );
  expect(q.rows[0]?.page.items).toHaveLength(50);
  expect(q.rows[0]?.page.total).toBe(550);
  const search = await db.query<{ page: { total: number } }>(
    `SELECT _wf_phase1_reference($1,$2,$3,'items','TEST-550',0) page`,
    [owner, org, connection],
  );
  expect(search.rows[0]?.page.total).toBe(1);
});
it("counts existing revenue/service and global payment mappings rather than demanding duplicate setup", async () => {
  await db.exec(`INSERT INTO wf_reference VALUES('${connection}','items','itm','{"is_active":true}',null,now()),('${connection}','payment_accounts','acc','{"is_active":true}',null,now());
  INSERT INTO wf_mappings VALUES('${connection}','${school}','revenue.tuition','{"item_id":"itm"}',true,null,null,current_date,null),('${connection}',null,'payment.tuition','{"account_id":"acc"}',true,null,null,current_date,null)`);
  const q = await db.query<{
    result: {
      counts: { service: { linked: number }; payment: { linked: number } };
    };
  }>("SELECT _wf_phase1_summary($1,$2,$3) result", [owner, org, connection]);
  expect(q.rows[0]?.result.counts.service.linked).toBe(1);
  expect(q.rows[0]?.result.counts.payment.linked).toBe(1);
});
it("keeps all new entry points service-only, including superseded public facades", async () => {
  const q = await db.query<{ allowed: boolean }>(
    `SELECT bool_or(has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')) allowed FROM pg_proc WHERE proname LIKE '%wf_phase1%'`,
  );
  expect(q.rows[0]?.allowed).toBe(false);
});
