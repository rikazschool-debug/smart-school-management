// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, it, expect } from "vitest";
const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const org = id(1),
  school = id(2),
  otherSchool = id(3),
  student = id(4),
  owner = id(5),
  connection = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TABLE organizations(id uuid PRIMARY KEY); CREATE TABLE schools(id uuid PRIMARY KEY,org_id uuid); CREATE TABLE students(id uuid PRIMARY KEY,school_id uuid,csmart_no text,full_name text,national_id text); CREATE TABLE guardians(id uuid PRIMARY KEY,full_name text,national_id text,phone text); CREATE TABLE student_guardians(student_id uuid,guardian_id uuid);
 CREATE TABLE wf_connections(id uuid PRIMARY KEY,org_id uuid,environment text,status text,revision integer,wafeq_organization_id text,read_approval jsonb);
 CREATE TABLE wf_customer_links(connection_id uuid,party_id uuid,party_kind text,ended_at timestamptz,verified_at timestamptz,wafeq_contact_id text,wafeq_organization_id text);
 CREATE TABLE pc_suppliers(id uuid PRIMARY KEY,org_id uuid,active boolean); CREATE TABLE wf_phase2_supplier_links(connection_id uuid,supplier_id uuid,contact_id text,organization text,connection_revision integer,verified_at timestamptz);
 CREATE TABLE wf_student_refs(org_id uuid,student_id uuid,student_number text CHECK(student_number ~ '^[0-9]{1,40}$'),address text NOT NULL DEFAULT '',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),PRIMARY KEY(org_id,student_id),UNIQUE(org_id,student_number));
 CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN NEW.updated_at:=now();RETURN NEW;END$$;
 CREATE FUNCTION _wf_owner(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$SELECT $2='${owner}'$$;
 CREATE FUNCTION _wf_connection_authorize(uuid,uuid,uuid,text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF $1<>'${owner}' THEN RAISE EXCEPTION 'owner_required';END IF;END$$;
 CREATE FUNCTION _wf_p2_authorize(uuid,uuid,uuid,uuid,text) RETURNS jsonb LANGUAGE plpgsql AS $$BEGIN IF $1<>'${owner}' OR NOT EXISTS(SELECT 1 FROM students s JOIN schools h ON h.id=s.school_id WHERE s.id=$4 AND h.org_id=$2) THEN RAISE EXCEPTION 'not_authorized';END IF;RETURN '{}'::jsonb;END$$;
 CREATE FUNCTION _wf_audit(uuid,uuid,uuid,text,uuid,jsonb,text) RETURNS void LANGUAGE sql AS $$SELECT$$;
 INSERT INTO organizations VALUES('${org}'); INSERT INTO schools VALUES('${school}','${org}'),('${otherSchool}','${org}'); INSERT INTO wf_connections VALUES('${connection}','${org}','demo','connected',1,'provider');
  INSERT INTO wf_connections VALUES('${connection}','${org}','demo','connected',1,'provider',jsonb_build_object('approvedBy','${owner}')) ON CONFLICT(id) DO UPDATE SET read_approval=excluded.read_approval;
  INSERT INTO students VALUES('${student}','${school}','000158','Synthetic student','1000000001');
 INSERT INTO guardians VALUES('${id(6)}','Synthetic guardian','1000000002','0500000000'); INSERT INTO student_guardians VALUES('${student}','${id(6)}');`);
  for (const path of [
    "20261215183908_50f040bd-6954-4305-9217-fef1bf8ef5fa.sql",
    "20261215184049_ee725434-1f69-426f-a541-00ab77e61faf.sql",
    "20261215184119_64a7bebf-4ed2-4b55-8f4d-ea5bf32e52df.sql",
    "20261215184501_21341e66-6817-48e4-b893-a02bdbc4d347.sql",
    "20261216051111_153de65f-1a36-4de0-b1c3-9a894d2a3a7e.sql",
    "20261216064753_59ece16b-6f2e-457a-b47e-6eede65117d6.sql",
    "20261216065616_b78a2427-531d-43d4-b71f-b5a689230c20.sql",
  ])
    await db.exec(
      readFileSync(new URL(`../../supabase/migrations/${path}`, import.meta.url), "utf8"),
    );
  await db.exec(
    readFileSync(new URL("../../db/wafeq-contact-updates.sql", import.meta.url), "utf8"),
  );
}, 30000);
afterAll(() => db.close());
const sync = () => db.query("SELECT _wf_p2_csmart_sync($1,$2)", [org, student]);
it("persists the exact canonical leading-zero number and re-reading/repeating keeps one row and the saved address", async () => {
  await sync();
  await db.query("UPDATE wf_student_refs SET address=$1 WHERE student_id=$2", [
    "Synthetic address",
    student,
  ]);
  await sync();
  expect(
    (
      await db.query("SELECT student_number,address FROM wf_student_refs WHERE student_id=$1", [
        student,
      ])
    ).rows,
  ).toEqual([{ student_number: "000158", address: "Synthetic address" }]);
});
it("refuses renumbering or clearing an already bound C-Smart value", async () => {
  await expect(
    db.query("UPDATE students SET csmart_no=$1 WHERE id=$2", ["158", student]),
  ).rejects.toThrow("student_number_immutable");
  await expect(
    db.query("UPDATE students SET csmart_no=NULL WHERE id=$1", [student]),
  ).rejects.toThrow("student_number_immutable");
});
it("group uniqueness covers another school and rejects a concurrent repeated reference without changing the original", async () => {
  await expect(
    db.query("INSERT INTO students VALUES($1,$2,$3,$4,$5)", [
      id(7),
      otherSchool,
      "000158",
      "Other student",
      "1000000003",
    ]),
  ).rejects.toThrow("csmart_group_conflict");
  expect(
    (
      await db.query("SELECT count(*)::integer n FROM wf_student_refs WHERE student_number=$1", [
        "000158",
      ])
    ).rows[0],
  ).toEqual({ n: 1 });
});
it("new valid C-Smart values bind automatically without inventing an address and a missing number stays unbound", async () => {
  await db.query("INSERT INTO students VALUES($1,$2,$3,$4,$5)", [
    id(8),
    school,
    "AB-007",
    "Synthetic new student",
    "1000000004",
  ]);
  await db.query("INSERT INTO students VALUES($1,$2,NULL,$3,$4)", [
    id(9),
    school,
    "No number",
    "1000000005",
  ]);
  expect(
    (
      await db.query("SELECT student_number,address FROM wf_student_refs WHERE student_id=$1", [
        id(8),
      ])
    ).rows[0],
  ).toEqual({ student_number: "AB-007", address: "" });
  expect(
    (await db.query("SELECT count(*)::integer n FROM wf_student_refs WHERE student_id=$1", [id(9)]))
      .rows[0],
  ).toEqual({ n: 0 });
  expect(
    (
      await db.query(
        "SELECT student_id,state,actor FROM wf_phase2_contact_outbox ORDER BY student_id",
      )
    ).rows,
  ).toEqual([
    { student_id: id(8), state: "pending", actor: owner },
    { student_id: id(9), state: "pending", actor: owner },
  ]);
});
it("address saving requires canonical exact value and authorization, never a replacement number", async () => {
  await expect(
    db.query("SELECT _wf_p2_ref_save($1,$2,$3,$4,$5,$6)", [
      owner,
      org,
      connection,
      student,
      "158",
      "Synthetic address",
    ]),
  ).rejects.toThrow("canonical_reference_required");
  await expect(
    db.query("SELECT _wf_p2_ref_save($1,$2,$3,$4,$5,$6)", [
      id(10),
      org,
      connection,
      student,
      "000158",
      "Synthetic address",
    ]),
  ).rejects.toThrow("not_authorized");
});
const claim = () =>
  db.query<{ r: { id: string; dispatch: boolean } }>(
    "SELECT _wf_p2_contact_claim($1,$2,$3,$4,1,$5,$6) r",
    [owner, org, connection, student, "provider", "hash"],
  );
it("durable contact claims dispatch once and repeated/unknown claims cannot resend", async () => {
  const first = await claim(),
    second = await claim();
  expect(first.rows[0]?.r.dispatch).toBe(true);
  expect(second.rows[0]?.r.dispatch).toBe(false);
  expect(second.rows[0]?.r.id).toBe(first.rows[0]?.r.id);
  await db.query("SELECT _wf_p2_contact_finish($1,$2,$3,NULL)", [
    owner,
    first.rows[0]?.r.id,
    "unknown",
  ]);
  expect((await claim()).rows[0]?.r.dispatch).toBe(false);
  await expect(
    db.query("SELECT _wf_p2_contact_claim($1,$2,$3,$4,1,$5,$6)", [
      owner,
      org,
      connection,
      student,
      "provider",
      "changed",
    ]),
  ).rejects.toThrow("contact_replay_conflict");
});
it("claims accept missing addresses but refuse family/delegated callers and changed connections", async () => {
  await expect(
    db.query("SELECT _wf_p2_contact_claim($1,$2,$3,$4,1,$5,$6)", [
      id(10),
      org,
      connection,
      student,
      "provider",
      "hash",
    ]),
  ).rejects.toThrow("owner_required");
  await db.query("UPDATE wf_student_refs SET address=$1 WHERE student_id=$2", ["", student]);
  await db.query("DELETE FROM wf_phase2_contact_runs WHERE connection_id=$1", [connection]);
  expect((await claim()).rows[0]?.r.dispatch).toBe(true);
  await db.query("UPDATE wf_connections SET wafeq_organization_id=$1 WHERE id=$2", [
    "other-provider",
    connection,
  ]);
  await expect(
    db.query("SELECT _wf_p2_contact_claim($1,$2,$3,$4,1,$5,$6)", [
      owner,
      org,
      connection,
      student,
      "provider",
      "new-hash",
    ]),
  ).rejects.toThrow("contact_test_scope_changed");
  await db.query("UPDATE wf_connections SET wafeq_organization_id=$1 WHERE id=$2", [
    "provider",
    connection,
  ]);
});
it("successful runs require a persisted verified link rather than an isolated/fabricated success", async () => {
  const run = (await claim()).rows[0]?.r.id;
  await expect(
    db.query("SELECT _wf_p2_contact_finish($1,$2,$3,$4)", [owner, run, "succeeded", "contact"]),
  ).rejects.toThrow("verified_contact_required");
  await db.query("INSERT INTO wf_customer_links VALUES($1,$2,$3,NULL,now(),$4,$5)", [
    connection,
    student,
    "student",
    "contact",
    "provider",
  ]);
  await db.query("SELECT _wf_p2_contact_finish($1,$2,$3,$4)", [owner, run, "succeeded", "contact"]);
  expect((await claim()).rows[0]?.r.dispatch).toBe(false);
});
it("a changed update after success gets a new auditable run while identical and uncertain replays stay blocked", async () => {
  const first = await db.query<{ r: { id: string; dispatch: boolean } }>(
    "SELECT _wf_p2_contact_claim($1,$2,$3,$4,1,$5,$6) r",
    [owner, org, connection, student, "provider", "updated-hash"],
  );
  expect(first.rows[0]?.r.dispatch).toBe(true);
  expect(
    (
      await db.query<{ count: number }>(
        "SELECT count(*)::integer count FROM wf_phase2_contact_runs WHERE connection_id=$1 AND student_id=$2",
        [connection, student],
      )
    ).rows[0]?.count,
  ).toBe(2);
  const replay = await db.query<{ r: { id: string; dispatch: boolean } }>(
    "SELECT _wf_p2_contact_claim($1,$2,$3,$4,1,$5,$6) r",
    [owner, org, connection, student, "provider", "updated-hash"],
  );
  expect(replay.rows[0]?.r).toMatchObject({
    id: first.rows[0]?.r.id,
    dispatch: false,
  });
  await db.query("SELECT _wf_p2_contact_finish($1,$2,$3,NULL)", [
    owner,
    first.rows[0]?.r.id,
    "unknown",
  ]);
  await expect(
    db.query("SELECT _wf_p2_contact_claim($1,$2,$3,$4,1,$5,$6)", [
      owner,
      org,
      connection,
      student,
      "provider",
      "another-hash",
    ]),
  ).rejects.toThrow("contact_replay_conflict");
});
it("readiness counts genuine complete records separately from missing numbers and addresses", async () => {
  const r = await db.query<{ r: Record<string, number> }>("SELECT _wf_p2_readiness($1,$2,$3) r", [
    owner,
    org,
    connection,
  ]);
  expect(r.rows[0]?.r).toMatchObject({
    total: 3,
    references: 2,
    missingNumber: 1,
    missingAddress: 3,
    ready: 1,
  });
});
it("automatic new-student claims are durable and succeeded/review rows are not dispatched again", async () => {
  const first = await db.query<{
    r: { id: string; lease: string; student: string; actor: string };
  }>("SELECT _wf_p2_contact_auto_claim() r");
  expect(first.rows[0]?.r).toMatchObject({ student: id(8), actor: owner });
  await db.query("SELECT _wf_p2_contact_auto_finish($1,$2,$3,$4)", [
    first.rows[0]?.r.id,
    first.rows[0]?.r.lease,
    "succeeded",
    "",
  ]);
  const second = await db.query<{
    r: { id: string; lease: string; student: string };
  }>("SELECT _wf_p2_contact_auto_claim() r");
  expect(second.rows[0]?.r.student).toBe(id(9));
  await db.query("SELECT _wf_p2_contact_auto_finish($1,$2,$3,$4)", [
    second.rows[0]?.r.id,
    second.rows[0]?.r.lease,
    "review",
    "contact_execution_review",
  ]);
  expect((await db.query("SELECT _wf_p2_contact_auto_claim() r")).rows).toEqual([{ r: null }]);
  await db.query("INSERT INTO guardians VALUES($1,$2,$3,$4)", [
    id(11),
    "Late guardian",
    "1000000006",
    "0500000001",
  ]);
  await db.query("INSERT INTO student_guardians VALUES($1,$2)", [id(9), id(11)]);
  const requeued = await db.query<{
    r: { student: string; lease: string; id: string };
  }>("SELECT _wf_p2_contact_auto_claim() r");
  expect(requeued.rows[0]?.r.student).toBe(id(9));
  await db.query("SELECT _wf_p2_contact_auto_finish($1,$2,$3,$4)", [
    requeued.rows[0]?.r.id,
    requeued.rows[0]?.r.lease,
    "review",
    "contact_execution_review",
  ]);
});
it("course item attempts dispatch once, reject changed replays and retain verified provider identity", async () => {
  await db.query("UPDATE wf_connections SET wafeq_organization_id=$1 WHERE id=$2", [
    "org_jCBmR86vFM3esU",
    connection,
  ]);
  const first = await db.query<{ r: { id: string; dispatch: boolean } }>(
    "SELECT _wf_p2_item_claim($1,$2,$3,$4,1,$5,$6) r",
    [owner, org, connection, "DHB-COURSE-ACH", "org_jCBmR86vFM3esU", "item-hash"],
  );
  expect(first.rows[0]?.r.dispatch).toBe(true);
  const second = await db.query<{ r: { dispatch: boolean } }>(
    "SELECT _wf_p2_item_claim($1,$2,$3,$4,1,$5,$6) r",
    [owner, org, connection, "DHB-COURSE-ACH", "org_jCBmR86vFM3esU", "item-hash"],
  );
  expect(second.rows[0]?.r.dispatch).toBe(false);
  await expect(
    db.query("SELECT _wf_p2_item_claim($1,$2,$3,$4,1,$5,$6)", [
      owner,
      org,
      connection,
      "DHB-COURSE-ACH",
      "org_jCBmR86vFM3esU",
      "changed",
    ]),
  ).rejects.toThrow("item_replay_conflict");
  await db.query("SELECT _wf_p2_item_finish($1,$2,$3,$4)", [
    owner,
    first.rows[0]?.r.id,
    "succeeded",
    "itm_verified",
  ]);
  await db.query("UPDATE wf_connections SET wafeq_organization_id=$1 WHERE id=$2", [
    "provider",
    connection,
  ]);
});
it("new helpers and contact runs are inaccessible to anonymous and authenticated direct callers", async () => {
  expect(
    (
      await db.query(
        "SELECT bool_or(has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')) allowed FROM pg_proc WHERE proname LIKE '_wf_p2_csmart%' OR proname IN('_wf_p2_contact_claim','_wf_p2_contact_finish','_wf_p2_readiness','_wf_p2_ref_save_canonical','_wf_p2_ref_sync_batch','_wf_p2_contact_auto','_wf_p2_contact_auto_claim','_wf_p2_contact_auto_finish','_wf_p2_item_claim','_wf_p2_item_finish')",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
  expect(
    (
      await db.query(
        "SELECT has_table_privilege('authenticated','wf_phase2_contact_runs','SELECT') OR has_table_privilege('authenticated','wf_phase2_contact_outbox','SELECT') OR has_table_privilege('authenticated','wf_phase2_item_runs','SELECT') allowed",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
});
