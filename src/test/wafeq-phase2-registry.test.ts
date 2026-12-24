// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, afterAll, expect, it } from "vitest";
const db = new PGlite();
const owner = "00000000-0000-4000-8000-000000000001",
  org = "00000000-0000-4000-8000-000000000002",
  conn = "00000000-0000-4000-8000-000000000003",
  school = "00000000-0000-4000-8000-000000000004",
  student = "00000000-0000-4000-8000-000000000005",
  sibling = "00000000-0000-4000-8000-000000000006";
beforeAll(async () => {
  await db.exec(
    `CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE TABLE organizations(id uuid PRIMARY KEY);CREATE TABLE schools(id uuid PRIMARY KEY,org_id uuid);CREATE TABLE students(id uuid PRIMARY KEY,school_id uuid,national_id text);CREATE TABLE wf_connections(id uuid PRIMARY KEY,org_id uuid,environment text,status text,wafeq_organization_id text);CREATE TABLE wf_customer_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid,connection_id uuid,party_kind text,party_id uuid,wafeq_contact_id text,status text,basis text,created_by uuid,ended_at timestamptz);CREATE TABLE audit(action text,actor uuid);CREATE FUNCTION is_org_owner(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;CREATE FUNCTION _wf_owner(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${org}'::uuid AND $2='${owner}'::uuid$$;CREATE FUNCTION _wf_connection_authorize(uuid,uuid,uuid,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF NOT _wf_owner($2,$1) OR $3<>'${conn}'::uuid THEN RAISE EXCEPTION 'owner_required';END IF;END$$;CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) RETURNS void LANGUAGE sql AS $$INSERT INTO audit VALUES($4,$3)$$;INSERT INTO organizations VALUES('${org}');INSERT INTO schools VALUES('${school}','${org}');INSERT INTO students VALUES('${student}','${school}','1000000001'),('${sibling}','${school}','1000000003');INSERT INTO wf_connections VALUES('${conn}','${org}','demo','connected','al-raa');`,
  );
  for (const path of [
    "20261215115008_224f7616-8f6a-4d87-afa4-2a9f3d168d9a.sql",
    "20261215115100_093a3725-0218-4e35-bb6d-e18ffd7fd493.sql",
  ])
    await db.exec(
      readFileSync(new URL(`../../supabase/migrations/${path}`, import.meta.url), "utf8"),
    );
}, 30000);
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec(
    `TRUNCATE wf_student_refs,wf_customer_links,audit;UPDATE wf_connections SET status='connected',wafeq_organization_id='al-raa';`,
  );
});
const save = (who = owner, id = student, number = "000158") =>
  db.query("SELECT _wf_phase2_ref_save($1,$2,$3,$4,$5,$6)", [
    who,
    org,
    conn,
    id,
    number,
    "عنوان اختبار",
  ]);
const link = (
  id = student,
  number = "000158",
  contact = "co_student",
  organization = "al-raa",
  custom = number,
) =>
  db.query("SELECT _wf_phase2_link_verified($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
    owner,
    org,
    conn,
    id,
    number,
    organization,
    contact,
    "cf_student",
    {
      id: contact,
      external_id: number,
      is_customer: true,
      company_identification: [
        { type: "NAT", value: id === student ? "1000000001" : "1000000003" },
      ],
      custom_fields: { cf_student: custom },
    },
  ]);
it("retains 000158 as text and allows address correction, never renumbering or reuse", async () => {
  await save();
  await save();
  expect((await db.query("SELECT student_number FROM wf_student_refs")).rows[0]).toEqual({
    student_number: "000158",
  });
  await expect(save(owner, student, "158")).rejects.toThrow("student_number_immutable");
  await expect(save(owner, sibling, "000158")).rejects.toThrow("unique");
  await expect(db.exec("DELETE FROM wf_student_refs")).rejects.toThrow("student_number_reserved");
});
it("requires explicit owner and student/connection organization scope before saving", async () => {
  await expect(save(sibling)).rejects.toThrow("owner_required");
  await expect(save(owner, "00000000-0000-4000-8000-000000000009")).rejects.toThrow(
    "student_scope",
  );
  await db.exec(`UPDATE wf_connections SET status='disabled'`);
  await expect(save()).rejects.toThrow("test_connection_required");
});
it("persists trusted dual-reference link once and preserves it through address/branch metadata edits", async () => {
  await save();
  await link();
  await link();
  expect((await db.query("SELECT count(*)::int n FROM wf_customer_links")).rows[0]).toEqual({
    n: 1,
  });
  expect(
    (await db.query("SELECT student_number,wafeq_organization_id,status FROM wf_customer_links"))
      .rows[0],
  ).toEqual({
    student_number: "000158",
    wafeq_organization_id: "al-raa",
    status: "linked",
  });
  await save();
  expect((await db.query("SELECT wafeq_contact_id FROM wf_customer_links")).rows[0]).toEqual({
    wafeq_contact_id: "co_student",
  });
});
it("blocks false custom-field readback, changed organization and another student on the same contact", async () => {
  await save();
  await expect(link(student, "000158", "co_student", "al-raa", "158")).rejects.toThrow(
    "dual_reference_required",
  );
  await expect(link(student, "000158", "co_student", "other-org")).rejects.toThrow(
    "connection_organization_changed",
  );
  await link();
  await save(owner, sibling, "000159");
  await expect(link(sibling, "000159", "co_student")).rejects.toThrow("unique");
});
it("never replaces an existing contact identity or grants public write access", async () => {
  await save();
  await link();
  await expect(link(student, "000158", "co_other")).rejects.toThrow("existing_link_conflict");
  const r = await db.query(
    `SELECT bool_or(has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')) allowed FROM pg_proc WHERE proname IN('_wf_phase2_link_verified','_wf_phase2_ref_save')`,
  );
  expect(r.rows[0]).toEqual({ allowed: false });
  const grants = await db.query(
    `SELECT has_table_privilege('authenticated','wf_student_refs','INSERT') can_write`,
  );
  expect(grants.rows[0]).toEqual({ can_write: false });
});
