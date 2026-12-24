import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { createMockIban } from "../src/lib/banking/normalize";

// Uses bank-ui-fixture setup/teardown; never touches an existing business account.
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env.VITE_SUPABASE_URL;
if (url !== "https://czoaudsfbinpkwqsmhrd.supabase.co" || process.env.SUPABASE_URL !== url)
  throw new Error("Authorized test backend required");
const nativeFetch = globalThis.fetch.bind(globalThis);
let outside = 0;
globalThis.fetch = async (input, init) => {
  const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (new URL(target).origin !== url) {
    outside++;
    throw new Error("External requests forbidden");
  }
  return nativeFetch(input, init);
};
const fixturePath = "/tmp/browser/bank/fixture.json";
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const must = (r: unknown) => {
  if (r.error) throw r.error;
  return r.data;
};
let count = 0;
const check = (name: string, pass: boolean) => {
  if (!pass) throw new Error(name);
  console.log("PASS", ++count, name);
};
async function login(tag: string) {
  const c = createClient(url, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  must(
    await c.auth.signInWithPassword({
      email: fixture.users[tag].email,
      password: fixture.pw,
    }),
  );
  return c;
}
const owner = await login("owner"),
  accountant = await login("accountant"),
  principal = await login("principal");
const girls = fixture.schools[1];
const accountsBefore = must(
  await admin.from("bank_accounts").select("*").eq("org_id", fixture.org).order("id"),
);
const postingBefore = must(
  await admin.from("wf_connections").select("id,financial_posting_enabled").order("id"),
);
const mock = must(
  await owner.rpc("bank_account_save", {
    _p: {
      school_id: girls,
      bank: "MOCK",
      iban: createMockIban(),
      beneficiary: "محاكاة ربط البنات",
      synthetic: true,
    },
  }),
);
fixture.testPathAccount = mock;
writeFileSync(fixturePath, JSON.stringify(fixture));
const initial = must(await owner.rpc("bank_account_test_path", { _account: mock }));
check("girls MOCK is eligible and initially unlinked", initial.eligible && !initial.linked);
for (const [tag, c] of [
  ["accountant", accountant],
  ["principal", principal],
] as const) {
  check(
    `${tag} cannot link`,
    !!(
      await c.rpc("bank_account_test_path_set", {
        _account: mock,
        _linked: true,
      })
    ).error,
  );
}
const real = accountsBefore.find((a) => !a.is_synthetic);
check(
  "owner cannot link a real bank account",
  !!(
    await owner.rpc("bank_account_test_path_set", {
      _account: real.id,
      _linked: true,
    })
  ).error,
);
const anon = createClient(url, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false },
});
check(
  "anonymous caller cannot link",
  !!(
    await anon.rpc("bank_account_test_path_set", {
      _account: mock,
      _linked: true,
    })
  ).error,
);
check(
  "owner can persist girls MOCK link",
  must(
    await owner.rpc("bank_account_test_path_set", {
      _account: mock,
      _linked: true,
    }),
  ).linked === true,
);
check(
  "independent read confirms persisted link",
  must(await owner.rpc("bank_account_test_path", { _account: mock })).linked === true,
);
const eventCount = async () =>
  (
    await admin
      .from("bank_events")
      .select("id", { count: "exact", head: true })
      .eq("entity_id", mock)
      .eq("action", "test_path_set")
  ).count;
const beforeReplay = await eventCount();
must(
  await owner.rpc("bank_account_test_path_set", {
    _account: mock,
    _linked: true,
  }),
);
check("replay creates no duplicate audit action", (await eventCount()) === beforeReplay);
const boysMock = accountsBefore.find((a) => a.is_synthetic);
check(
  "other school MOCK remains unlinked",
  must(await owner.rpc("bank_account_test_path", { _account: boysMock.id })).linked === false,
);
const accountsAfter = must(
  await admin
    .from("bank_accounts")
    .select("*")
    .in(
      "id",
      accountsBefore.map((a) => a.id),
    )
    .order("id"),
);
check(
  "all preexisting fixture accounts unchanged",
  JSON.stringify(accountsBefore) === JSON.stringify(accountsAfter),
);
const postingAfter = must(
  await admin.from("wf_connections").select("id,financial_posting_enabled").order("id"),
);
check(
  "global Wafeq posting flags unchanged",
  JSON.stringify(postingBefore) === JSON.stringify(postingAfter),
);
const txns = await admin
  .from("bank_transactions")
  .select("id", { count: "exact", head: true })
  .eq("account_id", mock);
const conns = await admin
  .from("bank_connections")
  .select("id", { count: "exact", head: true })
  .eq("org_id", fixture.org);
check(
  "link creates no transaction or connection",
  !txns.error && txns.count === 0 && !conns.error && conns.count === 0,
);
check(
  "owner can unlink and read back",
  must(
    await owner.rpc("bank_account_test_path_set", {
      _account: mock,
      _linked: false,
    }),
  ).linked === false,
);
check("no external network requests", outside === 0);
console.log(`${count}/${count} financial test-path checks passed`);
