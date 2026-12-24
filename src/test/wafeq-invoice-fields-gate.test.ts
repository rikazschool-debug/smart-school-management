// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
const db = new PGlite();
const id = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e",
  connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
  owner = "00000000-0000-4000-8000-000000000001",
  org = "00000000-0000-4000-8000-000000000002";
const request = {
  external_id: "rikaz:one",
  status: "DRAFT",
  contact: "student",
  branch: "girls",
  custom_fields: {
    "اسم ولي الأمر": "Test",
    "رقم هوية ولي الأمر": "1999999990",
  },
};
const document = {
  id: "inv_YCQjau2YC8SJG9u8bz7Fs3",
  organization_id: "org_demo",
  external_id: "rikaz:one",
  status: "DRAFT",
  contact: "student",
  branch: "girls",
  amount: 250,
  tax_amount: 32.61,
  balance: 250,
  journal: null,
  custom_fields: { cf_name: "Test", cf_id: "1999999990" },
};
const fields = { "اسم ولي الأمر": "cf_name", "رقم هوية ولي الأمر": "cf_id" };
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TABLE wf_connections(id uuid,revision integer,wafeq_organization_id text,financial_posting_enabled boolean);
 CREATE TABLE wf_operations(id uuid,connection_id uuid,operation text,wafeq_id text,state text,request_payload jsonb,fence bigint,lease_owner text,lease_until timestamptz,updated_at timestamptz,last_error text,attempts integer);
 CREATE TABLE wf_findings(connection_id uuid,source_id text,wafeq_id text,kind text,status text,resolved_by uuid,resolved_at timestamptz,resolution text,difference jsonb);
 CREATE FUNCTION _wf_test_operation_allowed(uuid,uuid,uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${owner}'::uuid AND $2='${org}'::uuid AND $3='${connection}'::uuid AND $4='${id}'::uuid$$;
 CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN END$$;
 INSERT INTO wf_connections VALUES('${connection}',1,'org_demo',false);`);
  for (const file of [
    "20261215100438_5127f78c-72c5-44fb-84a6-b84e997dd686.sql",
    "20261215100711_4a4925bc-5313-4001-89d7-b042f18a86b4.sql",
    "20261215100812_92616fc5-6a99-47ff-878a-d72563af44ab.sql",
    "20261215100901_030de327-a4b1-43d4-8163-2516f9185dc3.sql",
  ])
    await db.exec(
      readFileSync(new URL(`../../supabase/migrations/${file}`, import.meta.url), "utf8"),
    );
}, 30000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("TRUNCATE wf_operations,wf_findings");
  await db.query(
    `INSERT INTO wf_operations VALUES($1,$2,'invoice.create','inv_YCQjau2YC8SJG9u8bz7Fs3','needs_review',$3,0,null,null,now(),'provider_custom_fields_not_persisted',2)`,
    [id, connection, request],
  );
  await db.query(
    `INSERT INTO wf_operations VALUES('d286920e-72be-4245-b6cb-578a10c6b7a1',$1,'payment.create',null,'blocked','{}',0,null,null,now(),null,0)`,
    [connection],
  );
});
async function claim(actor: string | null = owner, operation = id) {
  return (
    await db.query<{ claim: { fence: number } }>(
      "SELECT _wf_invoice_fields_claim($1,$2,$3,$4) claim",
      [actor, org, connection, operation],
    )
  ).rows[0]?.claim;
}
async function finish(doc: Record<string, unknown> = document, fence = 1) {
  return db.query("SELECT _wf_invoice_fields_finish($1,$2,$3,$4,$5,1,$6,$7)", [
    owner,
    org,
    connection,
    id,
    fence,
    doc,
    fields,
  ]);
}
it("requires the authorized owner and the approved invoice only", async () => {
  await expect(claim("00000000-0000-4000-8000-000000000003")).rejects.toThrow(
    "approved_invoice_scope_required",
  );
  await expect(claim(null)).rejects.toThrow();
  await expect(claim(owner, "d286920e-72be-4245-b6cb-578a10c6b7a1")).rejects.toThrow(
    "approved_invoice_scope_required",
  );
});
it("claims once and blocks concurrent correction", async () => {
  expect((await claim())?.fence).toBe(1);
  await expect(claim()).rejects.toThrow("correction_already_running");
});
it("rejects an incomplete provider response and keeps review", async () => {
  await claim();
  const { amount: _, ...missing } = document;
  await expect(finish(missing)).rejects.toThrow("corrected_draft_mismatch");
  expect(
    (await db.query<{ state: string }>("SELECT state FROM wf_operations WHERE id=$1", [id])).rows[0]
      ?.state,
  ).toBe("needs_review");
});
it("rejects a changed state, tax or stale fence", async () => {
  await claim();
  await expect(finish({ ...document, status: "POSTED" })).rejects.toThrow(
    "corrected_draft_mismatch",
  );
  await expect(finish({ ...document, tax_amount: 0 })).rejects.toThrow("corrected_draft_mismatch");
  await expect(finish(document, 0)).rejects.toThrow("correction_fence_changed");
});
it("saves verified fields but never modifies payment or general posting", async () => {
  await claim();
  await finish();
  expect(
    (await db.query<{ state: string }>("SELECT state FROM wf_operations WHERE id=$1", [id])).rows[0]
      ?.state,
  ).toBe("succeeded");
  expect(
    (
      await db.query<{ state: string; attempts: number }>(
        "SELECT state,attempts FROM wf_operations WHERE operation='payment.create'",
      )
    ).rows[0],
  ).toEqual({ state: "blocked", attempts: 0 });
  expect(
    (
      await db.query<{ financial_posting_enabled: boolean }>(
        "SELECT financial_posting_enabled FROM wf_connections",
      )
    ).rows[0]?.financial_posting_enabled,
  ).toBe(false);
});
it("does not expose correction helpers to anonymous or authenticated callers", async () => {
  const result = await db.query<{ allowed: boolean }>(
    "SELECT has_function_privilege('authenticated','_wf_invoice_fields_claim(uuid,uuid,uuid,uuid)','execute') OR has_function_privilege('anon','_wf_invoice_fields_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb,jsonb)','execute') allowed",
  );
  expect(result.rows[0]?.allowed).toBe(false);
});

it("rechecks the active claim fence before every provider request", async () => {
  await claim();
  const args = [owner, org, connection, id, 1, 1];
  expect(
    (
      await db.query<{ ok: boolean }>(
        "SELECT _wf_invoice_fields_authorize($1,$2,$3,$4,$5,$6) ok",
        args,
      )
    ).rows[0]?.ok,
  ).toBe(true);
  await db.exec("UPDATE wf_operations SET lease_until=now()-interval '1 second'");
  expect(
    (
      await db.query<{ ok: boolean }>(
        "SELECT _wf_invoice_fields_authorize($1,$2,$3,$4,$5,$6) ok",
        args,
      )
    ).rows[0]?.ok,
  ).toBe(false);
});
