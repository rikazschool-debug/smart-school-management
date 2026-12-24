import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { assertTestUrl } from "./lib/cleanup-policy";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
const service = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!url || !key || !service) throw new Error("Test credentials unavailable");
const dir = "/tmp/browser/p89-cloud-final";
mkdirSync(dir, { recursive: true });
const file = dir + "/fixture.json";
const admin = createClient(url, service, { auth: { persistSession: false } });
const make = () =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const h = new Headers(init?.headers);
        if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
const must = (r: unknown, what: string) => {
  if (r.error) throw new Error(what + ": " + r.error.message);
  return r.data;
};
const checks: { id: string; passed: boolean }[] = [];
const check = (id: string, ok: boolean) => {
  checks.push({ id, passed: ok });
  console.log(ok ? "PASS" : "FAIL", id);
  if (!ok) throw new Error(id);
};
const save = (f: unknown) => {
  writeFileSync(file, JSON.stringify(f));
  chmodSync(file, 0o600);
};
const mode = process.argv[2];
const f =
  mode === "--setup"
    ? { users: {}, sessions: {}, storage: [], org: "", checks: [] }
    : JSON.parse(readFileSync(file, "utf8"));
const clients: Record<string, ReturnType<typeof make>> = {};
async function login(tag: string) {
  const c = make();
  must(await c.auth.setSession(f.sessions[tag]), "restore session");
  must(await c.auth.getUser(), "real Auth validation");
  clients[tag] = c;
  return c;
}
function iban(stamp: number, n: number) {
  const bban = "99" + String(stamp).slice(-13) + String(n).padStart(5, "0");
  let rem = 0;
  for (const ch of bban + "281000") rem = (rem * 10 + Number(ch)) % 97;
  return "SA" + String(98 - rem).padStart(2, "0") + bban;
}
async function counts() {
  const out: Record<string, number> = {};
  for (const t of ["sf_collections", "sf_receipts", "bank_receipt_groups"]) {
    const r = await admin
      .from(t)
      .select("*", { count: "exact", head: true })
      .eq("school_id", f.school);
    must(r, t);
    out[t] = r.count ?? 0;
  }
  return out;
}
async function transaction(ref: string, amount: number, direction = "in", reversal_of?: string) {
  const p = {
    bank_txn_id: ref,
    bank_ref: ref,
    direction,
    source: "mock",
    amount,
    currency: "SAR",
    value_date: "2026-12-10",
    booking_date: "2026-12-10",
  };
  if (reversal_of) p.reversal_of = reversal_of;
  return must(
    await admin.rpc("_bank_txn_ingest", { _account: f.account, _p: p }),
    "synthetic ingest",
  ).id;
}
async function proof(ref: string, amount: number, students: unknown[]) {
  const c = clients["guardian"];
  if (!c) throw new Error("Missing guardian");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", png)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const meta = {
    name: "proof.png",
    mime: "image/png",
    size: png.length,
    sha256: hash,
  };
  const begin = must(
    await c.rpc("bank_claim_begin", {
      _p: {
        account_id: f.account,
        request_key: crypto.randomUUID(),
        amount: String(amount.toFixed(2)),
        transfer_date: "2026-12-10",
        claimed_ref: ref,
        payer_name: "محول اختبار سحابي",
        remainder_kind: "unassigned",
        allocations: students.map((s) => ({
          student_id: s.id,
          kind: "tuition",
          amount: String(s.amount.toFixed(2)),
        })),
      },
      _files: [meta],
    }),
    "guardian begin",
  );
  const path = `${f.org}/${f.school}/${begin.draft_id}/${crypto.randomUUID()}.png`;
  must(
    await admin.storage.from("bank-claim-proofs").upload(path, png, { contentType: "image/png" }),
    "real Storage upload",
  );
  f.storage.push(path);
  save(f);
  const finish = must(
    await c.rpc("bank_claim_finish", {
      _draft: begin.draft_id,
      _paths: [{ ...meta, path }],
    }),
    "guardian finish",
  );
  const blob = must(
    await admin.storage.from("bank-claim-proofs").download(path),
    "real Storage readback",
  );
  check("STORAGE_BYTES_" + ref, Buffer.from(await blob.arrayBuffer()).equals(png));
  check(
    "STORAGE_PRIVATE_" + ref,
    Boolean((await c.storage.from("bank-claim-proofs").download(path)).error),
  );
  return finish.id;
}
try {
  if (mode === "--setup" || mode === "--continue") {
    const stamp = Date.now(),
      pw = "Test-" + crypto.randomUUID();
    if (!f.users.owner) {
      for (const tag of ["owner", "accountant", "guardian", "other"]) {
        const email = `b89-cloud-${tag}-${stamp}@rikaz.test`;
        const u = must(
          await admin.auth.admin.createUser({
            email,
            password: pw,
            email_confirm: true,
            user_metadata: { full_name: "اختبار سحابي " + tag },
          }),
          "new test user",
        ).user;
        if (!u) throw new Error("Missing user");
        const c = make();
        const auth = must(await c.auth.signInWithPassword({ email, password: pw }), "real sign-in");
        f.users[tag] = { id: u.id, email };
        f.sessions[tag] = {
          access_token: auth.session.access_token,
          refresh_token: auth.session.refresh_token,
        };
        clients[tag] = c;
        save(f);
      }
    } else for (const tag of ["owner", "accountant", "guardian", "other"]) await login(tag);
    const owner = clients["owner"];
    if (!owner) throw new Error("Missing owner");
    if (!f.org)
      f.org = must(
        await owner.rpc("create_organization", {
          _org_name: "اختبار قبول 8.9 النهائي " + stamp,
          _school_name: "مدرسة اختبار قبول 8.9 السحابي",
        }),
        "new org",
      );
    save(f);
    const schools = must(
      await admin.from("schools").select("id,name").eq("org_id", f.org),
      "schools",
    );
    f.school = schools.find((s) => s.name === "مدرسة اختبار قبول 8.9 السحابي")?.id;
    if (!f.school) throw new Error("Missing fixture school");
    f.school2 =
      schools.find((s) => s.name === "مدرسة اختبار العزل السحابي")?.id ??
      must(
        await admin
          .from("schools")
          .insert({ org_id: f.org, name: "مدرسة اختبار العزل السحابي" })
          .select("id")
          .single(),
        "school2",
      ).id;
    save(f);
    for (const tag of ["accountant", "guardian", "other"]) {
      const rows = must(
        await admin
          .from("memberships")
          .select("id")
          .eq("user_id", f.users[tag].id)
          .eq("school_id", f.school),
        "fixture membership",
      );
      if (!rows.length)
        must(
          await admin.from("memberships").insert({
            user_id: f.users[tag].id,
            org_id: f.org,
            school_id: f.school,
            role: tag === "accountant" ? "teacher" : "guardian",
          }),
          "test membership",
        );
    }
    must(
      await owner.rpc("perm_apply", {
        _org: f.org,
        _user: f.users.accountant.id,
        _changes: {
          overrides: [
            ...[
              "financial_view",
              "financial_approve",
              "financial_reject",
              "financial_reverse",
              "settlement_view",
              "settlement_approve",
              "settlement_reopen",
              "match_confirm",
              "match_view",
              "claim_view",
              "claim_review",
              "claim_files",
            ].map((action) => ({
              section: "bank_reconciliation",
              action,
              effect: "grant",
              scope: "branch",
            })),
            ...["collect", "view"].map((action) => ({
              section: "student_finance",
              action,
              effect: "grant",
              scope: "branch",
            })),
          ],
        },
        _reason: "تفويض محاسب اختبار توحيد المالية فقط",
      }),
      "narrow grants",
    );
    if (!f.account)
      f.account = must(
        await owner.rpc("bank_account_save", {
          _p: {
            school_id: f.school,
            bank: "MOCK",
            iban: iban(stamp, 1),
            beneficiary: "حساب محاكاة اختبار سحابي",
            synthetic: true,
          },
        }),
        "mock account",
      );
    if (!f.account2)
      f.account2 = must(
        await owner.rpc("bank_account_save", {
          _p: {
            school_id: f.school2,
            bank: "MOCK",
            iban: iban(stamp, 2),
            beneficiary: "حساب محاكاة العزل",
            synthetic: true,
          },
        }),
        "mock2",
      );
    f.year = must(
      await owner
        .from("academic_years")
        .insert({
          school_id: f.school,
          name: "1448/1449",
          start_date: "2026-08-01",
          end_date: "2027-07-31",
          is_current: true,
          status: "current",
        })
        .select("id")
        .single(),
      "test year",
    ).id;
    f.parent = must(
      await admin
        .from("guardians")
        .insert({
          school_id: f.school,
          user_id: f.users.guardian.id,
          full_name: "ولي اختبار سحابي",
        })
        .select("id")
        .single(),
      "parent",
    ).id;
    f.children = [];
    for (let n = 1; n <= 3; n++) {
      const id = must(
        await admin
          .from("students")
          .insert({
            school_id: n === 3 ? f.school2 : f.school,
            full_name: "طالب اختبار سحابي " + n,
            status: "active",
          })
          .select("id")
          .single(),
        "student",
      ).id;
      if (n < 3) {
        must(
          await admin.from("student_guardians").insert({
            school_id: f.school,
            student_id: id,
            guardian_id: f.parent,
            relationship: "father",
            verified: true,
            can_follow: true,
          }),
          "verified child",
        );
        const obligation = must(
          await admin
            .from("sf_obligations")
            .insert({
              student_id: id,
              school_id: f.school,
              year_id: f.year,
              term: 1,
              kind: "tuition",
              price_snapshot: { source: "authorized-cloud-fixture" },
              original: 5000,
              amount: 5000,
            })
            .select("id")
            .single(),
          "fixture obligation",
        ).id;
        f.children.push({ id, obligation });
      } else f.foreignStudent = id;
    }
    must(
      await admin.rpc("_test_sandbox_register", {
        _org: f.org,
        _label: "banking 8.9 cloud parity authorized fixture",
      }),
      "register",
    );
    f.tx = await transaction("CLOUD-NO-PROOF-" + stamp, 100);
    f.proofTx = await transaction("CLOUD-WITH-PROOF-" + stamp, 100);
    save(f);
    console.log(
      JSON.stringify({
        org: f.org,
        school: f.school,
        account: f.account,
        school2: f.school2,
        account2: f.account2,
      }),
    );
  } else if (mode === "--proof") {
    await login("guardian");
    f.lateClaim = await proof(
      "FINAL-LATE",
      100,
      f.children.map((s) => ({ ...s, amount: 50 })),
    );
    f.proofClaim = await proof(
      "FINAL-PROOF",
      100,
      f.children.map((s) => ({ ...s, amount: 50 })),
    );
    save(f);
  } else if (mode === "--extra") {
    for (const tag of ["owner", "accountant", "guardian", "other"]) await login(tag);
    const c = clients["accountant"],
      o = clients["owner"],
      g = clients["guardian"];
    if (!c || !o || !g) throw new Error("Missing session");
    async function approved(ref: string, amount: number, allocation: number) {
      const tx = await transaction(ref, amount);
      await c
        .rpc("bank_finance_verify", {
          _txn: tx,
          _reason: "تأكيد حركة قبول مالية اصطناعية",
        })
        .then((r) => must(r, "verify"));
      const claim = await proof(ref, amount, [{ ...f.children[0], amount: allocation }]);
      const m = must(
        await c.rpc("bank_match_manual", {
          _txn: tx,
          _claim: claim,
          _p: {
            reason: "مطابقة مالية اصطناعية مستقلة",
            idem_key: crypto.randomUUID(),
          },
        }),
        "match",
      );
      const d = must(await c.rpc("bank_finance_detail", { _match: m.id }), "detail");
      const a = must(
        await c.rpc("bank_finance_approve", {
          _match: m.id,
          _key: crypto.randomUUID(),
          _p: {
            revision: d.revision,
            students: [
              {
                student_id: f.children[0].id,
                allocations: [
                  {
                    obligation_id: f.children[0].obligation,
                    amount: allocation,
                  },
                ],
              },
            ],
          },
        }),
        "approve",
      );
      return { tx, claim, group: a.group_id, unallocated: a.unallocated };
    }
    const base = await approved("FINAL-CREDIT-" + Date.now(), 1000, 800);
    check("CREDIT_NOT_AUTOMATIC", base.unallocated === 200);
    const before = await counts(),
      ck = crypto.randomUUID(),
      cp = {
        student_id: f.children[0].id,
        claim_id: base.claim,
        amount: 200,
        reason: "رصيد دائن ممول من فائض اختبار",
      };
    const credit = must(
      await c.rpc("bank_finance_credit", {
        _group: base.group,
        _key: ck,
        _p: cp,
      }),
      "credit",
    );
    check(
      "CREDIT_EXACT_FUNDING",
      credit.amount === 200 &&
        credit.unallocated === 0 &&
        (await counts())["sf_collections"] === (before["sf_collections"] ?? 0) + 1,
    );
    check(
      "CREDIT_REPLAY",
      JSON.stringify(
        must(
          await c.rpc("bank_finance_credit", {
            _group: base.group,
            _key: ck,
            _p: cp,
          }),
          "credit replay",
        ),
      ) === JSON.stringify(credit),
    );
    const ubefore = await counts(),
      uk = crypto.randomUUID(),
      up = {
        source_obligation_id: credit.obligation_id,
        target_obligation_id: f.children[0].obligation,
        amount: 60,
        reason: "استخدام جزء من رصيد الاختبار",
      };
    const used = must(
      await c.rpc("bank_credit_use", { _group: base.group, _key: uk, _p: up }),
      "credit use",
    );
    check(
      "CREDIT_USE_ZERO_CASH",
      used.source_credit === 140 && JSON.stringify(ubefore) === JSON.stringify(await counts()),
    );
    check(
      "CREDIT_USE_REPLAY",
      JSON.stringify(
        must(
          await c.rpc("bank_credit_use", {
            _group: base.group,
            _key: uk,
            _p: up,
          }),
          "use replay",
        ),
      ) === JSON.stringify(used),
    );
    check(
      "CREDIT_OVERUSE_DENIED",
      Boolean(
        (
          await c.rpc("bank_credit_use", {
            _group: base.group,
            _key: crypto.randomUUID(),
            _p: { ...up, amount: 140.01 },
          })
        ).error,
      ),
    );
    check(
      "GUARDIAN_CREDIT_DENIED",
      Boolean(
        (
          await g.rpc("bank_finance_credit", {
            _group: base.group,
            _key: crypto.randomUUID(),
            _p: cp,
          })
        ).error,
      ),
    );
    const b = must(
      await g.rpc("sf_get", { _student: f.children[0].id, _year: f.year }),
      "family balance",
    );
    check("GUARDIAN_LIVE_CREDIT", Number(b.summary.annual.credit) === 140);
    const ev = await transaction("FINAL-RETURN-" + Date.now(), 100, "return", base.tx);
    f.returnScenario = { ...base, credit, used, ev };
    save(f);
  } else if (mode === "--isolation") {
    for (const tag of ["owner", "accountant", "guardian", "other"]) await login(tag);
    const c = clients["accountant"],
      g = clients["guardian"],
      other = clients["other"];
    if (!c || !g || !other) throw new Error("Missing session");
    check(
      "CLOUD_GUARDIAN_VERIFY_DENIED",
      Boolean(
        (
          await g.rpc("bank_finance_verify", {
            _txn: f.proofTx,
            _reason: "فحص صلاحيات قبول نهائي",
          })
        ).error,
      ),
    );
    check(
      "CLOUD_OTHER_FAMILY_DENIED",
      Boolean(
        (
          await other.rpc("bank_family_collection_summary", {
            _claim: f.lateClaim,
          })
        ).error,
      ),
    );
    check(
      "CLOUD_SCHOOL_REPORT_DENIED",
      Boolean(
        (
          await c.rpc("bank_operation_list", {
            _org: f.org,
            _school: f.school2,
          })
        ).error,
      ),
    );
    for (const name of [
      "bank_financial_operations",
      "bank_finance_selected_students",
      "bank_claim_collection_evidence",
      "sf_collection_returns",
    ])
      check("CLOUD_DIRECT_DENIED_" + name, Boolean((await c.from(name).select("*")).error));
    check(
      "CLOUD_PRIVATE_SECRET_HELPER_DENIED",
      Boolean(
        (
          await c.rpc("_bank_conn_secret_values", {
            _conn: crypto.randomUUID(),
          })
        ).error,
      ),
    );
    const obligations = must(
      await admin.from("sf_obligations").select("id,school_id").neq("school_id", f.school),
      "original balance inventory",
    );
    const ids = obligations.map((x) => x.id);
    const current = must(await admin.rpc("_sf_balances", { _ids: ids }), "current balances");
    const previous = must(
      await admin.rpc("_sf_balances_pre_bank89", { _ids: ids }),
      "preserved balances",
    );
    check("CLOUD_ORIGINAL_BALANCE_DISPATCH", JSON.stringify(current) === JSON.stringify(previous));
  } else if (mode === "--cleanup") {
    const attachments = must(
      await admin
        .from("bank_transfer_claim_attachments")
        .select("storage_path")
        .eq("org_id", f.org),
      "synthetic attachment inventory",
    );
    const paths = [...new Set([...f.storage, ...attachments.map((a) => a.storage_path)])];
    if (paths.length)
      must(await admin.storage.from("bank-claim-proofs").remove(paths), "remove synthetic bytes");
    must(
      await admin.rpc("_test_sandbox_retire", {
        _org: f.org,
        _reason: "Completed cloud parity fixture; retain all finance and audit",
      }),
      "retire",
    );
    for (const u of Object.values<unknown>(f.users))
      must(await admin.auth.admin.deleteUser(u.id), "release test login");
    writeFileSync(
      dir + "/cleanup.json",
      JSON.stringify({
        retired: true,
        financialRowsDeleted: 0,
        storageRemoved: f.storage.length,
        usersReleased: Object.keys(f.users).length,
      }),
    );
    console.log("CLEANUP_RETIRED_NO_FINANCE_DELETED");
  } else throw new Error("Use --setup, --proof, --extra or --cleanup");
} catch (error) {
  save(f);
  console.error(error instanceof Error ? error.message : "Cloud test failed");
  process.exitCode = 1;
} finally {
  if (checks.length) {
    f.checks.push(...checks);
    save(f);
    writeFileSync(
      dir + "/checks.json",
      JSON.stringify(
        {
          environment: "rikaz2027 real Auth and Storage",
          realAuth: true,
          realStorage: true,
          checks: f.checks,
        },
        null,
        2,
      ),
    );
  }
}
