import "./lib/user-pool.ts";
// Banking phase 02 access checks on the TEST database only (synthetic orgs «اختبار بنكي …», fake IBANs). No payments, no bank/Wafeq calls.
// Run: NODE_PATH=node_modules bun scripts/bank-access-e2e.ts
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { TestRun } from "./lib/test-run.ts";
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
const URL = env.VITE_SUPABASE_URL,
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const allowedTestOrigin = new globalThis.URL(URL).origin;
const outsideOrigins: string[] = [];
const nativeFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const target =
    typeof input === "string" ? input : input instanceof globalThis.URL ? input.href : input.url;
  const origin = new globalThis.URL(target).origin;
  if (origin !== allowedTestOrigin) {
    outsideOrigins.push(origin);
    throw new Error("external network disabled in bank access test");
  }
  return nativeFetch(input, init);
};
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
const run = new TestRun(admin, "bank-access"),
  stamp = Date.now(),
  pw = "Test-" + crypto.randomUUID();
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
const must = <T>(r: { data: T; error: unknown }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
const client = () =>
  createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
async function user(tag: string) {
  const email = `bank-${tag}-${stamp}@rikaz.test`;
  const cu = await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: tag },
  });
  if (cu.error) throw cu.error;
  run.addUser(cu.data.user!.id);
  const c = client();
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  return { c, id: s.data.user!.id };
}
function iban(n: number, bank = "99") {
  const bban = `${bank}${String(stamp).slice(-13)}${String(n).padStart(5, "0")}`;
  const rearranged = `${bban}281000`;
  let rem = 0;
  for (const d of rearranged) rem = (rem * 10 + Number(d)) % 97;
  return `SA${String(98 - rem).padStart(2, "0")}${bban}`;
}
const orgs: string[] = [];
try {
  const owner = await user("owner"),
    acc = await user("accountant"),
    teacher = await user("teacher"),
    outsider = await user("outsider");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار بنكي ${stamp}`,
      _school_name: "فرع البنات للاختبار",
    }),
    "org",
  ) as string;
  orgs.push(org);
  const org2 = must(
    await outsider.c.rpc("create_organization", {
      _org_name: `اختبار بنكي خارجي ${stamp}`,
      _school_name: "فرع خارجي",
    }),
    "org2",
  ) as string;
  orgs.push(org2);
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "school")!
    .id as string;
  run.addSchool(S);
  const S2 = must(
    await admin.from("schools").insert({ org_id: org, name: "فرع بنكي 2" }).select("id").single(),
    "school2",
  )!.id as string;
  run.addSchool(S2);
  const SX = must(await admin.from("schools").select("id").eq("org_id", org2).single(), "schoolx")!
    .id as string;
  run.addSchool(SX);
  for (const u of [acc, teacher])
    must(
      await admin
        .from("memberships")
        .insert({ user_id: u.id, org_id: org, school_id: S, role: "teacher" }),
      "membership",
    );
  must(
    await owner.c.rpc("perm_apply", {
      _org: org,
      _user: acc.id,
      _changes: {
        overrides: [
          {
            section: "student_finance",
            action: "view",
            effect: "grant",
            scope: "branch",
          },
        ],
      },
      _reason: "اختبار بنكي",
    }),
    "grant",
  );
  const save = (c: unknown, school: string, bank: string, iban: string) =>
    c.rpc("bank_account_save", {
      _p: { school_id: school, bank, iban, beneficiary: "مستفيد تجريبي" },
    });
  const a1 = await save(owner.c, S, "SNB", iban(1, "10")),
    a2 = await save(owner.c, S, "RJHI", iban(2, "80")),
    a3 = await save(owner.c, S2, "SNB", iban(3, "10"));
  check(
    "owner adds SNB + RJHI accounts to one school and an account to a second school",
    !a1.error && !a2.error && !a3.error,
    [a1.error?.message, a2.error?.message, a3.error?.message],
  );
  const mockIban = iban(8);
  const mock = await owner.c.rpc("bank_account_save", {
    _p: {
      school_id: S,
      bank: "MOCK",
      iban: mockIban,
      beneficiary: "حساب محاكاة فرع البنات",
      synthetic: true,
      visible_to_guardian: true,
    },
  });
  const mockRow = mock.data
    ? await admin
        .from("bank_accounts")
        .select("id,is_synthetic,visible_to_guardian")
        .eq("id", mock.data)
        .single()
    : null;
  check(
    "owner creates a synthetic MOCK account for the girls test branch; guardian visibility stays off",
    !mock.error &&
      mockRow?.data?.is_synthetic === true &&
      mockRow.data.visible_to_guardian === false,
    mock.error?.message ?? mockRow?.error?.message ?? mockRow?.data,
  );
  check(
    "accountant cannot create a MOCK account for the girls test branch",
    !!(
      await acc.c.rpc("bank_account_save", {
        _p: {
          school_id: S,
          bank: "MOCK",
          iban: iban(9),
          beneficiary: "محاولة غير مخولة",
          synthetic: true,
        },
      })
    ).error,
  );
  const mockTxns = mock.data
    ? await admin
        .from("bank_transactions")
        .select("id", { count: "exact", head: true })
        .eq("account_id", mock.data)
    : null;
  const mockConnections = await admin
    .from("bank_connections")
    .select("id", { count: "exact", head: true })
    .eq("org_id", org);
  check(
    "MOCK account creation creates no transactions or bank connections",
    !!mock.data &&
      !mockTxns?.error &&
      mockTxns?.count === 0 &&
      !mockConnections.error &&
      mockConnections.count === 0,
    [
      mockTxns?.error?.message,
      mockConnections.error?.message,
      mockTxns?.count,
      mockConnections.count,
    ],
  );
  check(
    "bank access journey makes no external network requests",
    outsideOrigins.length === 0,
    outsideOrigins,
  );
  check(
    "owner cannot save an invalid IBAN",
    !!(await save(owner.c, S, "SNB", "SA0099000000000000009999")).error,
  );
  check(
    "accountant cannot add accounts",
    !!(await save(acc.c, S, "SNB", "SA5599000000000000009003")).error,
  );
  check(
    "outsider owner cannot add accounts to this group",
    !!(await save(outsider.c, S, "SNB", "SA2899000000000000009004")).error,
  );
  const list = await acc.c.rpc("bank_accounts_list", { _school: S });
  check(
    "accountant lists own school accounts, IBAN masked",
    !list.error &&
      list.data.length === 3 &&
      list.data.every((x) => x.iban.includes("*") && !x.iban.includes("0000000000")),
    list.error ?? list.data,
  );
  check(
    "accountant cannot list another branch without permission there",
    !!(await acc.c.rpc("bank_accounts_list", { _school: S2 })).error,
  );
  check(
    "teacher cannot list accounts",
    !!(await teacher.c.rpc("bank_accounts_list", { _school: S })).error,
  );
  check(
    "outsider owner cannot list this group's accounts",
    !!(await outsider.c.rpc("bank_accounts_list", { _school: S })).error,
  );
  const tables = [
    "banks",
    "bank_accounts",
    "bank_connections",
    "bank_transactions",
    "bank_transfer_claims",
    "bank_transaction_matches",
    "bank_receipt_groups",
    "bank_receipt_allocations",
    "bank_collection_links",
    "verified_payer_accounts",
    "bank_reconciliations",
    "bank_events",
  ];
  const direct = await Promise.all(tables.map((t) => owner.c.from(t).select("*").limit(1)));
  check(
    "no direct table read for signed-in users, owner included",
    direct.every((r) => !!r.error),
    direct.map((r, i) => (r.error ? null : tables[i])),
  );
  const w = await owner.c.from("bank_transactions").insert({
    account_id: a1.data,
    org_id: org,
    school_id: S,
    direction: "in",
    amount: 1,
    source: "api",
  });
  check("no direct write to bank transactions", !!w.error);
  check(
    "ingest is service-only",
    !!(
      await owner.c.rpc("_bank_txn_ingest", {
        _account: a1.data,
        _p: { source: "api", bank_txn_id: "X", amount: "1" },
      })
    ).error,
  );
  const anon = client();
  check(
    "signed-out caller reads nothing",
    !!(await anon.rpc("bank_accounts_list", { _school: S })).error &&
      !!(await anon.from("bank_accounts").select("*")).error,
  );
  // ---- phase 03 admin RPCs ----
  const A = { _org: org };
  const err = (r: unknown) => String(r.error?.message ?? "");
  const nb = await owner.c.rpc("bank_bank_save", {
    ...A,
    _p: {
      code: "TST" + String(stamp).slice(-4),
      name_ar: "بنك تجريبي",
      name_en: "Test Bank",
      integrations: ["file"],
    },
  });
  check("owner adds a group bank", !nb.error, nb.error);
  const eb = await owner.c.rpc("bank_bank_save", {
    ...A,
    _p: {
      id: nb.data,
      name_ar: "بنك تجريبي معدل",
      name_en: "Test Bank 2",
      integrations: ["file", "api"],
    },
  });
  const banks = (await owner.c.rpc("bank_banks_list", A)).data as unknown[];
  check(
    "owner edits own bank; global SNB/RJHI listed but not editable",
    !eb.error &&
      banks.some((b) => b.id === nb.data && b.name_ar === "بنك تجريبي معدل") &&
      banks.filter((b) => b.scope === "global" && !b.editable).length >= 2,
    eb.error ?? banks,
  );
  const snb = banks.find((b) => b.code === "SNB");
  const se = err(
    await owner.c.rpc("bank_bank_save", {
      ...A,
      _p: { id: snb.id, name_ar: "x", name_en: "x" },
    }),
  );
  check("owner cannot edit the platform-wide SNB bank", se === "not allowed", se);
  const a4 = await owner.c.rpc("bank_account_save", {
    _p: {
      school_id: S2,
      bank: nb.data,
      iban: iban(4),
      beneficiary: "مستفيد",
      account_number: "55443322110",
      notes: "ملاحظة",
    },
  });
  const all = (await owner.c.rpc("bank_admin_accounts", { ...A, _f: {} })).data as unknown[];
  const r4 = all.find((x) => x.id === a4.data);
  check(
    "account number shown masked to owner, IBAN full, notes kept",
    !a4.error &&
      r4?.account_number === "5544***2110" &&
      r4?.iban === iban(4) &&
      r4?.notes === "ملاحظة",
    a4.error ?? r4,
  );
  const ed = await owner.c.rpc("bank_account_save", {
    _p: {
      id: a4.data,
      school_id: S2,
      beneficiary: "مستفيد معدل",
      visible_to_guardian: true,
    },
  });
  check(
    "owner edits account",
    !ed.error &&
      ((await owner.c.rpc("bank_admin_accounts", { ...A, _f: { q: "معدل" } })).data as unknown[])
        .length === 1,
    ed.error,
  );
  check(
    "account cannot move to another school",
    err(
      await owner.c.rpc("bank_account_save", {
        _p: { id: a4.data, school_id: S, beneficiary: "x" },
      }),
    ) === "bank: account not found in this school",
  );
  const de1 = err(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S2,
        bank: "SNB",
        iban: iban(1, "10"),
        beneficiary: "مكرر",
      },
    }),
  );
  check(
    "duplicate IBAN refused with reason",
    /bank_accounts_(iban_uq|bank_id_iban_key)|iban already approved for another school/.test(de1),
    de1,
  );
  check(
    "invalid IBAN refused with reason",
    err(
      await owner.c.rpc("bank_account_save", {
        _p: {
          school_id: S2,
          bank: "SNB",
          iban: "SA0099000000000000009999",
          beneficiary: "x",
        },
      }),
    ) === "bank: invalid IBAN",
  );
  const ov = (await owner.c.rpc("bank_overview", { ...A, _f: {} })).data;
  const ovS = (await owner.c.rpc("bank_overview", { ...A, _f: { school: S } })).data;
  check(
    "overview counts match real rows (5 accounts, 2 schools; girls test branch = 3)",
    ov.accounts === 5 &&
      ov.schools === 2 &&
      ov.active === 5 &&
      ov.pending === 5 &&
      ovS.accounts === 3,
    { ov, ovS },
  );
  await owner.c.rpc("bank_account_set_active", {
    _id: a4.data,
    _active: false,
  });
  const ovI = (await owner.c.rpc("bank_overview", { ...A, _f: { status: "inactive" } })).data;
  check(
    "deactivate account reflected in overview filter",
    ovI.accounts === 1 && ovI.inactive === 1,
    ovI,
  );
  check(
    "bank linked to an account cannot be deleted",
    err(await owner.c.rpc("bank_bank_delete", { ...A, _id: nb.data })) ===
      "bank: bank has linked accounts or connections",
  );
  check(
    "filters: by bank and search",
    (
      (
        await owner.c.rpc("bank_admin_accounts", {
          ...A,
          _f: { bank: nb.data },
        })
      ).data as unknown[]
    ).length === 1 &&
      (
        (
          await owner.c.rpc("bank_admin_accounts", {
            ...A,
            _f: { q: iban(2).slice(-4) },
          })
        ).data as unknown[]
      ).length === 1,
  );
  const cs = await owner.c.rpc("bank_connection_save", {
    ...A,
    _p: {
      bank_id: snb.id,
      name: "اتصال الأهلي",
      kind: "api",
      accounts: [a1.data],
    },
  });
  const cl = (await owner.c.rpc("bank_connections_list", A)).data?.connections as unknown[];
  check(
    "owner saves a connection: disabled, awaiting bank, secrets shown as not set only",
    !cs.error &&
      cl.length === 1 &&
      cl[0].status === "awaiting_bank" &&
      cl[0].enabled === false &&
      cl[0].secrets.length === 0 &&
      !JSON.stringify(cl).match(/secret_ref|client_id_ref|vault_id|decrypted/),
    cs.error ?? cl,
  );
  check(
    "production connection refused",
    /production connections/.test(
      err(
        await owner.c.rpc("bank_connection_save", {
          ...A,
          _p: { bank_id: snb.id, name: "إنتاج", environment: "production" },
        }),
      ),
    ),
  );
  check(
    "connection cannot link another bank's account",
    /another bank or group/.test(
      err(
        await owner.c.rpc("bank_connection_save", {
          ...A,
          _p: { bank_id: snb.id, name: "خطأ", accounts: [a2.data] },
        }),
      ),
    ),
  );
  must(
    await admin.from("fin_branch_pay").upsert({
      school_id: S,
      org_id: org,
      banks: [
        { bank: "مصرف الراجحي", holder: "مدرسة تجريبية", iban: iban(5, "80") },
        { bank: "بنك غير معروف", holder: "", iban: "" },
      ],
      links: [],
    }),
    "legacy",
  );
  const pv = (await owner.c.rpc("bank_legacy_preview", A)).data as unknown[];
  check(
    "legacy preview: ready row guessed RJHI, incomplete row flagged",
    pv.length === 2 &&
      pv[0].status === "ready" &&
      pv[0].bank_guess &&
      pv[1].status === "incomplete",
    pv,
  );
  const m1 = (
    await owner.c.rpc("bank_legacy_migrate", {
      ...A,
      _items: [{ school_id: S, index: 0, bank_id: pv[0].bank_guess }],
    })
  ).data;
  const m2 = (
    await owner.c.rpc("bank_legacy_migrate", {
      ...A,
      _items: [{ school_id: S, index: 0, bank_id: pv[0].bank_guess }],
    })
  ).data;
  const legacyRow = must(
    await admin.from("fin_branch_pay").select("banks").eq("school_id", S).single(),
    "legacy row",
  );
  check(
    "legacy migrate once, second run skipped, old text untouched",
    m1?.migrated === 1 &&
      m2?.migrated === 0 &&
      m2?.skipped === 1 &&
      legacyRow.banks.length === 2 &&
      ((await owner.c.rpc("bank_legacy_preview", A)).data as unknown[])[0].status === "migrated",
    { m1, m2 },
  );
  const au = (await owner.c.rpc("bank_audit_list", { ...A, _f: {} })).data as unknown[];
  check(
    "audit lists changes with actor, masked IBAN, no account number",
    au.length >= 8 &&
      au.some((e) => e.action === "account_save" && e.actor) &&
      au.some((e) => e.action === "legacy_migrate") &&
      !JSON.stringify(au).includes("55443322110") &&
      !JSON.stringify(au).includes(iban(4)) &&
      !JSON.stringify(au).includes(iban(5)),
    au.slice(0, 3),
  );
  check(
    "audit filter by action",
    (
      (
        await owner.c.rpc("bank_audit_list", {
          ...A,
          _f: { action: "connection_save" },
        })
      ).data as unknown[]
    ).every((e) => e.action === "connection_save"),
  );
  check(
    "sync log empty without fake rows",
    ((await owner.c.rpc("bank_sync_log", A)).data as unknown[]).length === 0,
  );
  const adminRpcs = [
    ["bank_overview", { ...A, _f: {} }],
    ["bank_banks_list", A],
    ["bank_admin_accounts", { ...A, _f: {} }],
    ["bank_connections_list", A],
    ["bank_sync_log", A],
    ["bank_audit_list", { ...A, _f: {} }],
    ["bank_legacy_preview", A],
    ["bank_bank_save", { ...A, _p: { code: "ZZ", name_ar: "x", name_en: "x" } }],
    ["bank_account_set_active", { _id: a1.data, _active: false }],
    ["bank_account_delete", { _id: a1.data }],
    ["bank_connection_save", { ...A, _p: { bank_id: snb.id, name: "xx" } }],
    ["bank_legacy_migrate", { ...A, _items: [] }],
  ] as const;
  for (const [who, c] of [
    ["accountant", acc.c],
    ["teacher", teacher.c],
    ["outsider owner", outsider.c],
    ["signed-out", anon],
  ] as const) {
    const rs = await Promise.all(adminRpcs.map(([f, a]) => c.rpc(f, a)));
    check(
      `${who} refused on every admin RPC`,
      rs.every((r) => !!r.error),
      rs.map((r, i) => (r.error ? null : adminRpcs[i][0])),
    );
  }
  check(
    "accountant still cannot edit an account",
    err(
      await acc.c.rpc("bank_account_save", {
        _p: { id: a1.data, school_id: S, beneficiary: "x" },
      }),
    ) === "not allowed",
  );
  const ue = await owner.c.from("bank_events").update({ action: "x" }).eq("org_id", org);
  const de = await owner.c.from("bank_events").delete().eq("org_id", org);
  check("audit log: no update/delete from the app (owner included)", !!ue.error && !!de.error);
  const sd = await admin.from("bank_events").update({ action: "x" }).eq("org_id", org).select("id");
  const sdd = await admin.from("bank_events").delete().eq("org_id", org).select("id");
  check(
    "audit log: refused even for the backend service role",
    /append-only/.test(String(sd.error?.message)) && /append-only/.test(String(sdd.error?.message)),
    [sd.error?.message, sdd.error?.message],
  );
  check(
    "guardian bank display source unchanged (fin_pay_get still reads text data)",
    !(await owner.c.rpc("fin_pay_get", { _school: S })).error,
  );
  // cleanup through app RPCs (audit stays sealed)
  for (const c of cl) await admin.from("bank_connections").delete().eq("id", c.id);
  for (const r of (await owner.c.rpc("bank_admin_accounts", { ...A, _f: {} })).data as unknown[]) {
    const d = await owner.c.rpc("bank_account_delete", { _id: r.id });
    if (d.error) console.log("cleanup account", d.error.message);
  }
  const bd = await owner.c.rpc("bank_bank_delete", { ...A, _id: nb.data });
  if (bd.error) console.log("cleanup bank", bd.error.message);
  await admin.from("fin_branch_pay").delete().eq("school_id", S);
  console.log(`\n${ok} passed, ${bad} failed`);
} finally {
  const del = await admin.from("bank_accounts").delete().in("org_id", orgs);
  if (del.error) console.log("cleanup bank_accounts:", del.error.message);
  for (const o of orgs) await run.purgeOrg(o).catch((e) => console.log("purge", o, e.message));
  for (const u of run.users) await admin.auth.admin.deleteUser(u).catch(() => undefined);
}
if (bad) process.exitCode = 1;
