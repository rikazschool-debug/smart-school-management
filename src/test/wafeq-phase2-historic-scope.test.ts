// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
const db = new PGlite();
const org = "00000000-0000-4000-8000-000000000001",
  connection = "00000000-0000-4000-8000-000000000002",
  student = "00000000-0000-4000-8000-000000000003",
  current = "00000000-0000-4000-8000-000000000004",
  historic = "00000000-0000-4000-8000-000000000005",
  owner = "00000000-0000-4000-8000-000000000006",
  guardian = "00000000-0000-4000-8000-000000000007",
  staff = "00000000-0000-4000-8000-000000000008",
  stranger = "00000000-0000-4000-8000-000000000009";
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE TABLE schools(id uuid PRIMARY KEY,org_id uuid); CREATE TABLE wf_school_links(connection_id uuid,school_id uuid,branch_id text,approved boolean); CREATE TABLE grants(uid uuid,school uuid,section text,action text); CREATE TABLE source(payload jsonb); CREATE SCHEMA extensions; CREATE FUNCTION extensions.digest(text,text) RETURNS bytea LANGUAGE sql AS $$SELECT '\\x00'::bytea$$;
  CREATE FUNCTION _wf_p2_authorize(uuid,uuid,uuid,uuid,text) RETURNS jsonb LANGUAGE plpgsql AS $$BEGIN IF $2<>'${org}' OR $3<>'${connection}' OR $4<>'${student}' OR $1='${stranger}' OR $1='${guardian}' AND $5<>'read' THEN RAISE EXCEPTION 'phase2_permission_denied'; END IF; RETURN jsonb_build_object('owner',$1='${owner}','family',$1='${guardian}'); END$$;
  CREATE FUNCTION _perm_allows_user(uuid,uuid,text,text) RETURNS boolean LANGUAGE sql AS $$SELECT EXISTS(SELECT 1 FROM grants WHERE school=$1 AND uid=$2 AND section=$3 AND action=$4)$$;
  CREATE FUNCTION section_enabled(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
  CREATE FUNCTION _wf_source(uuid,text,uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT payload FROM source$$;
  CREATE FUNCTION _wf_snapshot(uuid,jsonb) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
  INSERT INTO schools VALUES('${current}','${org}'),('${historic}','${org}'); INSERT INTO wf_school_links VALUES('${connection}','${current}','current-branch',true),('${connection}','${historic}','historic-branch',true); INSERT INTO grants VALUES('${staff}','${current}','student_finance','view'),('${staff}','${current}','student_finance','collect'); INSERT INTO source VALUES('"unused"'); UPDATE source SET payload=jsonb_build_object('student_id','${student}','school_id','${historic}');`);
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261215174858_ebc5be81-6754-4c07-be1c-294704cc9c27.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
const branches = (actor: string) =>
  db.query<{ branches: string[] }>("SELECT _wf_p2_document_branches($1,$2,$3,$4) branches", [
    actor,
    org,
    connection,
    student,
  ]);
it("owner and currently verified own-child family retain the historical school branches", async () => {
  for (const actor of [owner, guardian])
    expect((await branches(actor)).rows[0]?.branches.sort()).toEqual([
      "current-branch",
      "historic-branch",
    ]);
});
it("staff sees only independently granted branches and an unauthorized caller is refused", async () => {
  expect((await branches(staff)).rows[0]?.branches).toEqual(["current-branch"]);
  await expect(branches(stranger)).rejects.toThrow("phase2_permission_denied");
});
it("owner previews the historical obligation without changing its branch or enabling posting", async () => {
  const result = await db.query<{
    result: { source: { school_id: string }; real_posting_enabled: boolean };
  }>("SELECT _wf_p2_source($1,$2,$3,$4,$4) result", [owner, org, connection, student]);
  expect(result.rows[0]?.result).toMatchObject({
    source: { school_id: historic },
    real_posting_enabled: false,
  });
});
it("current-school collection rights alone never authorize a historical obligation", async () => {
  await expect(
    db.query("SELECT _wf_p2_source($1,$2,$3,$4,$4)", [staff, org, connection, student]),
  ).rejects.toThrow("source_outside_student");
});
it("historical helpers remain service-only and cannot be called directly by authenticated or public clients", async () => {
  expect(
    (
      await db.query(
        "SELECT bool_or(has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')) allowed FROM pg_proc WHERE proname IN('_wf_p2_source','_wf_p2_document_branches')",
      )
    ).rows[0],
  ).toEqual({ allowed: false });
});
