// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, expect, it } from "vitest";
import { WAFEQ_PHASE2_ITEMS } from "@/lib/wafeq-phase2-map";
const db = new PGlite();
const owner = "00000000-0000-4000-8000-000000000001",
  org = "00000000-0000-4000-8000-000000000002",
  conn = "00000000-0000-4000-8000-000000000003",
  school = "00000000-0000-4000-8000-000000000004",
  student = "00000000-0000-4000-8000-000000000005",
  registration = "00000000-0000-4000-8000-000000000006",
  collector = "00000000-0000-4000-8000-000000000007",
  guardian = "00000000-0000-4000-8000-000000000008",
  outsider = "00000000-0000-4000-8000-000000000009",
  year = "00000000-0000-4000-8000-000000000010",
  stage = "00000000-0000-4000-8000-000000000011",
  grade = "00000000-0000-4000-8000-000000000012";
beforeAll(async () => {
  await db.exec(
    `CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE TABLE organizations(id uuid PRIMARY KEY,is_active boolean);CREATE TABLE schools(id uuid PRIMARY KEY,org_id uuid,is_active boolean,kind text);CREATE TABLE students(id uuid PRIMARY KEY,school_id uuid,national_id text,user_id uuid);CREATE TABLE guardians(id uuid,user_id uuid);CREATE TABLE student_guardians(student_id uuid,guardian_id uuid,can_follow boolean,verified boolean);CREATE TABLE wf_connections(id uuid PRIMARY KEY,org_id uuid,environment text,status text,wafeq_organization_id text,revision integer,read_approval jsonb);CREATE TABLE wf_customer_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org_id uuid,connection_id uuid,party_kind text,party_id uuid,wafeq_contact_id text,status text,basis text,created_by uuid,ended_at timestamptz);CREATE TABLE academic_years(id uuid PRIMARY KEY,school_id uuid,available boolean);CREATE TABLE stages(id uuid PRIMARY KEY);CREATE TABLE grades(id uuid PRIMARY KEY,stage_id uuid);CREATE TABLE school_year_grades(school_id uuid,year_id uuid,grade_id uuid);CREATE TABLE school_year_stages(school_id uuid,year_id uuid,stage_id uuid);CREATE TABLE wf_school_links(connection_id uuid,school_id uuid,branch_id text,approved boolean);CREATE TABLE audit(action text,actor uuid);CREATE TABLE grants(uid uuid,school_id uuid,section text,action text);CREATE FUNCTION school_org(uuid) RETURNS uuid LANGUAGE sql AS $$SELECT org_id FROM schools WHERE id=$1$$;CREATE FUNCTION is_org_owner(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;CREATE FUNCTION section_enabled(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;CREATE FUNCTION _wf_owner(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${org}'::uuid AND $2='${owner}'::uuid$$;CREATE FUNCTION _perm_allows_user(uuid,uuid,text,text) RETURNS boolean LANGUAGE sql AS $$SELECT EXISTS(SELECT 1 FROM grants WHERE school_id=$1 AND uid=$2 AND section=$3 AND action=$4)$$;CREATE FUNCTION _wf_connection_authorize(uuid,uuid,uuid,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF NOT _wf_owner($2,$1) OR $3<>'${conn}'::uuid THEN RAISE EXCEPTION 'owner_required';END IF;END$$;CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) RETURNS void LANGUAGE sql AS $$INSERT INTO audit VALUES($4,$3)$$;CREATE FUNCTION _wf_source(uuid,text,uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('student_id','${student}','school_id','${school}')$$;CREATE FUNCTION _wf_snapshot(uuid,jsonb) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;INSERT INTO organizations VALUES('${org}',true);INSERT INTO schools VALUES('${school}','${org}',true,'school');INSERT INTO students VALUES('${student}','${school}','1000000001',NULL);INSERT INTO guardians VALUES('${guardian}','${guardian}');INSERT INTO student_guardians VALUES('${student}','${guardian}',true,true);INSERT INTO wf_connections VALUES('${conn}','${org}','demo','connected','org',1,'{"id":"approval","revision":1,"organization":"org","resources":["invoices","creditNotes","items","customers","taxRates"],"duration":"until_revoked","expiresAt":null}');INSERT INTO academic_years VALUES('${year}','${school}',true);INSERT INTO stages VALUES('${stage}');INSERT INTO grades VALUES('${grade}','${stage}');INSERT INTO school_year_grades VALUES('${school}','${year}','${grade}');INSERT INTO school_year_stages VALUES('${school}','${year}','${stage}');INSERT INTO grants VALUES('${registration}','${school}','people_family','edit'),('${registration}','${school}','student_finance','view'),('${collector}','${school}','student_finance','view'),('${collector}','${school}','student_finance','collect');`,
  );
  for (const path of [
    "20261215115008_224f7616-8f6a-4d87-afa4-2a9f3d168d9a.sql",
    "20261215115100_093a3725-0218-4e35-bb6d-e18ffd7fd493.sql",
    "20261215121245_bdf899b9-97b8-4bcf-8139-4a7bbd456332.sql",
    "20261215121334_564a7b6b-fa4c-46bc-bd5a-21c62dd481b8.sql",
    "20261215122005_84d4d184-c57d-4297-9a32-a567d64b4468.sql",
    "20261215122143_356593fb-3d95-407e-a3cb-fcbe087a2733.sql",
    "20261215123747_fd36135a-a73d-4f04-8631-4d784453555e.sql",
  ])
    await db.exec(
      readFileSync(new URL(`../../supabase/migrations/${path}`, import.meta.url), "utf8"),
    );
}, 30000);
afterAll(() => db.close());
const auth = (uid: string, action: string, id: string | null = student) =>
  db.query("SELECT _wf_p2_authorize($1,$2,$3,$4,$5) caps", [uid, org, conn, id, action]);
it("registration and collection work only through explicit branch grants and do not acquire configuration/discount rights", async () => {
  expect((await auth(registration, "preview")).rows[0]).toMatchObject({
    caps: { can_preview: true, can_reference: true, can_discount: false },
  });
  expect((await auth(collector, "preview")).rows[0]).toMatchObject({
    caps: { can_preview: true, can_reference: false, can_discount: false },
  });
  await expect(auth(collector, "reference")).rejects.toThrow("phase2_permission_denied");
  await expect(auth(registration, "configure", null)).rejects.toThrow("phase2_permission_denied");
  await expect(auth(collector, "discount")).rejects.toThrow("phase2_permission_denied");
  await expect(auth(outsider, "read")).rejects.toThrow("phase2_permission_denied");
});
it("a verified guardian has read-only own-child authority; identity changes fail closed", async () => {
  expect((await auth(guardian, "read")).rows[0]).toMatchObject({
    caps: { family: true, can_preview: false },
  });
  await expect(auth(guardian, "preview")).rejects.toThrow("phase2_permission_denied");
  await expect(auth(guardian, "read", outsider)).rejects.toThrow("student_outside_scope");
  await db.exec("UPDATE student_guardians SET verified=false");
  await expect(auth(guardian, "read")).rejects.toThrow("phase2_permission_denied");
  await db.exec("UPDATE student_guardians SET verified=true");
});
it("read consent checks require current organization/revision/resource and never permit guardian contact discovery", async () => {
  await db.query("SELECT _wf_p2_read_check($1,$2,$3,$4,$5,$6,$7,$8)", [
    guardian,
    org,
    conn,
    student,
    "read",
    1,
    "org",
    "invoices",
  ]);
  for (const [revision, organization, resource] of [
    [2, "org", "invoices"],
    [1, "other", "invoices"],
    [1, "org", "customers"],
  ] as const)
    await expect(
      db.query("SELECT _wf_p2_read_check($1,$2,$3,$4,$5,$6,$7,$8)", [
        guardian,
        org,
        conn,
        student,
        "read",
        revision,
        organization,
        resource,
      ]),
    ).rejects.toThrow();
});
it("scoped reference saves retain000158 and the original immutable/unique/audited behavior without impersonation", async () => {
  await db.query("SELECT _wf_p2_ref_save($1,$2,$3,$4,$5,$6)", [
    registration,
    org,
    conn,
    student,
    "000158",
    "عنوان",
  ]);
  expect((await db.query("SELECT student_number FROM wf_student_refs")).rows[0]).toEqual({
    student_number: "000158",
  });
  await expect(
    db.query("SELECT _wf_p2_ref_save($1,$2,$3,$4,$5,$6)", [
      registration,
      org,
      conn,
      student,
      "158",
      "عنوان",
    ]),
  ).rejects.toThrow("student_number_immutable");
  expect(
    (await db.query("SELECT actor FROM audit WHERE action='student.reference.save' LIMIT 1"))
      .rows[0],
  ).toEqual({ actor: registration });
});
it("all64 source mappings can be saved as drafts, including early/secondary and far transport, but unmatched branch cannot be approved", async () => {
  for (const m of WAFEQ_PHASE2_ITEMS) {
    const tuition = m.sku.includes("-TUI-"),
      p = {
        school_id: school,
        year_id: year,
        stage_id: tuition ? stage : null,
        grade_id: tuition ? grade : null,
        kind: tuition ? "tuition" : "transport",
        transport_option: tuition ? "" : m.sku.split("-").slice(2).join("-"),
        source_transport_type: tuition ? "" : m.sku.includes("-RT-") ? "round_trip" : "outbound",
        branch_code: m.branch_code,
        sku: m.sku,
        wafeq_item_id: m.wafeq_item_id,
        approved: false,
      };
    await db.query("SELECT _wf_p2_service_save($1,$2,$3,$4,$5)", [owner, org, conn, p, {}]);
    await expect(
      db.query("SELECT _wf_p2_service_save($1,$2,$3,$4,$5)", [registration, org, conn, p, {}]),
    ).rejects.toThrow("phase2_permission_denied");
  }
  const m = WAFEQ_PHASE2_ITEMS.find((i) => i.sku === "DHB-TUI-PRI-01")!;
  await expect(
    db.query("SELECT _wf_p2_service_save($1,$2,$3,$4,$5)", [
      owner,
      org,
      conn,
      {
        school_id: school,
        year_id: year,
        stage_id: stage,
        grade_id: grade,
        kind: "tuition",
        source_transport_type: "",
        transport_option: "",
        branch_code: "DHB",
        sku: m.sku,
        wafeq_item_id: m.wafeq_item_id,
        approved: true,
      },
      { id: m.wafeq_item_id, sku: m.sku },
    ]),
  ).rejects.toThrow("service_original_map_unverified");
});
it("no public endpoint or authenticated direct table write gets access to new service authority", async () => {
  expect(
    (
      await db.query(
        "SELECT bool_or(has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')) allowed FROM pg_proc WHERE proname IN('_wf_p2_authorize','_wf_p2_read_check','_wf_p2_ref_save','_wf_p2_link_verified','_wf_p2_service_save')",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
  expect(
    (
      await db.query(
        "SELECT has_table_privilege('authenticated','wf_phase2_service_links','INSERT') allowed",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
});

it("current Al-Raa branch proof approves service without rewriting a school link or widening authority", async () => {
  await db.exec("BEGIN");
  try {
    await db.query("UPDATE wf_connections SET wafeq_organization_id=$1 WHERE id=$2", [
      "org_jCBmR86vFM3esU",
      conn,
    ]);
    await db.query("INSERT INTO wf_school_links VALUES($1,$2,$3,true)", [
      conn,
      school,
      "br_EzCPeqNu7EVPLympkWD7WH",
    ]);
    const m = WAFEQ_PHASE2_ITEMS.find((i) => i.sku === "DHB-TUI-PRI-01")!;
    const p = {
      school_id: school,
      year_id: year,
      stage_id: stage,
      grade_id: grade,
      kind: "tuition",
      source_transport_type: "",
      transport_option: "",
      branch_code: "DHB",
      sku: m.sku,
      wafeq_item_id: m.wafeq_item_id,
      approved: true,
    };
    await db.query("SELECT _wf_p2_service_save($1,$2,$3,$4,$5)", [
      owner,
      org,
      conn,
      p,
      { id: m.wafeq_item_id, sku: m.sku, is_active: true },
    ]);
    expect(
      (
        await db.query("SELECT wafeq_item_id,approved FROM wf_phase2_service_links WHERE sku=$1", [
          m.sku,
        ])
      ).rows[0],
    ).toEqual({ wafeq_item_id: m.wafeq_item_id, approved: true });
    expect((await db.query("SELECT branch_id,approved FROM wf_school_links")).rows).toEqual([
      { branch_id: "br_EzCPeqNu7EVPLympkWD7WH", approved: true },
    ]);
    expect(
      (
        await db.query(
          "SELECT has_function_privilege('authenticated','_wf_p2_service_save(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') allowed",
        )
      ).rows[0],
    ).toEqual({ allowed: false });
  } finally {
    await db.exec("ROLLBACK");
  }
});
