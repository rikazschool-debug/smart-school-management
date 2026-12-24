import "./lib/user-pool.ts";
// Phase 06 closure acceptance: multi-child claims, claim-without-transaction, completion/simulator triggers,
// principal permissions/revocation, private notes, notification dedupe and sealed audit. TEST database only.
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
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
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e)?.slice(0, 900));
};
function iban(stamp: number, n: number, bank: string) {
  const bban = `${bank}${String(stamp).slice(-13)}${String(n).padStart(5, "0")}`;
  let rem = 0;
  for (const d of `${bban}281000`) rem = (rem * 10 + Number(d)) % 97;
  return `SA${String(98 - rem).padStart(2, "0")}${bban}`;
}
const stamp = Date.now(),
  pw = "Test-" + crypto.randomUUID(),
  users: Record<string, unknown> = {};
let org = "";
const fp = () => execSync("bun scripts/fin-sha-fingerprints.ts live", { encoding: "utf8" });
async function user(tag: string) {
  const email = `bank6close-${tag}-${stamp}@rikaz.test`;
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
  must(await c.auth.signInWithPassword({ email, password: pw }), `signin ${tag}`);
  return { id: u.user.id as string, c };
}
async function removeTree(bucket: string, prefix: string) {
  const listed = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
  if (listed.error) return;
  const files = (listed.data ?? []).filter((x) => x.id).map((x) => `${prefix}/${x.name}`);
  if (files.length) await admin.storage.from(bucket).remove(files);
  for (const folder of (listed.data ?? []).filter((x) => !x.id))
    await removeTree(bucket, `${prefix}/${folder.name}`);
}
async function retire() {
  if (org) {
    await removeTree("bank-claim-proofs", org);
    await admin.from("organizations").update({ is_active: false }).eq("id", org);
    await admin.from("schools").update({ is_active: false }).eq("org_id", org);
  }
  for (const u of Object.values<unknown>(users))
    await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
}
try {
  const before = fp();
  const owner = await user("owner"),
    guardian = await user("guardian"),
    acc = await user("accountant"),
    pn = await user("principal_none"),
    pv = await user("principal_view"),
    pr = await user("principal_review");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار إغلاق المطابقة ${stamp}`,
      _school_name: "مدرسة الإغلاق 1",
    }),
    "org",
  ) as string;
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "S")!
    .id as string;
  const S2 = must(
    await admin
      .from("schools")
      .insert({ org_id: org, name: "مدرسة الإغلاق 2" })
      .select("id")
      .single(),
    "S2",
  )!.id as string;
  for (const [u, role] of [
    [guardian, "guardian"],
    [acc, "teacher"],
    [pn, "principal"],
    [pv, "principal"],
    [pr, "principal"],
  ] as const)
    must(
      await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: S, role }),
      `membership ${role}`,
    );
  const grant = async (u: unknown, actions: string[]) =>
    must(
      await owner.c.rpc("perm_apply", {
        _org: org,
        _user: u.id,
        _changes: {
          overrides: actions.map((action) => ({
            section: "bank_reconciliation",
            action,
            effect: "grant",
            scope: "branch",
          })),
        },
        _reason: "اختبار إغلاق المرحلة السادسة",
      }),
      "grant",
    );
  await grant(acc, [
    "claim_view",
    "claim_review",
    "claim_info",
    "claim_reject",
    "claim_files",
    "match_view",
    "match_run",
    "match_confirm",
    "match_reject",
    "match_unconfirm",
  ]);
  await grant(pv, ["match_view"]);
  await grant(pr, ["match_view", "match_run", "match_confirm", "match_reject"]);
  const A = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "SNB",
        iban: iban(stamp, 1, "10"),
        beneficiary: "مستفيد الإغلاق",
        visible_to_guardian: true,
      },
    }),
    "A",
  ) as string;
  const B = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S2,
        bank: "SNB",
        iban: iban(stamp, 2, "10"),
        beneficiary: "مستفيد آخر",
      },
    }),
    "B",
  ) as string;
  const MOCK = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "MOCK",
        iban: iban(stamp, 3, "99"),
        beneficiary: "محاكي الإغلاق",
        synthetic: true,
      },
    }),
    "mock",
  ) as string;
  const g = must(
    await admin
      .from("guardians")
      .insert({
        school_id: S,
        user_id: guardian.id,
        full_name: "ولي إغلاق المطابقة",
      })
      .select("id")
      .single(),
    "guardian",
  )!.id as string;
  const students: string[] = [];
  for (const [i, name] of [
    "الطالب الأول 5000",
    "الطالب الثاني 3000",
    "الطالب الثالث 2000",
  ].entries()) {
    const st = must(
      await admin
        .from("students")
        .insert({ school_id: S, full_name: name, status: "active" })
        .select("id")
        .single(),
      "student",
    )!.id as string;
    students.push(st);
    must(
      await admin.from("student_guardians").insert({
        school_id: S,
        student_id: st,
        guardian_id: g,
        relationship: "father",
        verified: true,
        can_follow: true,
      }),
      "student link",
    );
  }
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", png)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const file = {
    name: "proof.png",
    size: png.length,
    sha256,
    mime: "image/png",
  };
  const today = new Date().toISOString().slice(0, 10);
  async function submit(
    ref: string,
    amount: string,
    allocations: { student_id: string; amount: string }[],
    completion?: { claim_id: string; base_revision: number },
  ) {
    const key = crypto.randomUUID();
    const _p = {
      account_id: A,
      request_key: key,
      amount,
      transfer_date: today,
      transfer_time: "10:30",
      sender_bank: "الأهلي",
      payer_name: "محول الإغلاق",
      payer_account: "123456789012",
      claimed_ref: ref,
      remainder_kind: "unassigned",
      allocations: allocations.map((a) => ({ ...a, kind: "tuition" })),
      ...completion,
    };
    const begin = must(
      await guardian.c.rpc("bank_claim_begin", { _p, _files: [file] }),
      "claim begin",
    );
    const path = `${org}/${S}/${begin.draft_id}/${crypto.randomUUID()}.png`;
    must(
      await admin.storage.from("bank-claim-proofs").upload(path, png, { contentType: "image/png" }),
      "proof upload",
    );
    return must(
      await guardian.c.rpc("bank_claim_finish", {
        _draft: begin.draft_id,
        _paths: [{ ...file, path }],
      }),
      "claim finish",
    );
  }
  const txn = async (ref: string, amount: number, account = A) =>
    must(
      await admin
        .from("bank_transactions")
        .insert({
          account_id: account,
          direction: "in",
          source: account === MOCK ? "mock" : "statement",
          currency: "SAR",
          bank_txn_id: `T-${ref}-${stamp}`,
          bank_ref: ref,
          amount,
          value_date: today,
          payer_name: "محول الإغلاق",
        })
        .select("id")
        .single(),
      "txn",
    )!.id as string;
  const matches = async (claim: string) =>
    (await admin.from("bank_transaction_matches").select("*").eq("claim_id", claim)).data ?? [];

  // 46: one 10,000 transfer, one claim and three proposed child allocations.
  const multi = await submit("CLOSE-MULTI", "10000.00", [
    { student_id: students[0]!, amount: "5000.00" },
    { student_id: students[1]!, amount: "3000.00" },
    { student_id: students[2]!, amount: "2000.00" },
  ]);
  const tm = await txn("CLOSE-MULTI", 10000);
  const mm = (await matches(multi.id)).find(
    (x) => x.transaction_id === tm && x.status === "possible",
  );
  check(
    "46a one transaction + one claim + three proposed allocations (5000/3000/2000)",
    !!mm &&
      (
        await admin
          .from("bank_transfer_claims")
          .select("id", { count: "exact", head: true })
          .eq("id", multi.id)
      ).count === 1 &&
      (
        await admin
          .from("bank_transfer_claim_students")
          .select("student_id,amount")
          .eq("claim_id", multi.id)
      ).data?.length === 3,
    await matches(multi.id),
  );
  check("46b no financial rows created before confirmation", fp() === before);
  const multiKey = crypto.randomUUID();
  must(
    await acc.c.rpc("bank_match_action", {
      _match: mm!.id,
      _action: "confirm",
      _p: { idem_key: multiKey },
    }),
    "confirm multi",
  );
  check(
    "77f idempotent replay still refuses principal without confirm permission",
    !!err(
      await pn.c.rpc("bank_match_action", {
        _match: mm!.id,
        _action: "confirm",
        _p: { idem_key: multiKey },
      }),
    ),
  );
  check(
    "77g idempotent replay still refuses a guardian",
    !!err(
      await guardian.c.rpc("bank_match_action", {
        _match: mm!.id,
        _action: "confirm",
        _p: { idem_key: multiKey },
      }),
    ),
  );
  const replay = await acc.c.rpc("bank_match_action", {
    _match: mm!.id,
    _action: "confirm",
    _p: { idem_key: multiKey },
  });
  check(
    "77h authorized confirm replay returns the same match",
    !replay.error && replay.data?.id === mm!.id && replay.data?.replayed === true,
    replay.error,
  );
  const queue = must(await acc.c.rpc("bank_financial_queue", { _school: S }), "queue") as unknown[];
  const qm = queue.find((x) => x.id === mm!.id);
  const md = must(await acc.c.rpc("bank_match_detail", { _match: mm!.id }), "multi detail");
  check(
    "46c one bank confirmation puts all three children in the financial waiting queue",
    qm?.claim?.students?.length === 3 &&
      ["الطالب الأول 5000", "الطالب الثاني 3000", "الطالب الثالث 2000"].every((n) =>
        qm.claim.students.includes(n),
      ) &&
      md.special_case === "multi_child" &&
      md.allocations
        .map((a) => Number(a.amount))
        .sort((a: number, b: number) => a - b)
        .join(",") === "2000,3000,5000",
    { qm, md },
  );
  const ov = must(await acc.c.rpc("bank_match_overview", { _school: S }), "overview");
  check(
    "46d transaction amount counted once; no payment/receipt/actual allocation",
    Number(ov.incoming_amount) === 10000 && Number(ov.matched_amount) === 10000 && fp() === before,
    ov,
  );

  // 52: valid proof but no transaction; arrival creates one suggestion, reruns do not duplicate it.
  const waiting = await submit("CLOSE-WAIT", "700.00", [
    { student_id: students[0]!, amount: "700.00" },
  ]);
  const wr = must(
    await acc.c.rpc("bank_claim_action", {
      _school: S,
      _id: waiting.id,
      _action: "start_review",
      _revision: waiting.revision,
    }),
    "wait review",
  );
  const wa = must(
    await acc.c.rpc("bank_claim_action", {
      _school: S,
      _id: waiting.id,
      _action: "awaiting_txn",
      _revision: wr.claim.revision,
    }),
    "wait status",
  );
  check(
    "52a valid attached claim without bank transaction remains awaiting_txn with no suggestion",
    wa.claim.status === "awaiting_txn" &&
      (await matches(waiting.id)).length === 0 &&
      (await admin.from("bank_transfer_claim_attachments").select("id").eq("claim_id", waiting.id))
        .data?.length === 1,
  );
  check(
    "52b proof alone cannot enter financial approval",
    !!err(
      await admin
        .from("bank_transfer_claims")
        .update({
          status: "pending_financial",
          revision: wa.claim.revision + 1,
        })
        .eq("id", waiting.id),
    ),
  );
  const tw = await txn("CLOSE-WAIT", 700);
  const mw = (await matches(waiting.id)).find(
    (x) => x.transaction_id === tw && x.status === "possible",
  );
  check(
    "52c matching suggestion appears only after the synthetic transaction arrives",
    !!mw && Number(mw.confidence) >= 70 && mw.evidence?.matched?.includes("ref"),
    await matches(waiting.id),
  );
  must(
    await acc.c.rpc("bank_match_run", {
      _school: S,
      _scope: { claim: waiting.id },
    }),
    "wait rerun 1",
  );
  must(
    await acc.c.rpc("bank_match_run", {
      _school: S,
      _scope: { claim: waiting.id },
    }),
    "wait rerun 2",
  );
  const waitMatches = await matches(waiting.id);
  const waitNotes =
    (
      await admin
        .from("notifications")
        .select("id,dedupe_key")
        .eq("user_id", guardian.id)
        .like("dedupe_key", "bank-match-%")
    ).data ?? [];
  check(
    "52d repeated runs create neither suggestions nor notifications duplicates",
    waitMatches.filter((x) => x.status === "possible").length === 1 && waitNotes.length === 1,
    {
      waitMatches: waitMatches.map((x) => ({
        id: x.id,
        status: x.status,
        txn: x.transaction_id,
      })),
      waitNotes,
    },
  );

  // 33: completion with corrected data re-runs the engine against an already-arrived transaction.
  const tc = await txn("CLOSE-COMPLETE", 850);
  const comp = await submit("WRONG-COMPLETE", "850.00", [
    { student_id: students[0]!, amount: "850.00" },
  ]);
  const cr = must(
    await acc.c.rpc("bank_claim_action", {
      _school: S,
      _id: comp.id,
      _action: "start_review",
      _revision: comp.revision,
    }),
    "complete review",
  );
  const ci = must(
    await acc.c.rpc("bank_claim_action", {
      _school: S,
      _id: comp.id,
      _action: "needs_info",
      _note: "صحح المرجع",
      _revision: cr.claim.revision,
    }),
    "needs info",
  );
  const completed = await submit(
    "CLOSE-COMPLETE",
    "850.00",
    [{ student_id: students[0]!, amount: "850.00" }],
    { claim_id: comp.id, base_revision: ci.claim.revision },
  );
  check(
    "33 completion updates data version and automatically creates the suggestion",
    completed.status === "under_review" &&
      (await matches(comp.id)).some((x) => x.transaction_id === tc && x.status === "possible"),
    await matches(comp.id),
  );

  // 34: the phase-04 simulator save path triggers the same engine on an isolated MOCK account.
  const simClaim = must(
    await admin
      .from("bank_transfer_claims")
      .insert({
        guardian_id: g,
        school_id: S,
        account_id: MOCK,
        request_key: crypto.randomUUID(),
        transfer_date: today,
        amount: 125,
        claimed_ref: "CLOSE-SIM",
      })
      .select("id")
      .single(),
    "sim claim",
  )!.id as string;
  const sim = must(
    await admin.rpc("_bank_simulator_save", {
      _account: MOCK,
      _p: {
        source: "mock",
        file_sha256: "b".repeat(64),
        scenarios: ["single"],
        rows: [
          {
            row_no: 1,
            bank_txn_id: `SIM-${stamp}`,
            bank_ref: "CLOSE-SIM",
            amount: "125.00",
            direction: "in",
            currency: "SAR",
            occurred_at: today,
          },
        ],
      },
      _actor: owner.id,
    }),
    "simulator",
  );
  const simMatches = await matches(simClaim);
  check(
    "34 simulator save automatically produces exactly one suggestion on MOCK only",
    sim.dry_run === false && simMatches.filter((x) => x.status === "possible").length === 1,
    sim,
  );
  const mockBank = (
    await admin
      .from("banks")
      .select("reference_unique")
      .eq("code", "MOCK")
      .is("org_id", null)
      .single()
  ).data;
  check(
    "11 declared-unique MOCK reference matches; non-unique SNB reference stays non-conclusive",
    mockBank?.reference_unique === true &&
      simMatches[0]?.evidence?.matched?.includes("ref") &&
      mw?.evidence?.warnings?.includes("ref_guardian_entered_uniqueness_unproven") &&
      !!mw?.evidence?.why_not_final,
    { mockBank, sim: simMatches[0]?.evidence, waiting: mw?.evidence },
  );

  // 77: principal grants are explicit, school-scoped, server-enforced and revocable in an open session.
  const anyMatch = mm!.id;
  check(
    "77a principal without matching grant cannot list/run/confirm",
    !!err(await pn.c.rpc("bank_match_list", { _school: S })) &&
      !!err(await pn.c.rpc("bank_match_run", { _school: S })) &&
      !!err(
        await pn.c.rpc("bank_match_action", {
          _match: anyMatch,
          _action: "confirm",
          _p: {},
        }),
      ),
  );
  check(
    "77b view-only principal can list but cannot run or confirm",
    !err(await pv.c.rpc("bank_match_list", { _school: S })) &&
      !!err(await pv.c.rpc("bank_match_run", { _school: S })) &&
      !!err(
        await pv.c.rpc("bank_match_action", {
          _match: anyMatch,
          _action: "confirm",
          _p: {},
        }),
      ),
  );
  check(
    "77c specifically granted principal can run/review, but another school stays forbidden",
    !err(await pr.c.rpc("bank_match_run", { _school: S, _scope: { txn: tm } })) &&
      !!err(await pr.c.rpc("bank_match_list", { _school: S2 })) &&
      !!err(await pr.c.rpc("bank_match_run", { _school: S2 })),
  );
  check(
    "77d central banking administration is not granted by school matching permissions",
    !!err(await pr.c.rpc("bank_admin_accounts", { _org: org, _f: {} })) &&
      !!err(await pr.c.rpc("bank_overview", { _org: org, _f: {} })) &&
      !!err(
        await pr.c.rpc("bank_account_save", {
          _p: {
            school_id: S2,
            bank: "SNB",
            iban: iban(stamp, 8, "10"),
            beneficiary: "تجاوز",
          },
        }),
      ),
  );
  const revoked = await owner.c.rpc("perm_override_set", {
    _org: org,
    _user: pv.id,
    _section: "bank_reconciliation",
    _action: "match_view",
    _effect: null,
    _scope: "branch",
    _reason: "سحب أثناء الجلسة",
  });
  check(
    "77e revoking the grant takes effect in the same open principal session",
    !revoked.error && !!err(await pv.c.rpc("bank_match_list", { _school: S })),
    revoked.error ?? "still allowed",
  );

  // 83/84/94: internal reasons stay internal, confirmations notify once, audit remains append-only.
  const reject = await submit("CLOSE-PRIVATE", "300.00", [
    { student_id: students[0]!, amount: "300.00" },
  ]);
  const tr = await txn("CLOSE-PRIVATE", 300);
  const mr = (await matches(reject.id)).find(
    (x) => x.transaction_id === tr && x.status === "possible",
  );
  must(
    await acc.c.rpc("bank_match_action", {
      _match: mr!.id,
      _action: "reject",
      _p: { reason: "ملاحظة داخلية حساسة للمراجعة" },
    }),
    "private reject",
  );
  const family = must(
    await guardian.c.rpc("bank_family_claim", { _id: reject.id }),
    "family private",
  );
  check(
    "83 internal rejection reason never appears in the guardian view",
    !JSON.stringify(family).includes("ملاحظة داخلية حساسة") &&
      !!err(await guardian.c.rpc("bank_match_detail", { _match: mr!.id })),
  );
  must(
    await acc.c.rpc("bank_match_action", {
      _match: mw!.id,
      _action: "confirm",
      _p: { idem_key: crypto.randomUUID() },
    }),
    "confirm waiting",
  );
  must(
    await acc.c.rpc("bank_match_run", {
      _school: S,
      _scope: { claim: waiting.id },
    }),
    "post confirm run",
  );
  check(
    "84 one internal guardian notification per confirmed match despite reruns",
    (
      await admin
        .from("notifications")
        .select("id")
        .eq("user_id", guardian.id)
        .eq("dedupe_key", `bank-match-${mw!.id}`)
    ).data?.length === 1,
  );
  const audit = (await admin.from("bank_events").select("id").eq("entity_id", mw!.id).limit(1))
    .data?.[0]?.id;
  check(
    "94 matching audit and claim events are sealed against update/delete",
    !!audit &&
      !!err(await admin.from("bank_events").delete().eq("id", audit)) &&
      !!err(await admin.from("bank_transfer_claim_events").delete().eq("claim_id", waiting.id)),
  );
  check("FIN no financial table changed in any closure scenario", fp() === before);
} catch (e) {
  bad++;
  console.error("FATAL", (e as Error).message);
} finally {
  await retire();
}
console.log(`\n${ok} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
