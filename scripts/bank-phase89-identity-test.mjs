import { databaseRpc, validateDatabaseTarget } from "../ops/banking-vps/database.mjs";
const results = [];
const check = (id, ok) => {
  results.push({ id, pass: ok });
  if (!ok) throw new Error(id);
};
for (const bad of [
  "postgres://user:secret@127.0.0.1/postgres",
  "postgres://user:secret@bank.invalid/postgres",
  "postgres://foreign.other:secret@aws-0-eu-central-1.pooler.supabase.com/postgres",
  "postgres://postgres.czoaudsfbinpkwqsmhrd:secret@aws-0-eu-central-1.pooler.supabase.com/postgres?sslmode=disable",
])
  check(
    "TARGET_REFUSED_" + results.length,
    (() => {
      try {
        validateDatabaseTarget(bad);
        return false;
      } catch {
        return true;
      }
    })(),
  );
const uri = process.env.RIKAZ_TEST_DB_URL;
if (!uri || !uri.includes("czoaudsfbinpkwqsmhrd")) throw new Error("test_identity_required");
const u = new URL(uri);
u.search = "";
const rpc = databaseRpc(u.href);
check(
  "BROAD_ADMIN_CREDENTIAL_REFUSED",
  await rpc("_bank_sync_tick", { _environment: "production" }).then(
    () => false,
    (e) => e.message === "database_operation_refused",
  ),
);
check(
  "PAYMENT_FUNCTION_REFUSED",
  await rpc("sf_collect", {}).then(
    () => false,
    (e) => e.message === "rpc_refused",
  ),
);
check(
  "EXTRA_ARGUMENT_REFUSED",
  await rpc("_bank_sync_tick", { _environment: "test", injected: "x" }).then(
    () => false,
    (e) => e.message === "rpc_refused",
  ),
);
console.log(JSON.stringify({ passed: results.length, failed: 0, results }, null, 2));
