// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema private; create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
 create table private.bank_test_environment(id boolean,ready boolean,project_ref text);
 insert into private.bank_test_environment values(true,false,'czoaudsfbinpkwqsmhrd');
 create table private.bank_finance_test_scopes(school_id uuid,org_id uuid,enabled boolean,owner_authorized boolean,mock boolean);
 insert into private.bank_finance_test_scopes values('${id(10)}','${id(1)}',true,true,true),('${id(11)}','${id(1)}',true,false,true),('${id(12)}','${id(1)}',true,true,false);
 create table schools(id uuid,org_id uuid,is_active boolean); insert into schools select school_id,org_id,true from private.bank_finance_test_scopes;
 create table organizations(id uuid,is_active boolean); insert into organizations values('${id(1)}',true);
 create function is_org_owner(uuid) returns boolean language sql as $$select auth.uid()='${id(1)}' and $1='${id(1)}'$$;
 create function school_org(uuid) returns uuid language sql as $$select org_id from schools where id=$1$$;
 create function section_enabled(uuid,text) returns boolean language sql as $$select true$$;
 create function perm_allows(uuid,text,text) returns boolean language sql as $$select auth.uid()='${id(2)}'$$;
 create function _bank_fin_scope_school(uuid) returns boolean language sql as $$select exists(select 1 from private.bank_finance_test_scopes where school_id=$1 and enabled and mock)$$;`);
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261215084948_f3bb5b73-962e-4267-a77e-a7a2e833fbc6.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 30000);
afterAll(async () => {
  await db.close();
});
async function allowed(user: number | null, school = 10) {
  await db.query("select set_config('qa.uid',$1,false)", [user === null ? "" : id(user)]);
  const result = await db.query<{ ok: boolean }>("select _bank_fin_ok($1,'financial_approve') ok", [
    id(school),
  ]);
  return result.rows[0]?.ok;
}
it("link alone leaves execution closed", async () => {
  expect(await allowed(1)).toBe(false);
});
it("explicit execution permits the owner in the MOCK scope", async () => {
  await db.exec(
    `update private.bank_finance_test_scopes set execution_enabled=true where school_id='${id(10)}'`,
  );
  expect(await allowed(1)).toBe(true);
});
it("even a separately granted accountant cannot enter the owner-only scope", async () => {
  expect(await allowed(2)).toBe(false);
});
it("anonymous and another owner identity remain refused", async () => {
  expect(await allowed(null)).toBe(false);
  expect(await allowed(3)).toBe(false);
});
it("activation never opens legacy scopes or real accounts", async () => {
  expect(await allowed(1, 11)).toBe(false);
  await db.exec(
    `update private.bank_finance_test_scopes set execution_enabled=true where school_id='${id(12)}'`,
  );
  expect(await allowed(1, 12)).toBe(false);
});
it("unlink immediately revokes execution and global readiness stays off", async () => {
  await db.exec(
    `update private.bank_finance_test_scopes set enabled=false where school_id='${id(10)}'`,
  );
  expect(await allowed(1)).toBe(false);
  expect(
    (await db.query<{ ready: boolean }>("select ready from private.bank_test_environment")).rows[0]
      ?.ready,
  ).toBe(false);
});
