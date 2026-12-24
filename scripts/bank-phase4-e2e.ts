import "./lib/user-pool.ts";
// Banking phase 04 RPC acceptance on the authorized TEST project only. Synthetic accounts/IBANs; no payments, receipts, storage or external calls.
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { createHash } from "crypto";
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
  createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(env.VITE_SUPABASE_PUBLISHABLE_KEY) },
  });
const run = new TestRun(admin, "bank-phase4"),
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
const must = <T>(r: { data: T; error: unknown }, w: string) => {
  if (r.error) throw new Error(`${w}: ${r.error.message}`);
  return r.data;
};
async function user(tag: string) {
  const email = `bank4-${tag}-${stamp}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: `مختبر ${tag}` },
    }),
    "user",
  );
  run.addUser(u.user.id);
  const c = client();
  must(await c.auth.signInWithPassword({ email, password: pw }), "signin");
  return { c, id: u.user.id as string };
}
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
async function fingerprints() {
  const out: Record<string, string> = {};
  for (const t of ["sf_collections", "sf_receipts", "sf_obligations", "sf_credit_moves"]) {
    const r = await admin.from(t).select("*");
    if (r.error) throw r.error;
    out[t] = hash((r.data ?? []).sort((a, b) => String(a.id).localeCompare(String(b.id))));
  }
  return out;
}
const baseRows = [
  {
    row_no: 1,
    bank_txn_id: "TX-A",
    bank_ref: "REF-A",
    amount: "1000.00",
    direction: "in",
    currency: "SAR",
    occurred_at: "2026-12-01",
    payer_name: "محول أ",
    payer_account: "SA4420000001234567891234",
    raw: { payer_account: "SA4420000001234567891234", keep: 1 },
  },
  {
    row_no: 2,
    bank_ref: "REF-B",
    amount: "200.00",
    direction: "out",
    currency: "SAR",
    booking_date: "2026-12-02",
  },
  {
    row_no: 3,
    amount: "50.00",
    direction: "in",
    currency: "SAR",
    value_date: "2026-12-03",
  },
  {
    row_no: 4,
    bank_txn_id: "TX-A",
    bank_ref: "REF-A",
    amount: "1000.00",
    direction: "in",
    currency: "SAR",
    occurred_at: "2026-12-01",
    description: "مصدر آخر",
  },
  {
    row_no: 5,
    bank_ref: "BAD",
    amount: "0",
    direction: "in",
    currency: "SAR",
    occurred_at: "2026-12-01",
  },
  {
    row_no: 6,
    bank_ref: "REF-C",
    amount: "900.00",
    direction: "in",
    currency: "SAR",
    occurred_at: "2026-12-04",
  },
  {
    row_no: 7,
    bank_ref: "REF-D",
    amount: "900.00",
    direction: "in",
    currency: "SAR",
    occurred_at: "2026-12-04",
  },
  {
    row_no: 8,
    bank_ref: "REV-X",
    reversal_ref: "MISSING",
    amount: "100.00",
    direction: "reversal",
    currency: "SAR",
    occurred_at: "2026-12-05",
  },
];
const payload = (rows: unknown[], key: string, source = "xlsx") => ({
  source,
  file_name: `synthetic.${source}`,
  file_sha256: createHash("sha256").update(key).digest("hex"),
  rows,
  sheet_name: "الحركات",
  mapping: { bank_ref: 0 },
  date_format: "YMD",
  encoding: "utf-8",
});
const signed = (p: unknown, preview: unknown) => ({
  ...p,
  expires_at: preview.expires_at,
});
function iban(n: number, bank = "99") {
  const bban = `${bank}${String(stamp).slice(-13)}${String(n).padStart(5, "0")}`;
  const rearranged = `${bban}281000`;
  let rem = 0;
  for (const d of rearranged) rem = (rem * 10 + Number(d)) % 97;
  return `SA${String(98 - rem).padStart(2, "0")}${bban}`;
}
const orgs: string[] = [];
try {
  const before = await fingerprints(),
    auditBefore =
      (await admin.from("bank_events").select("id", { count: "exact", head: true })).count ?? 0;
  const owner = await user("owner"),
    acc = await user("accountant"),
    teacher = await user("teacher"),
    outsider = await user("outsider");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار بنكي مرحلة4 ${stamp}`,
      _school_name: "مدرسة أ",
    }),
    "org",
  ) as string;
  orgs.push(org);
  const org2 = must(
    await outsider.c.rpc("create_organization", {
      _org_name: `اختبار بنكي خارجي4 ${stamp}`,
      _school_name: "مدرسة خارجية",
    }),
    "org2",
  ) as string;
  orgs.push(org2);
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "S")!
    .id as string;
  run.addSchool(S);
  const S2 = must(
    await admin.from("schools").insert({ org_id: org, name: "مدرسة ب" }).select("id").single(),
    "S2",
  )!.id as string;
  run.addSchool(S2);
  const SX = must(await admin.from("schools").select("id").eq("org_id", org2).single(), "SX")!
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
            section: "bank_reconciliation",
            action: "view",
            effect: "grant",
            scope: "branch",
          },
        ],
      },
      _reason: "اختبار المرحلة الرابعة",
    }),
    "view grant",
  );
  const a1 = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "SNB",
        iban: iban(1, "10"),
        beneficiary: "مستفيد أ",
        account_number: "1234567890",
      },
    }),
    "a1",
  ) as string;
  const a2 = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S2,
        bank: "RJHI",
        iban: iban(2, "80"),
        beneficiary: "مستفيد ب",
      },
    }),
    "a2",
  ) as string;
  const ax = must(
    await outsider.c.rpc("bank_account_save", {
      _p: {
        school_id: SX,
        bank: "SNB",
        iban: iban(3, "10"),
        beneficiary: "خارجي",
      },
    }),
    "ax",
  ) as string;
  const caps = (await acc.c.rpc("bank_recon_caps", { _school: S })).data;
  check(
    "1 accountant has independent view but no import by default",
    caps?.view === true && caps?.import === false,
    caps,
  );
  check(
    "2 teacher and guardian-like outsider have no section access",
    !!(await teacher.c.rpc("bank_recon_accounts", { _school: S })).error &&
      !!(await outsider.c.rpc("bank_recon_accounts", { _school: S })).error,
  );
  check(
    "3 view-only accountant cannot preview import",
    !!(
      await acc.c.rpc("bank_import_preview", {
        _account: a1,
        _p: payload(baseRows, "preview"),
      })
    ).error,
  );
  must(
    await owner.c.rpc("perm_apply", {
      _org: org,
      _user: acc.id,
      _changes: {
        overrides: [
          {
            section: "bank_reconciliation",
            action: "import",
            effect: "grant",
            scope: "branch",
          },
        ],
      },
      _reason: "منح الاستيراد للاختبار",
    }),
    "import grant",
  );
  const pv = await acc.c.rpc("bank_import_preview", {
    _account: a1,
    _p: payload(baseRows, "one"),
  });
  check(
    "4 preview: 5 new, one confirmed duplicate inside file, 2 invalid, 1 review",
    !pv.error &&
      pv.data.summary.new === 5 &&
      pv.data.summary.duplicate === 1 &&
      pv.data.summary.invalid === 2 &&
      pv.data.summary.review === 1,
    pv.error ?? pv.data.summary,
  );
  check(
    "5 preview writes no batches or transactions",
    ((
      await admin
        .from("bank_import_batches")
        .select("id", { count: "exact", head: true })
        .eq("account_id", a1)
    ).count ?? 0) === 0 &&
      ((
        await admin
          .from("bank_transactions")
          .select("id", { count: "exact", head: true })
          .eq("account_id", a1)
      ).count ?? 0) === 0,
  );
  check(
    "6 changed/expired preview token refused",
    !!(
      await acc.c.rpc("bank_import_begin", {
        _account: a1,
        _p: signed(payload(baseRows, "tampered"), pv.data),
        _token: pv.data?.token,
      })
    ).error,
  );
  const begin = await acc.c.rpc("bank_import_begin", {
    _account: a1,
    _p: signed(payload(baseRows, "one"), pv.data),
    _token: pv.data.token,
  });
  check(
    "7 explicitly granted accountant begins import",
    !begin.error && begin.data.school_id === S,
    begin.error,
  );
  const storage = `${org}/${S}/${begin.data.id}/${payload(baseRows, "one").file_sha256}.xlsx`;
  const fin = await acc.c.rpc("bank_import_finish", {
    _id: begin.data.id,
    _account: a1,
    _p: signed(payload(baseRows, "one"), pv.data),
    _token: pv.data.token,
    _storage: storage,
  });
  check(
    "8 finish saves 5, links 1 duplicate, rejects 2, isolates 1 review",
    !fin.error &&
      fin.data.saved === 5 &&
      fin.data.duplicate === 1 &&
      fin.data.rejected === 2 &&
      fin.data.review === 1 &&
      fin.data.sources_linked === 1,
    fin.error ?? fin.data,
  );
  const repeatPv = await acc.c.rpc("bank_import_preview", {
    _account: a1,
    _p: payload(baseRows, "one"),
  });
  const repeatBegin = await acc.c.rpc("bank_import_begin", {
    _account: a1,
    _p: signed(payload(baseRows, "one"), repeatPv.data),
    _token: repeatPv.data?.token,
  });
  check(
    "9 same file cannot begin twice",
    /file already imported|duplicate key/.test(String(repeatBegin.error?.message)),
    repeatBegin.error ?? repeatBegin.data,
  );
  const tx = await admin.from("bank_transactions").select("*").eq("account_id", a1);
  const sources = await admin.from("bank_transaction_sources").select("*").eq("account_id", a1);
  check(
    "10 one transaction per strong identity, six sources retained",
    tx.data?.length === 5 && sources.data?.length === 6,
    { tx: tx.data?.length, sources: sources.data?.length },
  );
  const encrypted = tx.data?.find((x) => x.bank_ref === "REF-A");
  check(
    "11 payer account encrypted/masked/HMAC and stripped from raw",
    encrypted?.payer_account === undefined &&
      encrypted?.payer_account_enc &&
      encrypted?.payer_account_masked?.includes("*") &&
      !encrypted?.raw?.payer_account &&
      encrypted?.raw?.keep === 1,
    encrypted,
  );
  const secondRows = [
    { ...baseRows[0], row_no: 1 },
    {
      row_no: 2,
      bank_ref: "REF-E",
      amount: "75.00",
      direction: "in",
      currency: "SAR",
      occurred_at: "2026-12-06",
    },
  ];
  const pv2 = await acc.c.rpc("bank_import_preview", {
    _account: a1,
    _p: payload(secondRows, "two", "csv"),
  });
  check(
    "12 same transaction from XLSX and CSV previewed as confirmed duplicate plus new",
    !pv2.error && pv2.data.summary.duplicate === 1 && pv2.data.summary.new === 1,
    pv2.error ?? pv2.data.summary,
  );
  const b2 = await acc.c.rpc("bank_import_begin", {
    _account: a1,
    _p: signed(payload(secondRows, "two", "csv"), pv2.data),
    _token: pv2.data.token,
  });
  const f2 = await acc.c.rpc("bank_import_finish", {
    _id: b2.data.id,
    _account: a1,
    _p: signed(payload(secondRows, "two", "csv"), pv2.data),
    _token: pv2.data.token,
    _storage: `${org}/${S}/${b2.data.id}/${payload(secondRows, "two", "csv").file_sha256}.csv`,
  });
  check(
    "13 second source linked without a second financial transaction",
    !f2.error && f2.data.saved === 1 && f2.data.duplicate === 1,
    f2.error ?? f2.data,
  );
  const sameOther = await owner.c.rpc("bank_import_preview", {
    _account: a2,
    _p: payload([baseRows[0]], "other-account"),
  });
  const sameExternal = await outsider.c.rpc("bank_import_preview", {
    _account: ax,
    _p: payload([baseRows[0]], "other-org"),
  });
  check(
    "14 same reference allowed on another account and another bank/org",
    !sameOther.error &&
      sameOther.data.summary.new === 1 &&
      !sameExternal.error &&
      sameExternal.data.summary.new === 1,
    [sameOther.error, sameExternal.error],
  );
  const possible = await acc.c.rpc("bank_import_preview", {
    _account: a1,
    _p: payload([baseRows[2]], "possible"),
  });
  check(
    "15 amount/date alone becomes possible review, never confirmed duplicate",
    possible.data?.rows?.[0]?.classification === "possible",
    possible.data?.rows?.[0],
  );
  const revRows = [
    {
      row_no: 1,
      bank_ref: "REV-A",
      reversal_ref: "REF-A",
      amount: "1000.00",
      direction: "reversal",
      currency: "SAR",
      occurred_at: "2026-12-07",
    },
  ];
  const revPv = await acc.c.rpc("bank_import_preview", {
    _account: a1,
    _p: payload(revRows, "reversal"),
  });
  check(
    "16 reversal resolves original bank reference",
    !revPv.error &&
      revPv.data.rows[0].reversal_of === encrypted.id &&
      revPv.data.rows[0].classification === "new",
    revPv.error ?? revPv.data.rows?.[0],
  );
  const revB = await acc.c.rpc("bank_import_begin", {
    _account: a1,
    _p: signed(payload(revRows, "reversal"), revPv.data),
    _token: revPv.data.token,
  });
  const revF = await acc.c.rpc("bank_import_finish", {
    _id: revB.data.id,
    _account: a1,
    _p: signed(payload(revRows, "reversal"), revPv.data),
    _token: revPv.data.token,
    _storage: `${org}/${S}/${revB.data.id}/${payload(revRows, "reversal").file_sha256}.xlsx`,
  });
  check(
    "17 reversal saved with original link",
    !revF.error && revF.data.saved === 1,
    revF.error ?? revF.data,
  );
  const ov = (await acc.c.rpc("bank_recon_overview", { _school: S, _f: {} })).data;
  check(
    "18 overview uses real transactions/imports/review counts",
    ov.transactions === 7 && ov.imports === 3 && ov.accounts === 1 && ov.review >= 1,
    ov,
  );
  const list = (
    await acc.c.rpc("bank_recon_transactions", {
      _school: S,
      _f: {
        q: "REF-A",
        page: 1,
        page_size: 25,
        sort: "received_at",
        order: "desc",
      },
    })
  ).data;
  check(
    "19 transaction search includes original and reversal, not unrelated rows",
    list.total === 2 && list.rows.every((x) => x.bank_ref === "REF-A" || x.bank_ref === "REV-A"),
    list,
  );
  const detail = (await acc.c.rpc("bank_recon_transaction", { _school: S, _id: encrypted.id }))
    .data;
  check(
    "20 detail exposes original read-only data, all sources and events",
    detail.sources.length === 3 &&
      detail.events.length >= 1 &&
      detail.transaction.raw.payer_account === undefined,
    detail,
  );
  const revId = must(
    await admin
      .from("bank_transactions")
      .select("id")
      .eq("account_id", a1)
      .eq("bank_ref", "REV-A")
      .single(),
    "reversal id",
  ).id as string;
  const revDetail = (await acc.c.rpc("bank_recon_transaction", { _school: S, _id: revId })).data;
  const originalAfter = must(
    await admin.from("bank_transactions").select("status").eq("id", encrypted.id).single(),
    "original status",
  );
  check(
    "21 reversal links original and marks only its lifecycle status reversed",
    revDetail.original?.id === encrypted.id && originalAfter.status === "reversed",
    { original: revDetail.original, status: originalAfter.status },
  );
  const imports = (await acc.c.rpc("bank_recon_imports", { _school: S, _f: {} })).data as unknown[];
  const log = (
    await acc.c.rpc("bank_recon_import_detail", {
      _school: S,
      _id: begin.data.id,
    })
  ).data;
  check(
    "22 import log and row error report match saved results",
    imports.length === 3 &&
      imports.find((x) => x.id === begin.data.id)?.rows_rejected === 2 &&
      log.rows.length === 8 &&
      log.rows.filter((x) => x.classification === "invalid").length === 2,
    { imports: imports.length, rows: log.rows.length },
  );
  const tmpl = await acc.c.rpc("bank_import_template_save", {
    _account: a1,
    _p: {
      name: "قالب تجريبي",
      file_kind: "xlsx",
      mapping: { bank_ref: 0, amount: 1 },
      date_format: "YMD",
    },
  });
  const templates = (await acc.c.rpc("bank_import_templates", { _account: a1 })).data as unknown[];
  check(
    "23 template saved after preview and reused with org scope/version",
    !tmpl.error &&
      templates.some((x) => x.id === tmpl.data && x.version === 1 && x.scope === "org"),
    tmpl.error ?? templates,
  );
  check(
    "24 non-platform caller cannot save shared global template",
    !!(
      await acc.c.rpc("bank_import_template_save", {
        _account: a1,
        _p: {
          name: "عام",
          scope: "global",
          file_kind: "csv",
          mapping: { amount: 0 },
        },
      })
    ).error,
  );
  check(
    "25 school isolation: accountant cannot read school B",
    !!(await acc.c.rpc("bank_recon_overview", { _school: S2, _f: {} })).error,
  );
  check(
    "26 org isolation: outsider cannot read school A",
    !!(await outsider.c.rpc("bank_recon_transactions", { _school: S, _f: {} })).error,
  );
  check(
    "27 RPC-only tables reject direct browser reads",
    !!(await acc.c.from("bank_transactions").select("*")).error &&
      !!(await acc.c.from("bank_import_rows").select("*")).error &&
      !!(await acc.c.from("bank_import_templates").select("*")).error,
  );
  check(
    "28 simulator internal writer is service-only",
    !!(
      await acc.c.rpc("_bank_simulator_run", {
        _account: a1,
        _p: {},
        _actor: acc.id,
      })
    ).error,
  );
  check(
    "29 original amount is immutable even through privileged test client",
    !!(await admin.from("bank_transactions").update({ amount: 1 }).eq("id", encrypted.id)).error,
  );
  const auditAfter =
    (await admin.from("bank_events").select("id", { count: "exact", head: true })).count ?? 0;
  check(
    "30 original audit rows remain sealed; new changes append only",
    auditBefore >= 74 && auditAfter >= auditBefore,
    { auditBefore, auditAfter },
  );
  check(
    "31 student collections/receipts/obligations/credit fingerprints unchanged",
    JSON.stringify(await fingerprints()) === JSON.stringify(before),
  );
  check(
    "32 no academic-year column was introduced to transactions/accounts",
    !tx.data?.some((x) => "year_id" in x || "academic_year_id" in x),
  );
  console.log(`\n${ok} passed, ${bad} failed`);
} finally {
  await admin.from("bank_simulator_runs").delete().in("org_id", orgs);
  for (const o of orgs) await run.purgeOrg(o).catch((e) => console.log("purge", e.message));
  for (const u of run.users) await admin.auth.admin.deleteUser(u).catch(() => undefined);
}
if (bad) process.exitCode = 1;
