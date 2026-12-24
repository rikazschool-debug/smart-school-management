// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
const db = new PGlite();
const owner = "00000000-0000-4000-8000-000000000001",
  org = "00000000-0000-4000-8000-000000000002";
const id = "8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e",
  connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const request = {
  external_id: "rikaz:one",
  contact: "student",
  branch: "girls",
};
const document = {
  id: "inv_YCQjau2YC8SJG9u8bz7Fs3",
  organization_id: "org_jCBmR86vFM3esU",
  external_id: "rikaz:one",
  currency: "SAR",
  contact: "student",
  branch: "girls",
  status: "FINALIZED",
  amount: 250,
  tax_amount: 32.61,
  balance: 250,
  journal: "jr_test",
};
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TABLE wf_connections(id uuid,revision integer,wafeq_organization_id text,financial_posting_enabled boolean);
 CREATE TABLE wf_operations(id uuid,connection_id uuid,operation text,wafeq_id text,state text,request_payload jsonb,fence bigint,lease_owner text,lease_until timestamptz,updated_at timestamptz,last_error text,attempts integer);
 CREATE TABLE wf_findings(connection_id uuid,source_id text,wafeq_id text,kind text,difference jsonb);
 CREATE FUNCTION _wf_test_operation_allowed(uuid,uuid,uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${owner}'::uuid AND $2='${org}'::uuid AND $3='${connection}'::uuid AND $4='${id}'::uuid$$;
 CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN END$$;
 INSERT INTO wf_connections VALUES('${connection}',1,'org_jCBmR86vFM3esU',false);`);
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261215102827_fe3723c3-fcdf-4e19-b5ec-2e02fb8c4958.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261215104149_008b68b1-8dc5-449d-aad7-97eac4b97437.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("TRUNCATE wf_operations,wf_findings");
  await db.query(
    `INSERT INTO wf_operations VALUES($1,$2,'invoice.create','inv_YCQjau2YC8SJG9u8bz7Fs3','succeeded',$3,0,null,null,now(),null,2)`,
    [id, connection, request],
  );
  await db.query(
    `INSERT INTO wf_operations VALUES('d286920e-72be-4245-b6cb-578a10c6b7a1',$1,'payment.create',null,'blocked','{}',0,null,null,now(),null,0)`,
    [connection],
  );
});
async function claim(actor: string | null = owner, operation = id) {
  return db.query("SELECT _wf_invoice_finalize_claim($1,$2,$3,$4)", [
    actor,
    org,
    connection,
    operation,
  ]);
}
async function finish(doc: Record<string, unknown> = document, fence = 1) {
  return db.query("SELECT _wf_invoice_finalize_finish($1,$2,$3,$4,$5,1,$6)", [
    owner,
    org,
    connection,
    id,
    fence,
    doc,
  ]);
}
it("requires the authorized owner and refuses anonymous identities or another operation", async () => {
  await expect(claim(null)).rejects.toThrow("approved_invoice_scope_required");
  await expect(claim("00000000-0000-4000-8000-000000000003")).rejects.toThrow(
    "approved_invoice_scope_required",
  );
  await expect(claim(owner, "d286920e-72be-4245-b6cb-578a10c6b7a1")).rejects.toThrow(
    "approved_invoice_scope_required",
  );
});
it("blocks concurrent claims", async () => {
  await claim();
  await expect(claim()).rejects.toThrow("invoice_action_running");
});
it("blocks finalization while its existing payment is processing", async () => {
  await db.exec("UPDATE wf_operations SET state='processing' WHERE operation='payment.create'");
  await expect(claim()).rejects.toThrow("payment_action_running");
});
it("refuses unchanged drafts, missing amounts, changed tax and missing journal", async () => {
  await claim();
  for (const changed of [
    { status: "DRAFT" },
    { amount: null },
    { tax_amount: 0 },
    { journal: null },
  ])
    await expect(finish({ ...document, ...changed })).rejects.toThrow("finalized_invoice_mismatch");
});
it("refuses stale fences and expired authorization", async () => {
  await claim();
  await expect(finish(document, 0)).rejects.toThrow("finalize_authority_changed");
  await db.exec(
    "UPDATE wf_operations SET lease_until=now()-interval '1 second' WHERE operation='invoice.create'",
  );
  await expect(finish()).rejects.toThrow("finalize_authority_changed");
});
it("saves verification without changing the saved payment, general posting or source payload", async () => {
  await claim();
  await finish();
  expect(
    (
      await db.query<{ state: string; attempts: number }>(
        "SELECT state,attempts FROM wf_operations WHERE operation='payment.create'",
      )
    ).rows[0],
  ).toEqual({ state: "blocked", attempts: 0 });
  expect(
    (
      await db.query<{ request_payload: unknown }>(
        "SELECT request_payload FROM wf_operations WHERE operation='invoice.create'",
      )
    ).rows[0]?.request_payload,
  ).toEqual(request);
  expect(
    (
      await db.query<{ financial_posting_enabled: boolean }>(
        "SELECT financial_posting_enabled FROM wf_connections",
      )
    ).rows[0]?.financial_posting_enabled,
  ).toBe(false);
});
it("keeps all finalization helpers service-only", async () => {
  expect(
    (
      await db.query<{ allowed: boolean }>(
        "SELECT has_function_privilege('authenticated','_wf_invoice_finalize_claim(uuid,uuid,uuid,uuid)','execute') OR has_function_privilege('anon','_wf_invoice_finalize_finish(uuid,uuid,uuid,uuid,bigint,integer,jsonb)','execute') allowed",
      )
    ).rows[0]?.allowed,
  ).toBe(false);
});
it("records actual SENT status with a journal, but refuses SENT without one", async () => {
  await claim();
  await expect(finish({ ...document, status: "SENT", journal: null })).rejects.toThrow(
    "finalized_invoice_mismatch",
  );
  await finish({ ...document, status: "SENT" });
  expect(
    (
      await db.query<{ lease_owner: string | null }>(
        "SELECT lease_owner FROM wf_operations WHERE operation='invoice.create'",
      )
    ).rows[0]?.lease_owner,
  ).toBe(null);
});
