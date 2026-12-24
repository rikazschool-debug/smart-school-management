// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, it, expect } from "vitest";
const db = new PGlite();
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE FUNCTION public._perm_valid(_section text,_action text,_scope text) RETURNS boolean LANGUAGE sql AS $$
 SELECT (_section='wafeq' AND _action IN('view','sync','reconcile') AND (_scope IS NULL OR _scope IN('branch','org')))
 OR (_section='student_finance' AND _action='approve' AND _scope IN('branch','org')) $$;`);
  await db.exec(
    readFileSync(
      new URL("../../db/wafeq-document-permission-validity.sql", import.meta.url),
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
it.each(["branch", "org", null])("allows a proposal grant or deny with scope %s", async (scope) => {
  const r = await db.query<{ ok: boolean }>("SELECT _perm_valid($1,$2,$3) ok", [
    "wafeq",
    "branch_propose",
    scope,
  ]);
  expect(r.rows[0]?.ok).toBe(true);
});
it("requires organization scope for independent approval", async () => {
  const r = await db.query<{ ok: boolean }>("SELECT _perm_valid($1,$2,$3) ok", [
    "wafeq",
    "branch_approve",
    "org",
  ]);
  expect(r.rows[0]?.ok).toBe(true);
});
it.each(["branch", "own", "assigned"])("rejects approval with scope %s", async (scope) => {
  const r = await db.query<{ ok: boolean }>("SELECT _perm_valid($1,$2,$3) ok", [
    "wafeq",
    "branch_approve",
    scope,
  ]);
  expect(r.rows[0]?.ok).toBe(false);
});
it("allows clearing or denying approval without granting a scope", async () => {
  const r = await db.query<{ ok: boolean }>("SELECT _perm_valid($1,$2,NULL) ok", [
    "wafeq",
    "branch_approve",
  ]);
  expect(r.rows[0]?.ok).toBe(true);
});
it("preserves existing financial approval, read and unsupported-action decisions", async () => {
  const r = await db.query<{
    finance: boolean;
    view: boolean;
    unsupported: boolean;
  }>(`SELECT
 _perm_valid('student_finance','approve','branch') finance,
 _perm_valid('wafeq','view','org') view,
 _perm_valid('wafeq','unapproved_action','org') unsupported`);
  expect(r.rows[0]).toEqual({ finance: true, view: true, unsupported: false });
});
it("does not expose the validator as a direct authenticated or anonymous RPC", async () => {
  const r = await db.query<{
    auth: boolean;
    anon: boolean;
    service: boolean;
  }>(`SELECT
 has_function_privilege('authenticated','public._perm_valid(text,text,text)','EXECUTE') auth,
 has_function_privilege('anon','public._perm_valid(text,text,text)','EXECUTE') anon,
 has_function_privilege('service_role','public._perm_valid(text,text,text)','EXECUTE') service`);
  expect(r.rows[0]).toEqual({ auth: false, anon: false, service: true });
});
