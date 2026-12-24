// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, it, expect } from "vitest";
import {
  accountingBranch,
  documentAmounts,
  reverseReconcile,
  documentOrigin,
} from "../lib/wafeq-documents";
const db = new PGlite(),
  org = "00000000-0000-4000-8000-000000000001",
  connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
  school = "00000000-0000-4000-8000-000000000002";
const actors = {
  owner: "00000000-0000-4000-8000-000000000010",
  approver: "00000000-0000-4000-8000-000000000011",
  accountant: "00000000-0000-4000-8000-000000000012",
  principal: "00000000-0000-4000-8000-000000000013",
  guardian: "00000000-0000-4000-8000-000000000014",
  otherSchool: "00000000-0000-4000-8000-000000000015",
  stranger: "00000000-0000-4000-8000-000000000016",
};
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.actor',true),'')::uuid$$;
 CREATE TABLE organizations(id uuid PRIMARY KEY,is_active boolean DEFAULT true);CREATE TABLE schools(id uuid PRIMARY KEY,org_id uuid,is_active boolean);CREATE TABLE wf_connections(id uuid PRIMARY KEY,org_id uuid,revision integer,wafeq_organization_id text,environment text,status text,financial_posting_enabled boolean);CREATE TABLE wf_reference(id uuid PRIMARY KEY,connection_id uuid,resource text,external_id text,payload jsonb,removed_at timestamptz);CREATE TABLE wf_school_links(id uuid PRIMARY KEY,connection_id uuid,school_id uuid,branch_id text,approved boolean);CREATE TABLE students(id uuid PRIMARY KEY,school_id uuid);CREATE TABLE wf_customer_links(connection_id uuid,org_id uuid,party_kind text,party_id uuid,ended_at timestamptz,verified_at timestamptz,wafeq_organization_id text,wafeq_contact_id text);CREATE TABLE audit(action text,actor uuid,after_data jsonb);
 CREATE FUNCTION _wf_owner(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $2='${actors.owner}'::uuid$$;CREATE FUNCTION section_enabled(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
 CREATE FUNCTION _perm_allows_user(uuid,uuid,text,text) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${school}'::uuid AND $2='${actors.accountant}'::uuid AND (($3='wafeq' AND $4='branch_propose') OR ($3='student_finance' AND $4='view'))$$;
 CREATE FUNCTION perm_scope(uuid,uuid,text,text) RETURNS text LANGUAGE sql AS $$SELECT CASE WHEN $2='${actors.approver}'::uuid AND $3='wafeq' AND $4='branch_approve' THEN 'org' END$$;
 CREATE FUNCTION _wf_connection_authorize(uuid,uuid,uuid,text) RETURNS void LANGUAGE sql AS $$SELECT$$;
 CREATE FUNCTION _wf_p2_authorize(uuid,uuid,uuid,uuid,text) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
 CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) RETURNS void LANGUAGE sql AS $$INSERT INTO audit VALUES($4,$3,$6)$$;
 CREATE FUNCTION perm_catalog() RETURNS jsonb LANGUAGE sql AS $$SELECT '{"sections":[{"key":"wafeq","actions":["view"]}]}'::jsonb$$;
 INSERT INTO organizations(id) VALUES('${org}');INSERT INTO schools VALUES('${school}','${org}',true);INSERT INTO wf_connections VALUES('${connection}','${org}',1,'org_jCBmR86vFM3esU','demo','connected',false);INSERT INTO students VALUES('${school}','${school}');INSERT INTO wf_school_links VALUES('${school}','${connection}','${school}','br-proven',true);INSERT INTO wf_reference VALUES('${school}','${connection}','invoices','inv-existing','{"id":"inv-existing","contact":"co-existing","branch":null,"amount":115,"balance":65}',null);INSERT INTO wf_customer_links VALUES('${connection}','${org}','student','${school}',null,now(),'org_jCBmR86vFM3esU','co-existing');`);
  await db.exec(
    readFileSync(new URL("../../db/wafeq-document-review.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261219090446_3e8b1a6f-0472-4e98-a451-216eb4107446.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
async function actor(id: string) {
  await db.query("SELECT set_config('test.actor',$1,false)", [id]);
}
const propose = () =>
  db.query("SELECT wf_document_scope_propose($1,$2,$3,$4,$5,$6)", [
    org,
    connection,
    "invoices",
    "inv-existing",
    school,
    "verified manual review",
  ]);
const decide = (approve = true) =>
  db.query("SELECT wf_document_scope_decide($1,$2,$3,$4,$5,$6)", [
    org,
    connection,
    "invoices",
    "inv-existing",
    approve,
    "independent display approval",
  ]);
it("accountant proposes without approving; independent delegate approves; audits both and preserves provider payload", async () => {
  await actor(actors.accountant);
  await propose();
  expect(
    (await db.query<{ state: string }>("SELECT state FROM wf_document_scopes")).rows[0]?.state,
  ).toBe("proposed");
  await expect(decide()).rejects.toThrow("document_approval_denied");
  await actor(actors.approver);
  await decide();
  expect(
    (await db.query<{ state: string }>("SELECT state FROM wf_document_scopes")).rows[0]?.state,
  ).toBe("approved");
  expect(
    (await db.query<{ action: string }>("SELECT action FROM audit ORDER BY action")).rows.map(
      (r) => r.action,
    ),
  ).toEqual(["document.scope.approved", "document.scope.proposed"]);
  expect(
    (await db.query<{ payload: { branch: null } }>("SELECT payload FROM wf_reference")).rows[0]
      ?.payload.branch,
  ).toBeNull();
});
it.each(["principal", "guardian", "otherSchool", "stranger"] as const)(
  "%s cannot propose or approve",
  async (role) => {
    await actor(actors[role]);
    await expect(propose()).rejects.toThrow("document_proposal_denied");
    await expect(decide()).rejects.toThrow("document_approval_denied");
  },
);
it("approved scope cannot be silently reproposed; changed connection revision invalidates reads", async () => {
  await actor(actors.owner);
  await expect(propose()).rejects.toThrow("document_scope_already_approved");
  await db.exec("UPDATE wf_connections SET revision=2");
  const r = await db.query<{ scope: unknown[] }>(
    "SELECT _wf_document_scopes($1,$2,$3,null) scope",
    [actors.owner, org, connection],
  );
  expect(r.rows[0]?.scope).toEqual([]);
});
it("independent branch actions are present in the permission catalog", async () => {
  const r = await db.query<{ catalog: { sections: { actions: string[] }[] } }>(
    "SELECT perm_catalog() catalog",
  );
  expect(r.rows[0]?.catalog.sections[0]?.actions).toContain("branch_approve");
});
const invoice = {
  id: "inv-existing",
  contact: "co-existing",
  journal: "jou-existing",
  branch: null,
  currency: "SAR",
  status: "PARTIALLY_PAID",
  amount: 115,
  tax_amount: 15,
  balance: 65,
  line_items: [{ line_amount: 115, tax_amount: 15, unit_amount: 100 }],
};
const payment = {
  id: "pay-existing",
  contact: "co-existing",
  currency: "SAR",
  amount: 50,
  invoice_payments: [{ invoice: "inv-existing", amount: 50 }],
};
it("115/15/50/65 derives paid/net and reconciles a reverse document without a local operation", () => {
  expect(documentAmounts(invoice)).toMatchObject({
    net: "100.00",
    tax: "15.00",
    total: "115.00",
    paid: "50.00",
    balance: "65.00",
    issues: [],
  });
  expect(reverseReconcile(invoice, [payment])).toMatchObject({
    state: "matched",
    allocated: "50.00",
    localPostingRequired: false,
  });
});
it("does not infer accounting branch from student school or partial journal evidence", () => {
  expect(accountingBranch({ ...invoice, school_id: "school" }).branchId).toBeNull();
  expect(
    accountingBranch(invoice, [{ journal: "jou-existing", branch: "br-A" }], false).branchId,
  ).toBeNull();
});
it("complete single-branch journal evidence resolves and conflicting branches remain review-only", () => {
  expect(
    accountingBranch(invoice, [{ journal: "jou-existing", branch: "br-A" }], true),
  ).toMatchObject({ branchId: "br-A", source: "journal" });
  expect(
    accountingBranch(
      invoice,
      [
        { journal: "jou-existing", branch: "br-A" },
        { journal: "jou-existing", branch: "br-B" },
      ],
      true,
    ).source,
  ).toBe("conflict");
});
it("reference prefixes and sync records never prove direct Wafeq origin", () => {
  expect(documentOrigin("inv-existing", [])).toBe("غير محدد");
});
it("wrong-customer allocation and conflicting paid fields fail visibly", () => {
  expect(reverseReconcile(invoice, [{ ...payment, contact: "wrong" }]).state).toBe("needs_review");
  expect(documentAmounts({ ...invoice, paid_amount: 40 }).issues).toContain(
    "المسدد المباشر يختلف عن الإجمالي ناقص المتبقي",
  );
});
it("direct authenticated RPC cannot impersonate an approver or create a display scope", async () => {
  await db.exec("SET ROLE authenticated");
  try {
    await expect(
      db.query("SELECT wf_document_scope_decide($1,$2,$3,$4,$5,$6,$7)", [
        actors.owner,
        org,
        connection,
        "invoices",
        "inv-existing",
        true,
        "forged actor",
      ]),
    ).rejects.toThrow("permission denied");
  } finally {
    await db.exec("RESET ROLE");
  }
});
it("scope read never follows a changed customer identity", async () => {
  await db.exec("UPDATE wf_connections SET revision=1");
  await db.exec(`UPDATE wf_reference SET payload=payload||'{"contact":"other-contact"}'::jsonb`);
  const r = await db.query<{ scope: unknown[] }>(
    "SELECT _wf_document_scopes($1,$2,$3,null) scope",
    [actors.owner, org, connection],
  );
  expect(r.rows[0]?.scope).toEqual([]);
});
it("paid status cannot silently contradict the remaining balance", () => {
  expect(documentAmounts({ ...invoice, status: "PAID" }).issues).toContain(
    "حالة السداد لا تطابق إجمالي المستند والمتبقي",
  );
});
it("opening financial sending preserves approved document reads without permitting review writes", async () => {
  await db.exec(
    `UPDATE wf_connections SET revision=1,financial_posting_enabled=true; UPDATE wf_reference SET payload=payload||'{"contact":"co-existing"}'::jsonb`,
  );
  try {
    const r = await db.query<{ scope: unknown[] }>(
      "SELECT _wf_document_scopes($1,$2,$3,null) scope",
      [actors.owner, org, connection],
    );
    expect(r.rows[0]?.scope).toHaveLength(1);
    await actor(actors.owner);
    await expect(propose()).rejects.toThrow("document_test_scope_required");
    await expect(decide()).rejects.toThrow("document_test_scope_required");
  } finally {
    await db.exec("UPDATE wf_connections SET financial_posting_enabled=false");
  }
});
it("the read-only scope still refuses inactive organizations and archived connections", async () => {
  await db.exec("UPDATE organizations SET is_active=false");
  try {
    await expect(
      db.query("SELECT _wf_document_scopes($1,$2,$3,null)", [actors.owner, org, connection]),
    ).rejects.toThrow("document_test_scope_required");
  } finally {
    await db.exec("UPDATE organizations SET is_active=true");
  }
  await db.exec("UPDATE wf_connections SET status='archived'");
  try {
    await expect(
      db.query("SELECT _wf_document_scopes($1,$2,$3,null)", [actors.owner, org, connection]),
    ).rejects.toThrow("document_test_scope_required");
  } finally {
    await db.exec("UPDATE wf_connections SET status='connected'");
  }
});
