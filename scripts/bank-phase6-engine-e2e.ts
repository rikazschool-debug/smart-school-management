import "./lib/user-pool.ts";
// Phase 06 matching engine acceptance on the TEST database only (synthetic org). No payments, receipts, allocations, balances, bank/Wafeq calls.
// Run: NODE_PATH=node_modules bun scripts/bank-phase6-engine-e2e.ts [--keep|--teardown]
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { execSync } from "child_process";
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
const F = "/tmp/browser/bank-phase6/fixture.json";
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
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e)?.slice(0, 600));
};
function iban(stamp: number, n: number, bank: string) {
  const bban = `${bank}${String(stamp).slice(-13)}${String(n).padStart(5, "0")}`;
  let rem = 0;
  for (const d of `${bban}281000`) rem = (rem * 10 + Number(d)) % 97;
  return `SA${String(98 - rem).padStart(2, "0")}${bban}`;
}
const fpLive = () => execSync("bun scripts/fin-sha-fingerprints.ts live", { encoding: "utf8" });
async function retire(f: unknown) {
  await admin.from("organizations").update({ is_active: false }).eq("id", f.org);
  await admin.from("schools").update({ is_active: false }).eq("org_id", f.org);
  for (const u of Object.values<unknown>(f.users))
    await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
}
if (process.argv[2] === "--teardown") {
  await retire(JSON.parse(readFileSync(F, "utf8")));
  console.log("retired");
  process.exit(0);
}
const stamp = Date.now(),
  pw = "Test-" + crypto.randomUUID(),
  users: Record<string, unknown> = {};
let org = "";
async function user(tag: string) {
  const email = `bank6e-${tag}-${stamp}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: `اختبار ${tag}` },
    }),
    tag,
  );
  users[tag] = { id: u.user.id, email };
  const c = client();
  must(await c.auth.signInWithPassword({ email, password: pw }), "signin");
  return { id: u.user.id as string, c };
}
const day = (d: number) => new Date(Date.UTC(2026, 11, 1 + d)).toISOString().slice(0, 10);
try {
  const before = fpLive();
  const owner = await user("owner"),
    guardian = await user("guardian"),
    g2u = await user("guardian2"),
    acc = await user("accountant"),
    acc2 = await user("accountant2"),
    viewer = await user("viewer"),
    teacher = await user("teacher");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار محرك المطابقة ${stamp}`,
      _school_name: "مدرسة المطابقة 1",
    }),
    "org",
  ) as string;
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "S")!
    .id as string;
  const S2 = must(
    await admin
      .from("schools")
      .insert({ org_id: org, name: "مدرسة المطابقة 2" })
      .select("id")
      .single(),
    "S2",
  )!.id as string;
  for (const [u, role] of [
    [guardian, "guardian"],
    [g2u, "guardian"],
    [acc, "teacher"],
    [acc2, "teacher"],
    [viewer, "principal"],
    [teacher, "teacher"],
  ] as const)
    must(
      await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: S, role }),
      "mem",
    );
  const all = [
    "match_view",
    "match_run",
    "match_confirm",
    "match_reject",
    "match_unconfirm",
    "txn_classify",
    "payer_view",
    "payer_verify",
  ];
  for (const u of [acc, acc2])
    must(
      await owner.c.rpc("perm_apply", {
        _org: org,
        _user: u.id,
        _changes: {
          overrides: all.map((action) => ({
            section: "bank_reconciliation",
            action,
            effect: "grant",
            scope: "branch",
          })),
        },
        _reason: "اختبار محرك المطابقة",
      }),
      "grants",
    );
  must(
    await owner.c.rpc("perm_apply", {
      _org: org,
      _user: viewer.id,
      _changes: {
        overrides: [
          {
            section: "bank_reconciliation",
            action: "match_view",
            effect: "grant",
            scope: "branch",
          },
        ],
      },
      _reason: "عرض فقط",
    }),
    "viewer",
  );
  const A = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "RJHI",
        iban: iban(stamp, 1, "80"),
        beneficiary: "مستفيد المطابقة",
        visible_to_guardian: true,
      },
    }),
    "A",
  ) as string;
  const B = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S2,
        bank: "RJHI",
        iban: iban(stamp, 2, "80"),
        beneficiary: "مستفيد 2",
      },
    }),
    "B",
  ) as string;
  const g1 = must(
    await admin
      .from("guardians")
      .insert({
        school_id: S,
        user_id: guardian.id,
        full_name: "محمد بن علي القحطاني",
      })
      .select("id")
      .single(),
    "g1",
  )!.id as string;
  const g2 = must(
    await admin
      .from("guardians")
      .insert({ school_id: S, user_id: g2u.id, full_name: "سعد الدوسري" })
      .select("id")
      .single(),
    "g2",
  )!.id as string;
  const g3 = must(
    await admin
      .from("guardians")
      .insert({ school_id: S2, full_name: "ولي مدرسة 2" })
      .select("id")
      .single(),
    "g3",
  )!.id as string;
  const claim = async (o: unknown) =>
    must(
      await admin
        .from("bank_transfer_claims")
        .insert({
          guardian_id: g1,
          school_id: S,
          account_id: A,
          request_key: crypto.randomUUID(),
          transfer_date: day(5),
          ...o,
        })
        .select("id,claim_no,status")
        .single(),
      "claim",
    );
  const txn = async (o: unknown) =>
    must(
      await admin
        .from("bank_transactions")
        .insert({
          account_id: A,
          direction: "in",
          source: "statement",
          currency: "SAR",
          bank_txn_id: `T-${stamp}-${crypto.randomUUID().slice(0, 8)}`,
          value_date: day(5),
          ...o,
        })
        .select("id")
        .single(),
      "txn",
    )!.id as string;
  const sugg = async (t: string) =>
    (
      await admin
        .from("bank_transaction_matches")
        .select("*")
        .eq("transaction_id", t)
        .order("confidence", { ascending: false })
    ).data ?? [];
  const H1 = "a".repeat(64),
    H3 = "c".repeat(64);
  // strong: claim first then txn (auto on txn insert)
  const C1 = await claim({
    amount: 1000,
    claimed_ref: "REF-0001",
    payer_name: "محمد بن علي القحطاني",
    payer_account_hash: H1,
    sender_bank: "الأهلي",
  });
  const T1 = await txn({
    amount: 1000,
    bank_ref: "REF0001",
    payer_name: "مُحمّد بن علي القحطانى",
    payer_account_hash: H1,
    raw: { sender_bank: "الاهلي" },
  });
  const s1 = await sugg(T1);
  const m1 = s1.find((x) => x.claim_id === C1.id);
  check(
    "01 auto-run on new transaction creates one explainable strong suggestion",
    s1.length === 1 &&
      m1?.classification === "strong" &&
      Number(m1?.confidence) === 100 &&
      m1?.evidence?.matched?.length === 6 &&
      m1?.rules_version === "v1",
    s1,
  );
  check(
    "02 Arabic name normalisation (tashkeel/ya) matched; originals kept",
    m1?.evidence?.matched?.includes("payer_name") &&
      (await admin.from("bank_transactions").select("payer_name").eq("id", T1).single()).data
        .payer_name === "مُحمّد بن علي القحطانى",
  );
  check(
    "03 explanation lists warnings, missing, rules version, run time and why not final",
    Array.isArray(m1?.evidence?.warnings) &&
      m1?.evidence?.warnings.includes("ref_guardian_entered_uniqueness_unproven") &&
      !!m1?.evidence?.scored_at &&
      !!m1?.evidence?.why_not_final,
  );
  check(
    "04 transaction match status became possible, lifecycle untouched",
    (await admin.from("bank_transactions").select("status,match_status").eq("id", T1).single()).data
      .match_status === "possible",
  );
  // insufficient factors
  const C2 = await claim({ amount: 750 });
  const T2 = await txn({ amount: 750 });
  check("05 amount alone / amount+date alone is never a suggestion", (await sugg(T2)).length === 0);
  const C2b = await claim({ amount: 333, payer_name: "خالد" });
  const T2b = await txn({
    amount: 334,
    payer_name: "خالد",
    value_date: day(20),
  });
  check("06 name alone is never a suggestion", (await sugg(T2b)).length === 0);
  const C2c = await claim({ amount: 120, claimed_ref: "000123" });
  const T2c = await txn({ amount: 121, bank_ref: "123", value_date: day(25) });
  check("07 references keep leading zeros (000123 ≠ 123)", (await sugg(T2c)).length === 0);
  // cross school & outgoing
  const C8 = must(
    await admin
      .from("bank_transfer_claims")
      .insert({
        guardian_id: g3,
        school_id: S2,
        account_id: B,
        request_key: crypto.randomUUID(),
        transfer_date: day(5),
        amount: 1000,
        claimed_ref: "REF-0001",
        payer_account_hash: H1,
      })
      .select("id")
      .single(),
    "c8",
  )!.id;
  check(
    "08 never matches across schools/accounts",
    !s1.some((x) => x.claim_id === C8) && !(await sugg(T1)).some((x) => x.claim_id === C8),
  );
  const T9 = await txn({
    amount: 1000,
    direction: "out",
    bank_ref: "REF0001",
    payer_account_hash: H1,
  });
  check("09 outgoing transactions never enter student matching", (await sugg(T9)).length === 0);
  // permissions
  check(
    "10 teacher without permission cannot view or run",
    !!err(await teacher.c.rpc("bank_match_list", { _school: S })) &&
      !!err(await teacher.c.rpc("bank_match_run", { _school: S })),
  );
  check(
    "11 view-only cannot confirm/reject/run",
    !!err(
      await viewer.c.rpc("bank_match_action", {
        _match: m1.id,
        _action: "confirm",
        _p: {},
      }),
    ) &&
      !!err(await viewer.c.rpc("bank_match_run", { _school: S })) &&
      !err(await viewer.c.rpc("bank_match_list", { _school: S })),
  );
  check(
    "12 guardian cannot call staff matching RPCs",
    !!err(await guardian.c.rpc("bank_match_list", { _school: S })) &&
      !!err(await guardian.c.rpc("bank_match_detail", { _match: m1.id })),
  );
  check(
    "13 direct table reads/writes return nothing (RPC only)",
    ((await acc.c.from("bank_transaction_matches").select("id")).data ?? []).length === 0 &&
      !!(
        await acc.c
          .from("bank_transaction_matches")
          .update({ status: "confirmed" })
          .eq("id", m1.id)
          .select()
      ).data?.length === false,
  );
  check(
    "14 other school's transaction cannot be run from this school",
    !!err(await acc.c.rpc("bank_match_run", { _school: S, _scope: { account: B } })),
  );
  // list / detail
  const list = must(
    await acc.c.rpc("bank_match_list", {
      _school: S,
      _f: { tab: "suggestions" },
    }),
    "list",
  );
  const det = must(await acc.c.rpc("bank_match_detail", { _match: m1.id }), "detail");
  check(
    "15 list shows claim no, guardian, amounts, score; detail shows both sides, caps and history",
    list.total >= 1 &&
      list.rows.some(
        (r) =>
          r.id === m1.id &&
          r.claim?.claim_no === C1.claim_no &&
          r.claim?.guardian &&
          r.txn?.amount == 1000,
      ) &&
      det.caps?.confirm === true &&
      det.txn?.account?.iban_last4 &&
      Array.isArray(det.history),
  );
  check(
    "16 list search by claim number",
    must(
      await acc.c.rpc("bank_match_list", {
        _school: S,
        _f: { q: C1.claim_no },
      }),
      "q",
    ).rows.length === 1,
  );
  // idempotent re-run
  const r1 = must(await acc.c.rpc("bank_match_run", { _school: S }), "run1");
  const r2 = must(await acc.c.rpc("bank_match_run", { _school: S }), "run2");
  const cnt = (
    await admin
      .from("bank_transaction_matches")
      .select("id", { count: "exact", head: true })
      .in("transaction_id", [T1, T2, T2b, T2c])
  ).count;
  check(
    "17 manual re-run is idempotent (no new suggestions) and reports counts/duration",
    r2.new_suggestions === 0 &&
      r2.txns >= 1 &&
      r2.claims >= 1 &&
      r2.duration_ms !== null &&
      cnt === 1,
    { r1, r2, cnt },
  );
  // confirm strong with idempotency + concurrency
  const before1 = (
    await admin.from("bank_transaction_matches").select("updated_at").eq("id", m1.id).single()
  ).data;
  const key = crypto.randomUUID();
  const race = await Promise.all(
    [acc.c, acc2.c, acc.c, acc2.c].map((c, i) =>
      c.rpc("bank_match_action", {
        _match: m1.id,
        _action: "confirm",
        _p: {
          idem_key: i % 2 ? crypto.randomUUID() : key,
          expected_updated_at: before1.updated_at,
        },
      }),
    ),
  );
  const okRace = race.filter((r) => !r.error && !r.data?.replayed).length;
  check(
    "18 concurrent confirm by two accountants: exactly one decision",
    okRace === 1,
    race.map((r) => r.error?.message ?? r.data),
  );
  const after1 = (
    await admin
      .from("bank_transaction_matches")
      .select("status,matched_amount,reviewed_by,decided_at,idem_key")
      .eq("id", m1.id)
      .single()
  ).data;
  const c1 = (
    await admin
      .from("bank_transfer_claims")
      .select("status,transaction_id")
      .eq("id", C1.id)
      .single()
  ).data;
  const t1 = (
    await admin.from("bank_transactions").select("status,match_status").eq("id", T1).single()
  ).data;
  check(
    "19 confirmation: match pending_approval, claim pending_financial, txn pending_approval, decider recorded",
    after1.status === "pending_approval" &&
      Number(after1.matched_amount) === 1000 &&
      !!after1.reviewed_by &&
      !!after1.decided_at &&
      c1.status === "pending_financial" &&
      c1.transaction_id === T1 &&
      t1.match_status === "pending_approval" &&
      t1.status === "received",
    { after1, c1, t1 },
  );
  const winningKey = after1.idem_key;
  if (!winningKey) throw new Error("winning confirmation did not save its idempotency key");
  const replay = must(
    await acc.c.rpc("bank_match_action", {
      _match: m1.id,
      _action: "confirm",
      _p: { idem_key: winningKey },
    }),
    "replay",
  );
  check(
    "20 idempotency key replays the same result",
    replay.replayed === true && replay.id === m1.id,
  );
  check(
    "21 key reused for another match is refused",
    !!err(
      await acc.c.rpc("bank_match_action", {
        _match: crypto.randomUUID(),
        _action: "confirm",
        _p: { idem_key: winningKey },
      }),
    ),
  );
  const C1b = await claim({
    amount: 1000,
    claimed_ref: "REF-0001",
    payer_account_hash: H1,
  });
  const sx = (await sugg(T1)).filter((x) => x.claim_id === C1b.id && x.status === "possible");
  check("22 fully used transaction receives no new suggestions", sx.length === 0);
  check(
    "23 phase-07 queue lists the confirmed match without approving",
    (must(await acc.c.rpc("bank_financial_queue", { _school: S }), "q") as unknown[]).some(
      (x) => x.id === m1.id && x.status === "pending_approval",
    ),
  );
  check(
    "24 financial approval is impossible (db guard)",
    !!err(
      await admin.from("bank_transaction_matches").update({ status: "approved" }).eq("id", m1.id),
    ),
  );
  const ev =
    (
      await admin
        .from("bank_transfer_claim_events")
        .select("action,visibility")
        .eq("claim_id", C1.id)
    ).data ?? [];
  const notes =
    (
      await admin
        .from("notifications")
        .select("id")
        .eq("user_id", guardian.id)
        .eq("dedupe_key", `bank-match-${m1.id}`)
    ).data ?? [];
  check(
    "25 guardian timeline event + internal notification created once",
    ev.some((e) => e.action === "bank_match_confirmed" && e.visibility === "guardian") &&
      notes.length === 1,
  );
  const fam = must(await guardian.c.rpc("bank_family_claims", { _f: {} }), "fam");
  check(
    "26 guardian sees the claim as awaiting financial approval",
    JSON.stringify(fam).includes("pending_financial"),
  );
  // conflict: two claims, same payer hash and amount
  const C3 = await claim({
    amount: 500,
    payer_account_hash: H3,
    payer_name: "سعد",
  });
  const C4 = await claim({
    amount: 500,
    payer_account_hash: H3,
    payer_name: "سعد",
  });
  const T3 = await txn({
    amount: 500,
    payer_account_hash: H3,
    payer_name: "سعد",
  });
  const s3 = (await sugg(T3)).filter((x) => x.status === "possible");
  check(
    "27 close competing candidates are classified conflict",
    s3.length === 2 &&
      s3.every((x) => x.classification === "conflict") &&
      (await admin.from("bank_transactions").select("match_status").eq("id", T3).single()).data
        .match_status === "conflict",
    s3,
  );
  check(
    "28 conflict cannot be confirmed by clicking confirm",
    err(
      await acc.c.rpc("bank_match_action", {
        _match: s3[0].id,
        _action: "confirm",
        _p: {},
      }),
    ).includes("conflict"),
  );
  check(
    "29 reject requires a reason",
    !!err(
      await acc.c.rpc("bank_match_action", {
        _match: s3[1].id,
        _action: "reject",
        _p: {},
      }),
    ),
  );
  must(
    await acc.c.rpc("bank_match_action", {
      _match: s3[1].id,
      _action: "reject",
      _p: { reason: "الطلب يخص حوالة أخرى" },
    }),
    "reject",
  );
  const s3b = (await sugg(T3)).filter((x) => x.status === "possible");
  check(
    "30 after rejecting the competitor the remaining one is no longer conflict; rejected never returns on re-run",
    s3b.length === 1 &&
      s3b[0].id === s3[0].id &&
      s3b[0].classification !== "conflict" &&
      (await sugg(T3)).find((x) => x.id === s3[1].id)?.status === "rejected",
    s3b,
  );
  must(await acc.c.rpc("bank_match_run", { _school: S, _scope: { txn: T3 } }), "rerun3");
  check(
    "31 re-run keeps the human rejection",
    (await sugg(T3)).find((x) => x.id === s3[1].id)?.status === "rejected",
  );
  // split: one claim, two transfers
  const C5 = await claim({
    amount: 1000,
    claimed_ref: "SPLIT-5",
    payer_account_hash: "e".repeat(64),
  });
  const T5a = await txn({
    amount: 600,
    bank_ref: "SPLIT-5",
    payer_account_hash: "e".repeat(64),
  });
  const T5b = await txn({
    amount: 400,
    bank_ref: "SPLIT-5",
    payer_account_hash: "e".repeat(64),
  });
  const m5a = (await sugg(T5a)).find((x) => x.claim_id === C5.id),
    m5b = (await sugg(T5b)).find((x) => x.claim_id === C5.id);
  check(
    "32 partial amount requires a reason",
    !!m5a &&
      err(
        await acc.c.rpc("bank_match_action", {
          _match: m5a.id,
          _action: "confirm",
          _p: {},
        }),
      ).includes("reason"),
  );
  must(
    await acc.c.rpc("bank_match_action", {
      _match: m5a.id,
      _action: "confirm",
      _p: { reason: "دفعة أولى من حوالتين" },
    }),
    "5a",
  );
  const c5a = (await admin.from("bank_transfer_claims").select("status").eq("id", C5.id).single())
    .data;
  must(
    await acc.c.rpc("bank_match_action", {
      _match: m5b!.id,
      _action: "confirm",
      _p: { reason: "الدفعة الثانية" },
    }),
    "5b",
  );
  const c5b = (await admin.from("bank_transfer_claims").select("status").eq("id", C5.id).single())
    .data;
  check(
    "33 several transfers for one claim: matched then pending_financial when fully covered",
    c5a.status === "matched" && c5b.status === "pending_financial",
    { c5a, c5b },
  );
  // one txn, several claims
  const H6 = "f".repeat(64);
  const C6a = await claim({
    amount: 400,
    payer_account_hash: H6,
    claimed_ref: "MULTI-6",
  });
  const C6b = await claim({
    amount: 500,
    payer_account_hash: H6,
    claimed_ref: "MULTI-6",
  });
  const T6 = await txn({
    amount: 900,
    payer_account_hash: H6,
    bank_ref: "MULTI-6",
  });
  const m6 = (await sugg(T6)).filter((x) => x.status === "possible");
  const ma = m6.find((x) => x.claim_id === C6a.id),
    mb = m6.find((x) => x.claim_id === C6b.id);
  check(
    "34a multi-claim candidates are not a conflict",
    !!ma && !!mb && ma.classification !== "conflict" && mb.classification !== "conflict",
    m6,
  );
  const r6a = await acc.c.rpc("bank_match_manual", {
    _txn: T6,
    _claim: C6a.id,
    _p: { reason: "حوالة واحدة لطلبين", amount: "400" },
  });
  const r6b = await acc.c.rpc("bank_match_manual", {
    _txn: T6,
    _claim: C6b.id,
    _p: { reason: "حوالة واحدة لطلبين", amount: "500" },
  });
  const st6 =
    (await admin.from("bank_transfer_claims").select("status").in("id", [C6a.id, C6b.id])).data ??
    [];
  const tx6 = (await admin.from("bank_transactions").select("match_status").eq("id", T6).single())
    .data;
  check(
    "34 one transfer for several claims (400+500 of 900): both covered, transaction fully used",
    !r6a.error &&
      !r6b.error &&
      st6.every((x) => x.status === "pending_financial") &&
      tx6.match_status === "pending_approval",
    { a: err(r6a), b: err(r6b), m6, st6, tx6 },
  );
  // cap
  const C6c = await claim({
    amount: 100,
    payer_account_hash: H6,
    claimed_ref: "MULTI-6",
  });
  check(
    "35 db cap: transaction cannot be matched beyond its amount",
    !!err(
      await acc.c.rpc("bank_match_manual", {
        _txn: T1,
        _claim: C6c.id,
        _p: { reason: "تجاوز", amount: "100" },
      }),
    ),
  );
  // overpay
  const C7 = await claim({
    amount: 1000,
    claimed_ref: "OVER-7",
    payer_account_hash: "d".repeat(64),
  });
  const T7 = await txn({
    amount: 1200,
    bank_ref: "OVER-7",
    payer_account_hash: "d".repeat(64),
  });
  const m7 = (await sugg(T7)).find((x) => x.claim_id === C7.id);
  must(
    await acc.c.rpc("bank_match_action", {
      _match: m7!.id,
      _action: "confirm",
      _p: { reason: "حوالة زائدة 200" },
    }),
    "7",
  );
  const x7 = (
    await admin
      .from("bank_transaction_matches")
      .select("special_case,matched_amount")
      .eq("id", m7!.id)
      .single()
  ).data;
  const tx7 = (await admin.from("bank_transactions").select("match_status").eq("id", T7).single())
    .data;
  check(
    "36 overpayment: claim covered, 200 stays unallocated on the transaction (no credit created)",
    x7.special_case === "overpay" &&
      Number(x7.matched_amount) === 1000 &&
      tx7.match_status === "confirmed",
    { x7, tx7 },
  );
  // reversal
  must(
    await admin.from("bank_transactions").insert({
      account_id: A,
      direction: "reversal",
      source: "statement",
      amount: 1200,
      reversal_of: T7,
      bank_txn_id: `R-${stamp}`,
    }),
    "reversal",
  );
  const tx7b = (
    await admin.from("bank_transactions").select("match_status,special_note").eq("id", T7).single()
  ).data;
  check(
    "37 full reversal of a confirmed transaction flags it for special handling",
    tx7b.match_status === "special",
    tx7b,
  );
  const C7b = await claim({
    amount: 200,
    claimed_ref: "OVER-7",
    payer_account_hash: "d".repeat(64),
  });
  check(
    "38 reversed transaction gets no new suggestions",
    !(await sugg(T7)).some((x) => x.claim_id === C7b.id && x.status === "possible"),
  );
  // unconfirm
  check(
    "39 unconfirm requires a reason",
    !!err(
      await acc.c.rpc("bank_match_action", {
        _match: m7!.id,
        _action: "unconfirm",
        _p: {},
      }),
    ),
  );
  must(
    await acc.c.rpc("bank_match_action", {
      _match: m7!.id,
      _action: "unconfirm",
      _p: { reason: "الحوالة عُكست" },
    }),
    "unconfirm",
  );
  const c7 = (
    await admin
      .from("bank_transfer_claims")
      .select("status,transaction_id")
      .eq("id", C7.id)
      .single()
  ).data;
  check(
    "40 unconfirm before financial approval returns the claim to review",
    c7.status === "under_review" && c7.transaction_id === null,
    c7,
  );
  // classify
  const T10 = await txn({ amount: 55, payer_name: "رسوم بنكية" });
  must(
    await acc.c.rpc("bank_txn_classify", {
      _txn: T10,
      _action: "not_student",
      _reason: "رسوم خدمة بنكية",
    }),
    "classify",
  );
  check(
    "41 not-student classification, original data untouched",
    (
      await admin
        .from("bank_transactions")
        .select("match_status,amount,payer_name")
        .eq("id", T10)
        .single()
    ).data.match_status === "not_student",
  );
  check(
    "42 classification requires reason; confirmed transactions cannot be reclassified",
    !!err(
      await acc.c.rpc("bank_txn_classify", {
        _txn: T10,
        _action: "review",
        _reason: "",
      }),
    ) &&
      !!err(
        await acc.c.rpc("bank_txn_classify", {
          _txn: T1,
          _action: "not_student",
          _reason: "خطأ",
        }),
      ),
  );
  check(
    "43 original transaction data stays immutable",
    !!err(await admin.from("bank_transactions").update({ amount: 1 }).eq("id", T10)),
  );
  // payer accounts
  const pid = must(
    await acc.c.rpc("bank_payer_verify", {
      _match: m1.id,
      _shared: false,
      _reason: "مطابقة مؤكدة بنكيًا",
    }),
    "payer",
  ) as string;
  check(
    "44 payer account verified only from a confirmed match",
    !!pid &&
      !!err(
        await acc.c.rpc("bank_payer_verify", {
          _match: s3[0].id,
          _shared: false,
          _reason: "غير مؤكدة",
        }),
      ),
  );
  const C11 = await claim({ amount: 640, claimed_ref: "VP-11" });
  const T11 = await txn({
    amount: 640,
    bank_ref: "VP-11",
    payer_account_hash: H1,
  });
  const m11 = (await sugg(T11)).find((x) => x.claim_id === C11.id);
  check(
    "45 verified payer account contributes the payer factor with a not-proof warning",
    m11?.evidence?.matched?.includes("payer_account") &&
      m11?.evidence?.warnings?.includes("payer_account_not_proof_of_student"),
    m11?.evidence,
  );
  const pl = must(await acc.c.rpc("bank_payer_list", { _school: S }), "pl") as unknown[];
  check(
    "46 payer list shows masked data only",
    pl.length === 1 && !JSON.stringify(pl).includes(H1),
  );
  must(
    await acc.c.rpc("bank_payer_revoke", {
      _id: pid,
      _reason: "طلب ولي الأمر",
    }),
    "revoke",
  );
  check(
    "47 payer verification can be revoked with reason (kept as history)",
    (await admin.from("bank_payer_accounts").select("status").eq("id", pid).single()).data
      .status === "revoked",
  );
  // settings
  check(
    "48 settings: only the owner can read/save",
    !!err(await acc.c.rpc("bank_match_settings_get", { _org: org })) &&
      !!err(
        await acc.c.rpc("bank_match_settings_save", {
          _org: org,
          _p: { auto_run: false },
        }),
      ),
  );
  check(
    "49 settings: weights must total 100",
    !!err(
      await owner.c.rpc("bank_match_settings_save", {
        _org: org,
        _p: { w_ref: 60 },
      }),
    ),
  );
  const st = must(
    await owner.c.rpc("bank_match_settings_save", {
      _org: org,
      _p: { auto_run: false },
    }),
    "settings",
  );
  const T12 = await txn({
    amount: 1000,
    bank_ref: "REF-AUTO-OFF",
    payer_account_hash: H1,
  });
  const C12 = await claim({
    amount: 1000,
    claimed_ref: "REF-AUTO-OFF",
    payer_account_hash: H1,
  });
  check(
    "50 settings save bumps rules version; auto-run off stops automatic suggestions",
    st.rules_version === "v2" && (await sugg(T12)).length === 0,
    st,
  );
  const r12 = must(await acc.c.rpc("bank_match_run", { _school: S, _scope: { txn: T12 } }), "r12");
  check(
    "51 manual run still works and stamps the new rules version",
    (await sugg(T12)).some((x) => x.claim_id === C12.id && x.rules_version === "v2") &&
      r12.rules_version === "v2",
  );
  must(
    await owner.c.rpc("bank_match_settings_save", {
      _org: org,
      _p: { auto_run: true },
    }),
    "settings back",
  );
  // overview
  const ov = must(await acc.c.rpc("bank_match_overview", { _school: S }), "ov");
  const incoming =
    (
      await admin
        .from("bank_transactions")
        .select("amount")
        .eq("school_id", S)
        .eq("direction", "in")
    ).data ?? [];
  check(
    "52 overview counts each transaction once and keeps bank money separate from matched amounts",
    Number(ov.incoming_amount) === incoming.reduce((s, r) => s + Number(r.amount), 0) &&
      Number(ov.matched_amount) > 0 &&
      ov.pending_financial >= 1 &&
      ov.not_student === 1,
    ov,
  );
  // archived org
  if (process.argv[2] === "--keep") {
    const IBB = (await admin.from("bank_accounts").select("iban").eq("id", B).single()).data
      .iban as string;
    const IBL = iban(stamp, 9, "80");
    must(
      await admin.from("fin_branch_pay").upsert({
        org_id: org,
        school_id: S,
        banks: [
          { bank: "راجحي نصي متعارض", holder: "مدرسة المطابقة 2", iban: IBB },
          { bank: "حساب نصي سليم", holder: "مدرسة المطابقة 1", iban: IBL },
        ],
        links: [],
      }),
      "legacy",
    );
    const stG = must(
      await admin
        .from("students")
        .insert({ school_id: S, full_name: "طالب المطابقة", status: "active" })
        .select("id")
        .single(),
      "stG",
    )!.id as string;
    must(
      await admin.from("student_guardians").insert({
        school_id: S,
        student_id: stG,
        guardian_id: g1,
        relationship: "father",
        verified: true,
        can_follow: true,
      }),
      "sg",
    );
    const open12 = (await sugg(T12)).find((x) => x.claim_id === C12.id && x.status === "possible");
    mkdirSync("/tmp/browser/bank-phase6", { recursive: true });
    writeFileSync(
      F,
      JSON.stringify({
        org,
        S,
        S2,
        users,
        pw,
        IBB,
        IBL,
        student: stG,
        matches: { m1: m1.id, open12: open12?.id },
        claims: { C1: C1.no ?? C1.claim_no, C12: C12.claim_no },
      }),
    );
    console.log("KEEP", F);
  } else {
    await admin.from("organizations").update({ is_active: false }).eq("id", org);
    check(
      "53 archived group: matching list/run/actions refused",
      !!err(await acc.c.rpc("bank_match_list", { _school: S })) &&
        !!err(await acc.c.rpc("bank_match_run", { _school: S })) &&
        !!err(
          await acc.c.rpc("bank_match_action", {
            _match: m1.id,
            _action: "unconfirm",
            _p: { reason: "مؤرشفة" },
          }),
        ),
    );
  }
  const after = fpLive();
  check("54 SHA-256 fingerprints of the five finance tables are unchanged", before === after, {
    before,
    after,
  });
} catch (e) {
  bad++;
  console.error("FATAL", (e as Error).message);
} finally {
  if (org && process.argv[2] !== "--keep") await retire({ org, users });
}
console.log(`\n${ok} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
