// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const sql = readFileSync("supabase/migrations/20261208052710_cr_rpc_only_privileges.sql", "utf8");
const tables = ["cr_campaigns", "cr_responses", "cr_events"];
let db: PGlite;
let existingFunction: string;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon,authenticated,service_role;
    alter default privileges in schema public grant all on tables to authenticated,service_role;
    create table qa_unrelated(id integer); grant select on qa_unrelated to anon;
    create function qa_existing_rpc() returns integer language sql security definer set search_path=public as $$select 42$$;
    revoke all on function qa_existing_rpc() from public;
    grant execute on function qa_existing_rpc() to authenticated;`);
  for (const table of tables) {
    await db.exec(
      `create table ${table}(id integer primary key); alter table ${table} enable row level security; insert into ${table} values(1);`,
    );
  }
  const before = await db.query<{ allowed: boolean }>(
    "select has_table_privilege('authenticated','cr_events','TRUNCATE') allowed",
  );
  expect(before.rows[0]?.allowed).toBe(true);
  existingFunction = (
    await db.query<{ body: string }>(
      "select pg_get_functiondef('qa_existing_rpc()'::regprocedure) body",
    )
  ).rows[0]!.body;
  await db.exec(sql);
});
afterAll(async () => db.close());

it("removes inherited direct table privileges including operations outside RLS", async () => {
  for (const table of tables) {
    for (const role of ["anon", "authenticated"]) {
      for (const privilege of [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
        "REFERENCES",
        "TRIGGER",
      ]) {
        const r = await db.query<{ allowed: boolean }>(
          "select has_table_privilege($1,$2,$3) allowed",
          [role, table, privilege],
        );
        expect(r.rows[0]?.allowed, `${role} ${table} ${privilege}`).toBe(false);
      }
    }
  }
});
it("rejects actual authenticated reads, writes and truncation without deleting history", async () => {
  await db.exec("set role authenticated");
  for (const query of [
    "select * from cr_events",
    "insert into cr_responses values(2)",
    "update cr_campaigns set id=2",
    "delete from cr_events",
    "truncate cr_events",
  ]) {
    await expect(db.exec(query)).rejects.toThrow(/permission denied/i);
  }
  await db.exec("reset role");
  for (const table of tables)
    expect(
      (await db.query<{ count: number }>(`select count(*)::integer count from ${table}`)).rows[0]
        ?.count,
    ).toBe(1);
});
it("retains service access and all existing RLS switches", async () => {
  for (const table of tables) {
    expect(
      (
        await db.query<{ allowed: boolean }>(
          "select has_table_privilege('service_role',$1,'SELECT,INSERT,UPDATE,DELETE') allowed",
          [table],
        )
      ).rows[0]?.allowed,
    ).toBe(true);
    expect(
      (
        await db.query<{ enabled: boolean }>(
          "select relrowsecurity enabled from pg_class where oid=$1::regclass",
          [table],
        )
      ).rows[0]?.enabled,
    ).toBe(true);
  }
  await db.exec("set role service_role");
  expect((await db.query<{ id: number }>("select id from cr_events")).rows).toEqual([{ id: 1 }]);
  await db.exec("reset role");
});
it("preserves unrelated grants and the existing RPC authority and definition", async () => {
  expect(
    (
      await db.query<{ allowed: boolean }>(
        "select has_table_privilege('anon','qa_unrelated','SELECT') allowed",
      )
    ).rows[0]?.allowed,
  ).toBe(true);
  expect(
    (
      await db.query<{ body: string }>(
        "select pg_get_functiondef('qa_existing_rpc()'::regprocedure) body",
      )
    ).rows[0]?.body,
  ).toBe(existingFunction);
  await db.exec("set role authenticated");
  expect((await db.query<{ value: number }>("select qa_existing_rpc() value")).rows[0]?.value).toBe(
    42,
  );
  await db.exec("reset role");
});
it("can be replayed without modifying rows or reopening client access", async () => {
  await db.exec(sql);
  expect(
    (
      await db.query<{ allowed: boolean }>(
        "select has_table_privilege('authenticated','cr_events','TRUNCATE') allowed",
      )
    ).rows[0]?.allowed,
  ).toBe(false);
  expect(
    (await db.query<{ count: number }>("select count(*)::integer count from cr_events")).rows[0]
      ?.count,
  ).toBe(1);
});
