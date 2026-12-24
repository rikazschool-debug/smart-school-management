// Executes PostgreSQL role semantics locally; no shared database, credentials or external calls.
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
const results = [];
async function check(id, expected) {
  const { rows } = await db.query(`select exists(select 1 from pg_roles reachable
   where reachable.rolname not in ('bank_login','rikaz_bank_worker')
     and pg_has_role('bank_login', reachable.oid, 'MEMBER')) as unexpected_membership`);
  const pass = rows[0]?.unexpected_membership === expected;
  results.push({ id, pass });
  if (!pass) throw new Error(id);
}
try {
  await db.exec(`create role rikaz_bank_worker nologin noinherit nobypassrls;
   create role bank_login login noinherit nobypassrls;
   create role broad_role nologin noinherit nobypassrls;
   create role intermediate nologin noinherit nobypassrls;
   grant rikaz_bank_worker to bank_login;`);
  await check("ONLY_WORKER_MEMBERSHIP_ACCEPTED", false);
  await db.exec("grant broad_role to bank_login");
  await check("DIRECT_NOINHERIT_MEMBERSHIP_REFUSED", true);
  await db.exec(
    "revoke broad_role from bank_login; grant broad_role to intermediate; grant intermediate to bank_login",
  );
  await check("INDIRECT_MEMBERSHIP_REFUSED", true);
  await db.exec("revoke intermediate from bank_login");
  await check("REVOKED_MEMBERSHIP_ACCEPTED", false);
  console.log(
    JSON.stringify(
      {
        environment: "local PGlite PostgreSQL",
        passed: results.length,
        failed: 0,
        results,
      },
      null,
      2,
    ),
  );
} finally {
  await db.close();
}
