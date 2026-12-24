import "./lib/user-pool.ts";
// Phase 06: conflicting legacy IBAN hidden from guardians + same IBAN refused for two schools (TEST db only, synthetic org).
// Run: NODE_PATH=node_modules bun scripts/bank-phase6-iban-e2e.ts
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
if (
  env.VITE_SUPABASE_PROJECT_ID !== "czoaudsfbinpkwqsmhrd" ||
  !String(process.env.SUPABASE_URL).includes("czoaudsfbinpkwqsmhrd")
)
  throw new Error("refusing: not the Rikaz test project");
const PK = env.VITE_SUPABASE_PUBLISHABLE_KEY,
  URL = env.VITE_SUPABASE_URL;
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const client = () =>
  createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
const must = <T>(r: { data: T; error: unknown }, w: string) => {
  if (r.error) throw new Error(`${w}: ${r.error.message}`);
  return r.data;
};
const err = (r: unknown) => String(r.error?.message ?? "");
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e));
};
function iban(stamp: number, n: number, bank: string) {
  const bban = `${bank}${String(stamp).slice(-13)}${String(n).padStart(5, "0")}`;
  let rem = 0;
  for (const d of `${bban}281000`) rem = (rem * 10 + Number(d)) % 97;
  return `SA${String(98 - rem).padStart(2, "0")}${bban}`;
}
const stamp = Date.now(),
  pw = "Test-" + crypto.randomUUID(),
  users: unknown[] = [];
let org = "";
async function user(tag: string) {
  const email = `bank6-${tag}-${stamp}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
    }),
    tag,
  );
  users.push(u.user.id);
  const c = client();
  must(await c.auth.signInWithPassword({ email, password: pw }), "signin");
  return { id: u.user.id as string, c };
}
try {
  // Real-data evidence (read-only)
  const REAL = "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074",
    AJYAL = "de63e722-3005-4897-8f89-f13c47d94378",
    GIRLS = "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427";
  const conf = must(
    await admin
      .from("bank_iban_conflicts")
      .select("id,school_id,legacy_index,conflicting_account,iban_last4,status")
      .eq("org_id", REAL),
    "conf",
  ) as unknown[];
  const legacy = must(
    await admin.from("fin_branch_pay").select("school_id,banks").in("school_id", [AJYAL, GIRLS]),
    "legacy",
  ) as unknown[];
  const accts = must(
    await admin
      .from("bank_accounts")
      .select("id,school_id,iban,is_active,visible_to_guardian,banks!inner(code)")
      .eq("org_id", REAL),
    "accts",
  ) as unknown[];
  const girlsR = accts.find((a) => a.school_id === GIRLS && a.banks.code === "RJHI"),
    ajyalS = accts.find((a) => a.school_id === AJYAL && a.banks.code === "SNB");
  const aj = legacy.find((l) => l.school_id === AJYAL)?.banks?.[0]?.iban;
  check(
    "R1 Ajyal legacy full IBAN equals Dahia girls approved Rajhi IBAN (not last-4)",
    !!aj && aj === girlsR?.iban && aj.length === 24,
  );
  check(
    "R2 conflict recorded once, held, points to Dahia girls account; legacy data kept unchanged",
    conf.length === 1 &&
      conf[0].school_id === AJYAL &&
      conf[0].legacy_index === 0 &&
      conf[0].conflicting_account === girlsR?.id &&
      conf[0].status === "held" &&
      legacy.find((l) => l.school_id === AJYAL)?.banks?.length === 1,
    conf,
  );
  const ev = must(
    await admin.from("bank_events").select("action").eq("entity_id", conf[0]?.id),
    "ev",
  ) as unknown[];
  const note = must(
    await admin
      .from("notifications")
      .select("user_id")
      .eq("dedupe_key", `bank-iban-conflict-${conf[0]?.id}`),
    "note",
  ) as unknown[];
  check(
    "R3 audit event + owner alert exist",
    ev.length === 1 && ev[0].action === "legacy_hidden_conflict" && note.length === 1,
  );
  check(
    "R4 Dahia girls Rajhi and Ajyal SNB remain active and guardian-visible",
    !!girlsR?.is_active &&
      !!girlsR?.visible_to_guardian &&
      !!ajyalS?.is_active &&
      !!ajyalS?.visible_to_guardian,
  );
  // Synthetic fixture
  const owner = await user("owner"),
    guardian = await user("guardian");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار تعارض آيبان ${stamp}`,
      _school_name: "مدرسة آيبان 1",
    }),
    "org",
  ) as string;
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "S")!
    .id as string;
  const S2 = must(
    await admin
      .from("schools")
      .insert({ org_id: org, name: "مدرسة آيبان 2" })
      .select("id")
      .single(),
    "S2",
  )!.id as string;
  must(
    await admin.from("memberships").insert({
      user_id: guardian.id,
      org_id: org,
      school_id: S2,
      role: "guardian",
    }),
    "mem",
  );
  const IB1 = iban(stamp, 1, "80"),
    IB2 = iban(stamp, 2, "80"),
    IBL = iban(stamp, 3, "80"),
    IB3 = iban(stamp, 4, "80");
  const A1 = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "RJHI",
        iban: IB1,
        beneficiary: "مستفيد 1",
        visible_to_guardian: true,
      },
    }),
    "A1",
  ) as string;
  const A2 = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S2,
        bank: "RJHI",
        iban: IB2,
        beneficiary: "مستفيد 2",
        visible_to_guardian: true,
      },
    }),
    "A2",
  ) as string;
  must(
    await admin.from("fin_branch_pay").upsert({
      org_id: org,
      school_id: S2,
      banks: [
        { bank: "راجحي نصي", holder: "مدرسة آيبان 1", iban: IB1 },
        { bank: "راجحي نصي آخر", holder: "مدرسة آيبان 2", iban: IBL },
      ],
      links: [],
    }),
    "legacy",
  );
  const st = must(
    await admin
      .from("students")
      .insert({ school_id: S2, full_name: "طالب آيبان", status: "active" })
      .select("id")
      .single(),
    "st",
  )!.id as string;
  const g = must(
    await admin
      .from("guardians")
      .insert({ school_id: S2, user_id: guardian.id, full_name: "ولي آيبان" })
      .select("id")
      .single(),
    "g",
  )!.id as string;
  must(
    await admin.from("student_guardians").insert({
      school_id: S2,
      student_id: st,
      guardian_id: g,
      relationship: "father",
      verified: true,
      can_follow: true,
    }),
    "sg",
  );
  const fa = must(await guardian.c.rpc("bank_family_accounts"), "fa") as unknown[];
  check(
    "01 guardian accounts hide the conflicting legacy IBAN",
    !fa.some((a) => a.iban === IB1),
    fa,
  );
  check(
    "02 guardian still sees own school's account and the non-conflicting legacy row",
    fa.some((a) => a.account_id === A2) && fa.some((a) => a.legacy && a.iban === IBL),
    fa,
  );
  const fc = must(await guardian.c.rpc("family_child", { _student: st }), "fc");
  const banks = fc?.finance?.banks ?? [];
  check(
    "03 student finance card hides the conflicting legacy IBAN and keeps the other",
    !banks.some((b) => b.iban === IB1) && banks.some((b) => b.iban === IBL),
    banks,
  );
  check(
    "04 guardian cannot read raw legacy data via fin_pay_get or table",
    !!err(await guardian.c.rpc("fin_pay_get", { _school: S2 })) &&
      ((await guardian.c.from("fin_branch_pay").select("banks").eq("school_id", S2)).data ?? [])
        .length === 0,
  );
  check(
    "05 guardian cannot read conflict register",
    ((await guardian.c.from("bank_iban_conflicts").select("id")).data ?? []).length === 0,
  );
  check(
    "06 add: same IBAN for second school refused",
    err(
      await owner.c.rpc("bank_account_save", {
        _p: { school_id: S2, bank: "RJHI", iban: IB1, beneficiary: "تكرار" },
      }),
    ).includes("another school"),
  );
  check(
    "07 edit: changing second school's IBAN to first school's refused",
    err(
      await owner.c.rpc("bank_account_save", {
        _p: { id: A2, school_id: S2, iban: IB1, beneficiary: "مستفيد 2" },
      }),
    ).includes("another school"),
  );
  const a2 = must(await admin.from("bank_accounts").select("iban").eq("id", A2).single(), "a2");
  check("08 refused edit left the account unchanged", a2.iban === IB2);
  const mig = must(
    await owner.c.rpc("bank_legacy_migrate", {
      _org: org,
      _items: [
        {
          school_id: S2,
          index: 0,
          bank_id: (
            await admin.from("banks").select("id").eq("code", "RJHI").is("org_id", null).single()
          ).data!.id,
        },
      ],
    }),
    "mig",
  );
  check(
    "09 migrate: conflicting legacy row is skipped, no account created",
    mig.migrated === 0 &&
      mig.skipped === 1 &&
      (
        (await admin.from("bank_accounts").select("id").eq("school_id", S2).eq("iban", IB1)).data ??
        []
      ).length === 0,
    mig,
  );
  const rjhi = (
    await admin.from("banks").select("id").eq("code", "RJHI").is("org_id", null).single()
  ).data!.id;
  check(
    "10 direct table insert by signed-in owner refused",
    !!(
      await owner.c.from("bank_accounts").insert({
        bank_id: rjhi,
        org_id: org,
        school_id: S2,
        beneficiary_name: "x",
        iban: IB1,
      })
    ).error,
  );
  check(
    "11 direct server insert (service role) refused by trigger",
    err(
      await admin.from("bank_accounts").insert({
        bank_id: rjhi,
        org_id: org,
        school_id: S2,
        beneficiary_name: "x",
        iban: IB1,
      }),
    ).includes("another school"),
  );
  const race = await Promise.all(
    [S, S2, S, S2].map((s, i) =>
      owner.c.rpc("bank_account_save", {
        _p: { school_id: s, bank: "RJHI", iban: IB3, beneficiary: `سباق ${i}` },
      }),
    ),
  );
  const rows = (await admin.from("bank_accounts").select("school_id").eq("iban", IB3)).data ?? [];
  check(
    "12 concurrent: same new IBAN across two schools ends in one school only",
    new Set(rows.map((r) => r.school_id)).size === 1 && race.some((r) => !r.error),
    { rows, errs: race.map(err) },
  );
  check(
    "13 first school's account unaffected",
    (await admin.from("bank_accounts").select("is_active").eq("id", A1).single()).data
      ?.is_active === true,
  );
} catch (e) {
  bad++;
  console.error("FATAL", (e as Error).message);
} finally {
  if (org) {
    await admin.from("organizations").update({ is_active: false }).eq("id", org);
    await admin.from("schools").update({ is_active: false }).eq("org_id", org);
  }
  for (const u of users) await admin.auth.admin.deleteUser(u).catch(() => undefined);
}
console.log(`\n${ok} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
