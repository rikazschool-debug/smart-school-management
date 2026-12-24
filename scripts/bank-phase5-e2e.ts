import "./lib/user-pool.ts";
// Banking phase 05 acceptance on the TEST database only. No payments, receipts, allocations, bank/Wafeq calls or external messages.
// Run: NODE_PATH=node_modules bun scripts/bank-phase5-e2e.ts [--keep|--teardown]
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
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
const F = "/tmp/browser/bank-phase5/fixture.json";
const must = <T>(r: { data: T; error: unknown }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
const err = (r: unknown) => String(r.error?.message ?? "");
let ok = 0,
  bad = 0;
const check = (name: string, condition: boolean, evidence?: unknown) => {
  if (condition) {
    ok++;
  } else {
    bad++;
  }
  console.log(condition ? "PASS" : "FAIL", name, condition ? "" : JSON.stringify(evidence));
};
function iban(stamp: number, n: number, bank = "99") {
  const bban = `${bank}${String(stamp).slice(-13)}${String(n).padStart(5, "0")}`;
  const rearranged = `${bban}281000`;
  let rem = 0;
  for (const d of rearranged) rem = (rem * 10 + Number(d)) % 97;
  return `SA${String(98 - rem).padStart(2, "0")}${bban}`;
}
async function removeTree(bucket: string, prefix: string) {
  const listed = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
  if (listed.error) return;
  const files = (listed.data ?? []).filter((x) => x.id).map((x) => `${prefix}/${x.name}`);
  if (files.length) await admin.storage.from(bucket).remove(files);
  for (const folder of (listed.data ?? []).filter((x) => !x.id))
    await removeTree(bucket, `${prefix}/${folder.name}`);
}
async function retire(f: unknown) {
  for (const bucket of ["bank-claim-proofs", "bank-statements", "bank-logos"])
    await removeTree(bucket, f.org);
  await admin.from("organizations").update({ is_active: false }).eq("id", f.org);
  await admin.from("schools").update({ is_active: false }).eq("org_id", f.org);
  for (const u of Object.values<unknown>(f.users))
    await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
}
if (process.argv[2] === "--teardown") {
  if (!existsSync(F)) throw new Error("no phase5 fixture");
  await retire(JSON.parse(readFileSync(F, "utf8")));
  console.log("sealed synthetic organization retired; append-only banking evidence retained");
  process.exit(0);
}
const stamp = Date.now(),
  pw = "Test-" + crypto.randomUUID(),
  users: Record<string, { id: string; email: string }> = {},
  sessions: Record<string, unknown> = {};
let org = "",
  claim1 = "",
  claim2 = "",
  claimOther = "",
  mockAccount = "";
async function user(tag: string) {
  const email = `bank5-${tag}-${stamp}@rikaz.test`;
  const u = must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: `اختبار ${tag}` },
    }),
    `user ${tag}`,
  );
  users[tag] = { id: u.user.id, email };
  const c = client();
  must(await c.auth.signInWithPassword({ email, password: pw }), `signin ${tag}`);
  sessions[tag] = c;
  return { id: u.user.id as string, c };
}
async function fingerprints() {
  const out: Record<string, { count: number | null; amount: string | null }> = {};
  for (const t of [
    "sf_collections",
    "sf_receipts",
    "sf_obligations",
    "sf_credit_moves",
    "sf_allocations",
  ]) {
    const columns =
      t === "sf_receipts"
        ? "id"
        : t === "sf_allocations"
          ? "collection_id,obligation_id,amount"
          : "id,amount";
    const { data, count, error } = await admin.from(t).select(columns, { count: "exact" });
    if (error) throw error;
    out[t] = {
      count,
      amount:
        t === "sf_receipts"
          ? null
          : (data ?? []).reduce((sum, row) => sum + Number(row.amount ?? 0), 0).toFixed(2),
    };
  }
  return out;
}
try {
  const before = await fingerprints();
  const owner = await user("owner"),
    guardian = await user("guardian"),
    other = await user("other"),
    accountant = await user("accountant"),
    principal = await user("principal"),
    teacher = await user("teacher");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار إثبات حوالات ${stamp}`,
      _school_name: "مدرسة إثبات الحوالة 1",
    }),
    "org",
  ) as string;
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "S")!
    .id as string;
  const S2 = must(
    await admin
      .from("schools")
      .insert({ org_id: org, name: "مدرسة إثبات الحوالة 2" })
      .select("id")
      .single(),
    "S2",
  )!.id as string;
  for (const [u, role, school] of [
    [guardian, "guardian", S],
    [other, "guardian", S],
    [accountant, "teacher", S],
    [principal, "principal", S],
    [teacher, "teacher", S],
  ] as const)
    must(
      await admin
        .from("memberships")
        .insert({ user_id: u.id, org_id: org, school_id: school, role }),
      `membership ${role}`,
    );
  const IB1 = iban(stamp, 1, "10"),
    IB2 = iban(stamp, 2, "10"),
    IBMock = iban(stamp, 4);
  const account = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "SNB",
        iban: IB1,
        beneficiary: "مستفيد اصطناعي أول",
        visible_to_guardian: true,
      },
    }),
    "SNB account",
  ) as string;
  const account2 = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S2,
        bank: "SNB",
        iban: IB2,
        beneficiary: "مستفيد اصطناعي ثان",
        visible_to_guardian: true,
      },
    }),
    "SNB account2",
  ) as string;
  mockAccount = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "MOCK",
        iban: IBMock,
        beneficiary: "محاكاة اصطناعية",
        synthetic: true,
      },
    }),
    "mock account",
  ) as string;
  check(
    "01 IBAN MOD-97 and bank code are enforced",
    !!err(
      await owner.c.rpc("bank_account_save", {
        _p: {
          school_id: S,
          bank: "SNB",
          iban: iban(stamp, 5, "80"),
          beneficiary: "خطأ",
        },
      }),
    ).includes("bank code"),
  );
  check(
    "02 MOCK is always synthetic and real banks cannot be synthetic",
    !!err(
      await owner.c.rpc("bank_account_save", {
        _p: {
          school_id: S,
          bank: "MOCK",
          iban: iban(stamp, 6),
          beneficiary: "خطأ",
        },
      }),
    ) &&
      !!err(
        await owner.c.rpc("bank_account_save", {
          _p: {
            school_id: S,
            bank: "SNB",
            iban: iban(stamp, 7, "10"),
            beneficiary: "خطأ",
            synthetic: true,
          },
        }),
      ),
  );
  const legacyIban = iban(stamp, 3, "80");
  must(
    await admin.from("fin_branch_pay").upsert({
      org_id: org,
      school_id: S2,
      banks: [{ bank: "مصرف الراجحي النصي", holder: "حساب قديم", iban: legacyIban }],
      links: [],
    }),
    "legacy",
  );
  const mkStudent = async (school: string, name: string) =>
    must(
      await admin
        .from("students")
        .insert({ school_id: school, full_name: name, status: "active" })
        .select("id")
        .single(),
      `student ${name}`,
    )!.id as string;
  const st1 = await mkStudent(S, "طالب اصطناعي أول"),
    st2 = await mkStudent(S, "طالب اصطناعي ثان"),
    st3 = await mkStudent(S2, "طالب المدرسة الثانية"),
    stX = await mkStudent(S, "طالب ولي آخر"),
    unlinked = await mkStudent(S, "طالب غير مرتبط");
  const g1 = must(
    await admin
      .from("guardians")
      .insert({
        school_id: S,
        user_id: guardian.id,
        full_name: "ولي اصطناعي أول",
      })
      .select("id")
      .single(),
    "guardian",
  )!.id as string;
  const g1b = must(
    await admin
      .from("guardians")
      .insert({
        school_id: S2,
        user_id: guardian.id,
        full_name: "ولي اصطناعي أول",
      })
      .select("id")
      .single(),
    "guardian branch",
  )!.id as string;
  const g2 = must(
    await admin
      .from("guardians")
      .insert({ school_id: S, user_id: other.id, full_name: "ولي اصطناعي ثان" })
      .select("id")
      .single(),
    "guardian2",
  )!.id as string;
  for (const [student, gid] of [
    [st1, g1],
    [st2, g1],
    [st3, g1b],
    [stX, g2],
  ] as const)
    must(
      await admin.from("student_guardians").insert({
        school_id: (await admin.from("students").select("school_id").eq("id", student).single())
          .data!.school_id,
        student_id: student,
        guardian_id: gid,
        relationship: "father",
        verified: true,
        can_follow: true,
      }),
      "student guardian",
    );
  must(
    await owner.c.rpc("perm_apply", {
      _org: org,
      _user: accountant.id,
      _changes: {
        overrides: ["claim_view", "claim_review", "claim_info", "claim_reject", "claim_files"].map(
          (action) => ({
            section: "bank_reconciliation",
            action,
            effect: "grant",
            scope: "branch",
          }),
        ),
      },
      _reason: "اختبار مراجعة إثبات الحوالة",
    }),
    "accountant grants",
  );
  must(
    await owner.c.rpc("perm_apply", {
      _org: org,
      _user: principal.id,
      _changes: {
        overrides: [
          {
            section: "bank_reconciliation",
            action: "claim_view",
            effect: "grant",
            scope: "branch",
          },
        ],
      },
      _reason: "اختبار العرض فقط",
    }),
    "principal grant",
  );
  const fa = must(await guardian.c.rpc("bank_family_accounts"), "family accounts") as unknown[];
  check(
    "03 guardian sees structured accounts for both schools and legacy fallback",
    fa.some((a) => a.account_id === account) &&
      fa.some((a) => a.account_id === account2) &&
      fa.some((a) => a.iban === legacyIban && !a.proof_enabled),
    fa,
  );
  check(
    "04 synthetic MOCK account is never exposed to guardians",
    !fa.some((a) => a.account_id === mockAccount),
  );
  const otherAccounts = must(
    await other.c.rpc("bank_family_accounts"),
    "other accounts",
  ) as unknown[];
  check(
    "05 second guardian sees only his children's school accounts",
    otherAccounts.some((a) => a.account_id === account) &&
      !otherAccounts.some((a) => a.account_id === account2),
  );
  check(
    "06 signed-out and non-guardian staff cannot list family accounts",
    !!err(await client().rpc("bank_family_accounts")) &&
      !!err(await teacher.c.rpc("bank_family_accounts")),
  );
  const options = must(
    await guardian.c.rpc("bank_family_claim_options", { _account: account }),
    "options",
  );
  check(
    "07 options include only authorized children in the account school",
    options.children.length === 2 && options.children.every((c) => [st1, st2].includes(c.id)),
    options.children,
  );
  check(
    "08 another guardian receives only his own child",
    (
      must(await other.c.rpc("bank_family_claim_options", { _account: account }), "other options")
        .children as unknown[]
    ).every((c) => c.id === stX),
  );
  const today = new Date().toISOString().slice(0, 10),
    png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
  const digest = async (bytes: Uint8Array) =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  const hash1 = await digest(png),
    file1 = {
      name: "proof.png",
      size: png.length,
      sha256: hash1,
      mime: "image/png",
    };
  const base = (
    key: string,
    amount = "1000.00",
    ref = "REF-001",
    allocations = [
      { student_id: st1, kind: "tuition", amount: "600.00" },
      { student_id: st2, kind: "transport", amount: "300.00" },
    ],
  ) => ({
    account_id: account,
    request_key: key,
    amount,
    transfer_date: today,
    transfer_time: "10:30",
    sender_bank: "بنك اصطناعي",
    payer_name: "محول اصطناعي",
    payer_account: "123456789012",
    claimed_ref: ref,
    guardian_note: "إثبات اختباري",
    remainder_kind: "unassigned",
    allocations,
  });
  const key1 = crypto.randomUUID();
  const guardianDevice2 = client();
  must(
    await guardianDevice2.auth.signInWithPassword({
      email: users.guardian.email,
      password: pw,
    }),
    "second guardian device",
  );
  const beginAttempts = await Promise.all(
    [guardian.c, guardianDevice2, guardian.c, guardianDevice2, guardian.c, guardianDevice2].map(
      (c) => c.rpc("bank_claim_begin", { _p: base(key1), _files: [file1] }),
    ),
  );
  const firstBegin = beginAttempts[0];
  if (!firstBegin || firstBegin.error)
    throw new Error(`begin1: ${firstBegin?.error?.message ?? "missing response"}`);
  const begin1 = firstBegin.data;
  const draftRaw = must(
    await admin.from("bank_claim_drafts").select("payload").eq("id", begin1.draft_id).single(),
    "draft",
  )!.payload;
  check(
    "09 draft stores payer account encrypted, never raw",
    !JSON.stringify(draftRaw).includes("123456789012") &&
      !!draftRaw.payer_account_enc &&
      draftRaw.payer_account_masked === "****9012",
    draftRaw,
  );
  const path1 = `${org}/${S}/${begin1.draft_id}/${crypto.randomUUID()}.png`;
  must(
    await admin.storage.from("bank-claim-proofs").upload(path1, png, { contentType: "image/png" }),
    "upload1",
  );
  const finishAttempts = await Promise.all(
    [guardian.c, guardianDevice2, guardian.c, guardianDevice2, guardian.c, guardianDevice2].map(
      (c) =>
        c.rpc("bank_claim_finish", {
          _draft: begin1.draft_id,
          _paths: [{ ...file1, path: path1 }],
        }),
    ),
  );
  const firstFinish = finishAttempts[0];
  if (!firstFinish || firstFinish.error)
    throw new Error(`finish1: ${firstFinish?.error?.message ?? "missing response"}`);
  const finish1 = firstFinish.data;
  claim1 = finish1.id;
  check(
    "10 valid submission receives readable BC number and submitted status",
    /^BC-\d{4}-\d{8}$/.test(finish1.claim_no) && finish1.status === "submitted",
    finish1,
  );
  const stored1 = must(
    await admin
      .from("bank_transfer_claims")
      .select("amount,claimed_ref,payer_account_masked,status")
      .eq("id", claim1)
      .single(),
    "claim1",
  );
  check(
    "11 amount, reference and masked payer are stored without changing status",
    Number(stored1.amount) === 1000 &&
      stored1.claimed_ref === "REF-001" &&
      stored1.payer_account_masked === "****9012" &&
      stored1.status === "submitted",
    stored1,
  );
  const repeatBegin = must(
    await guardian.c.rpc("bank_claim_begin", {
      _p: base(key1),
      _files: [file1],
    }),
    "repeat begin",
  );
  const repeatFinish = must(
    await guardian.c.rpc("bank_claim_finish", {
      _draft: begin1.draft_id,
      _paths: [{ ...file1, path: path1 }],
    }),
    "repeat finish",
  );
  check(
    "12 concurrent devices and retries share one idempotent result",
    repeatBegin.complete &&
      repeatBegin.claim.id === claim1 &&
      repeatFinish.id === claim1 &&
      beginAttempts.every((r) => !r.error && r.data?.draft_id === begin1.draft_id) &&
      finishAttempts.every((r) => !r.error && r.data?.id === claim1),
    {
      begins: beginAttempts.map((r) => r.error ?? r.data),
      finishes: finishAttempts.map((r) => r.error ?? r.data),
    },
  );
  check(
    "13 idempotent retries create exactly one claim",
    (
      await admin
        .from("bank_transfer_claims")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org)
    ).count === 1,
  );
  check(
    "14 request key cannot be reused with different content",
    !!err(
      await guardian.c.rpc("bank_claim_begin", {
        _p: base(key1, "999.00"),
        _files: [file1],
      }),
    ),
  );
  check(
    "15 attachment path and metadata token are bound to the draft",
    !!err(
      await guardian.c.rpc("bank_claim_finish", {
        _draft: crypto.randomUUID(),
        _paths: [{ ...file1, path: path1 }],
      }),
    ),
  );
  const alloc1 =
    (await admin.from("bank_transfer_claim_allocations").select("*").eq("claim_id", claim1)).data ??
    [];
  const att1 =
    (await admin.from("bank_transfer_claim_attachments").select("*").eq("claim_id", claim1)).data ??
    [];
  check(
    "16 proposed allocations and versioned attachment are saved",
    alloc1.length === 2 && att1.length === 1 && att1[0].version === 1,
  );
  const noActualAllocation = await admin
    .from("sf_allocations")
    .select("collection_id", { count: "exact", head: true });
  check(
    "17 original financial tables receive no actual allocation",
    !noActualAllocation.error && noActualAllocation.count === before.sf_allocations?.count,
    { expected: before.sf_allocations, actual: noActualAllocation },
  );
  const badPayloads: [string, unknown, unknown][] = [
    [
      "18 cross-school child is refused",
      base(crypto.randomUUID(), "100.00", "X", [
        { student_id: st3, kind: "tuition", amount: "100.00" },
      ]),
      [file1],
    ],
    [
      "19 unlinked child is refused",
      base(crypto.randomUUID(), "100.00", "X", [
        { student_id: unlinked, kind: "tuition", amount: "100.00" },
      ]),
      [file1],
    ],
    [
      "20 allocation above transfer amount is refused",
      base(crypto.randomUUID(), "100.00", "X", [
        { student_id: st1, kind: "tuition", amount: "100.01" },
      ]),
      [file1],
    ],
    [
      "21 future transfer date is refused",
      {
        ...base(crypto.randomUUID(), "100.00", "X", [
          { student_id: st1, kind: "tuition", amount: "100.00" },
        ]),
        transfer_date: "2099-01-01",
      },
      [file1],
    ],
    [
      "22 residual proposed credit requires a child",
      {
        ...base(crypto.randomUUID(), "100.00", "X", [
          { student_id: st1, kind: "tuition", amount: "50.00" },
        ]),
        remainder_kind: "credit_proposed",
      },
      [file1],
    ],
    [
      "23 more than three attachments are refused",
      base(crypto.randomUUID()),
      [file1, file1, file1, file1],
    ],
    ["24 attachment over 5MB is refused", base(crypto.randomUUID()), [{ ...file1, size: 5242881 }]],
    [
      "25 unsafe attachment type is refused",
      base(crypto.randomUUID()),
      [{ ...file1, mime: "image/svg+xml" }],
    ],
  ];
  for (const [name, p, files] of badPayloads)
    check(
      name as string,
      !!err(await guardian.c.rpc("bank_claim_begin", { _p: p, _files: files })),
    );
  const key2 = crypto.randomUUID(),
    begin2 = must(
      await guardian.c.rpc("bank_claim_begin", {
        _p: base(key2, "500.00", "REF-001", [
          { student_id: st1, kind: "tuition", amount: "500.00" },
        ]),
        _files: [file1],
      }),
      "begin2",
    );
  const path2 = `${org}/${S}/${begin2.draft_id}/${crypto.randomUUID()}.png`;
  must(
    await admin.storage.from("bank-claim-proofs").upload(path2, png, { contentType: "image/png" }),
    "upload2",
  );
  claim2 = must(
    await guardian.c.rpc("bank_claim_finish", {
      _draft: begin2.draft_id,
      _paths: [{ ...file1, path: path2 }],
    }),
    "finish2",
  ).id;
  const dup2 = must(
    await admin
      .from("bank_transfer_claims")
      .select("duplicate_suspected,status")
      .eq("id", claim2)
      .single(),
    "dup2",
  );
  check(
    "26 repeated reference and receipt raise suspicion without auto-merging",
    dup2.duplicate_suspected && dup2.status === "submitted" && claim2 !== claim1,
    dup2,
  );
  const otherBytes = new TextEncoder().encode("synthetic other proof"),
    hashOther = await digest(otherBytes),
    fileOther = {
      name: "other.png",
      size: otherBytes.length,
      sha256: hashOther,
      mime: "image/png",
    };
  const otherPayload = {
    ...base(crypto.randomUUID(), "500.00", "REF-001", [
      { student_id: stX, kind: "tuition", amount: "500.00" },
    ]),
  };
  const beginOther = must(
    await other.c.rpc("bank_claim_begin", {
      _p: otherPayload,
      _files: [fileOther],
    }),
    "begin other",
  );
  const pathOther = `${org}/${S}/${beginOther.draft_id}/${crypto.randomUUID()}.png`;
  must(
    await admin.storage
      .from("bank-claim-proofs")
      .upload(pathOther, otherBytes, { contentType: "image/png" }),
    "upload other",
  );
  claimOther = must(
    await other.c.rpc("bank_claim_finish", {
      _draft: beginOther.draft_id,
      _paths: [{ ...fileOther, path: pathOther }],
    }),
    "finish other",
  ).id;
  check(
    "27 similar claim from another guardian is flagged, not rejected",
    (
      await admin
        .from("bank_transfer_claims")
        .select("duplicate_suspected")
        .eq("id", claimOther)
        .single()
    ).data?.duplicate_suspected === true,
  );
  check(
    "28 guardian cannot read another guardian's claim or attachment",
    !!err(await other.c.rpc("bank_family_claim", { _id: claim1 })) &&
      !!err(
        await other.c.rpc("bank_claim_attachment_read", {
          _claim: claim1,
          _attachment: att1[0].id,
        }),
      ),
  );
  check(
    "29 guardian cannot cancel another guardian's claim",
    !!err(
      await other.c.rpc("bank_family_claim_cancel", {
        _id: claim1,
        _revision: 1,
      }),
    ),
  );
  check(
    "30 teacher without claim grant cannot list claims",
    !!err(await teacher.c.rpc("bank_claim_list", { _school: S, _f: {} })),
  );
  check(
    "31 principal with view-only grant can list but cannot review",
    !(await principal.c.rpc("bank_claim_list", { _school: S, _f: {} })).error &&
      !!err(
        await principal.c.rpc("bank_claim_action", {
          _school: S,
          _id: claim1,
          _action: "start_review",
          _revision: 1,
        }),
      ),
  );
  const accList = must(
    await accountant.c.rpc("bank_claim_list", { _school: S, _f: {} }),
    "accountant list",
  ) as unknown[];
  check(
    "32 accountant with claim-only grants sees claims without statement-import access",
    accList.length === 3 &&
      !!err(
        await accountant.c.rpc("bank_import_preview", {
          _account: account,
          _p: { source: "csv", file_sha256: hash1, rows: [] },
        }),
      ),
  );
  const otherDetail = must(
    await accountant.c.rpc("bank_claim_detail", {
      _school: S,
      _id: claimOther,
    }),
    "other detail",
  );
  check(
    "33 cross-guardian suspicion reveals no other guardian's related claim details",
    otherDetail.related.length === 0 && !JSON.stringify(otherDetail).includes("123456789012"),
  );
  check(
    "34 stale revision cannot start review",
    !!err(
      await accountant.c.rpc("bank_claim_action", {
        _school: S,
        _id: claim1,
        _action: "start_review",
        _revision: 99,
      }),
    ),
  );
  const reviewed = must(
    await accountant.c.rpc("bank_claim_action", {
      _school: S,
      _id: claim1,
      _action: "start_review",
      _revision: 1,
    }),
    "start review",
  );
  check(
    "35 accountant can start review within the allowed transition",
    reviewed.claim.status === "under_review",
  );
  await accountant.c.rpc("bank_claim_action", {
    _school: S,
    _id: claim1,
    _action: "internal_note",
    _note: "ملاحظة داخلية سرية",
    _revision: reviewed.claim.revision,
  });
  const familyBefore = must(
    await guardian.c.rpc("bank_family_claim", { _id: claim1 }),
    "family detail",
  );
  check(
    "36 internal note never appears to guardian",
    !JSON.stringify(familyBefore).includes("ملاحظة داخلية سرية"),
  );
  const noted = must(
    await accountant.c.rpc("bank_claim_action", {
      _school: S,
      _id: claim1,
      _action: "guardian_note",
      _note: "ملاحظة ظاهرة لولي الأمر",
      _revision: reviewed.claim.revision + 1,
    }),
    "guardian note",
  );
  const familyNoted = must(
    await guardian.c.rpc("bank_family_claim", { _id: claim1 }),
    "family noted",
  );
  check(
    "37 guardian receives public note and internal notification",
    JSON.stringify(familyNoted).includes("ملاحظة ظاهرة لولي الأمر") &&
      (
        await admin
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", guardian.id)
          .eq("kind", "bank_claim")
      ).count! >= 1,
  );
  const needs = must(
    await accountant.c.rpc("bank_claim_action", {
      _school: S,
      _id: claim1,
      _action: "needs_info",
      _note: "أرفق نسخة أوضح",
      _revision: noted.claim.revision,
    }),
    "needs info",
  );
  check(
    "38 request-info state is visible and reason is required",
    needs.claim.status === "needs_info" &&
      !!err(
        await accountant.c.rpc("bank_claim_action", {
          _school: S,
          _id: claim1,
          _action: "needs_info",
          _revision: needs.claim.revision,
        }),
      ),
  );
  const completeKey = crypto.randomUUID(),
    completePayload = {
      ...base(completeKey, "1000.00", "REF-COMPLETE", [
        { student_id: st1, kind: "tuition", amount: "700.00" },
        { student_id: st2, kind: "previous", amount: "200.00" },
      ]),
      claim_id: claim1,
      base_revision: needs.claim.revision,
    };
  const beginComplete = must(
    await guardian.c.rpc("bank_claim_begin", {
      _p: completePayload,
      _files: [file1],
    }),
    "begin complete",
  );
  const pathComplete = `${org}/${S}/${beginComplete.draft_id}/${crypto.randomUUID()}.png`;
  must(
    await admin.storage
      .from("bank-claim-proofs")
      .upload(pathComplete, png, { contentType: "image/png" }),
    "upload complete",
  );
  const completed = must(
    await guardian.c.rpc("bank_claim_finish", {
      _draft: beginComplete.draft_id,
      _paths: [{ ...file1, path: pathComplete }],
    }),
    "finish complete",
  );
  const versions = await admin
    .from("bank_transfer_claim_attachments")
    .select("version")
    .eq("claim_id", claim1);
  check(
    "39 completion returns to review and preserves versioned evidence",
    completed.status === "under_review" &&
      versions.data?.some((v) => v.version === 2) &&
      versions.data.length === 2,
    versions.data,
  );
  const waiting = must(
    await accountant.c.rpc("bank_claim_action", {
      _school: S,
      _id: claim1,
      _action: "awaiting_txn",
      _revision:
        completed.status === "under_review"
          ? (await admin.from("bank_transfer_claims").select("revision").eq("id", claim1).single())
              .data!.revision
          : 0,
    }),
    "awaiting",
  );
  const rejected = must(
    await accountant.c.rpc("bank_claim_action", {
      _school: S,
      _id: claim1,
      _action: "reject",
      _note: "سبب اصطناعي",
      _revision: waiting.claim.revision,
    }),
    "reject",
  );
  check(
    "40 awaiting-arrival and reasoned rejection are the final staff actions",
    rejected.claim.status === "rejected",
  );
  check(
    "41 approve, match and financial allocation actions are refused",
    !!err(
      await accountant.c.rpc("bank_claim_action", {
        _school: S,
        _id: claim1,
        _action: "approve",
        _revision: rejected.claim.revision,
      }),
    ) &&
      !!err(
        await admin.from("bank_transfer_claims").update({ status: "approved" }).eq("id", claim1),
      ),
  );
  const keyCancel = crypto.randomUUID(),
    beginCancel = must(
      await guardian.c.rpc("bank_claim_begin", {
        _p: base(keyCancel, "200.00", "CANCEL-1", [
          { student_id: st1, kind: "tuition", amount: "200.00" },
        ]),
        _files: [file1],
      }),
      "begin cancel",
    );
  const pathCancel = `${org}/${S}/${beginCancel.draft_id}/${crypto.randomUUID()}.png`;
  must(
    await admin.storage
      .from("bank-claim-proofs")
      .upload(pathCancel, png, { contentType: "image/png" }),
    "upload cancel",
  );
  const cancelledFinish = must(
    await guardian.c.rpc("bank_claim_finish", {
      _draft: beginCancel.draft_id,
      _paths: [{ ...file1, path: pathCancel }],
    }),
    "finish cancel",
  );
  const cancelledId = cancelledFinish.id;
  check(
    "42 guardian cancels a submitted claim with the current revision",
    !(
      await guardian.c.rpc("bank_family_claim_cancel", {
        _id: cancelledId,
        _revision: cancelledFinish.revision,
      })
    ).error &&
      (await admin.from("bank_transfer_claims").select("status").eq("id", cancelledId).single())
        .data?.status === "cancelled",
  );
  const resubmit = must(
    await guardian.c.rpc("bank_claim_begin", {
      _p: base(crypto.randomUUID(), "200.00", "CANCEL-1", [
        { student_id: st1, kind: "tuition", amount: "200.00" },
      ]),
      _files: [file1],
    }),
    "resubmit draft",
  );
  check(
    "43 rejected or cancelled transfer can be resubmitted with a new key",
    !!resubmit.draft_id && resubmit.draft_id !== beginCancel.draft_id,
  );
  const simPayload = {
    source: "mock",
    file_sha256: await digest(new TextEncoder().encode("sim" + stamp)),
    scenarios: ["single"],
    rows: [
      {
        row_no: 1,
        bank_txn_id: `SIM-${stamp}`,
        bank_ref: `SIM-${stamp}`,
        amount: "100.00",
        direction: "in",
        currency: "SAR",
        occurred_at: today,
        raw: { synthetic: true },
      },
    ],
  };
  check(
    "44 simulator save is service-only and refuses real school accounts",
    !!err(
      await owner.c.rpc("_bank_simulator_save", {
        _account: mockAccount,
        _p: simPayload,
        _actor: owner.id,
      }),
    ) &&
      !!err(
        await admin.rpc("_bank_simulator_save", {
          _account: account,
          _p: simPayload,
          _actor: owner.id,
        }),
      ),
  );
  const sim = must(
    await admin.rpc("_bank_simulator_save", {
      _account: mockAccount,
      _p: simPayload,
      _actor: owner.id,
    }),
    "sim save",
  );
  check(
    "45 simulator save creates an isolated synthetic bank transaction only",
    sim.dry_run === false &&
      (
        await admin
          .from("bank_transactions")
          .select("id", { count: "exact", head: true })
          .eq("account_id", mockAccount)
      ).count === 1 &&
      (
        await admin
          .from("bank_transactions")
          .select("id", { count: "exact", head: true })
          .eq("account_id", account)
      ).count === 0,
  );
  const refRows = [
    {
      row_no: 1,
      bank_txn_id: "A",
      bank_ref: "SAME",
      amount: "100.00",
      direction: "in",
      currency: "SAR",
      occurred_at: today,
    },
    {
      row_no: 2,
      bank_txn_id: "B",
      bank_ref: "SAME",
      amount: "100.00",
      direction: "in",
      currency: "SAR",
      occurred_at: today,
    },
  ];
  const refValidation = must(
    await admin.rpc("_bank_import_validate", {
      _account: account,
      _p: { source: "csv", file_sha256: hash1, rows: refRows },
    }),
    "ref validation",
  );
  check(
    "46 same reference at non-unique SNB becomes review, never confirmed duplicate",
    refValidation.rows[1].classification === "review" &&
      refValidation.rows[1].reason_code === "reference_not_unique",
    refValidation.rows,
  );
  const mockValidation = must(
    await admin.rpc("_bank_import_validate", {
      _account: mockAccount,
      _p: { source: "mock", file_sha256: hash1, rows: refRows },
    }),
    "mock validation",
  );
  check(
    "47 declared-unique MOCK reference and same data remain confirmed duplicate",
    mockValidation.rows[1].classification === "duplicate",
  );
  const directTables = await Promise.all(
    [
      "bank_transfer_claims",
      "bank_transfer_claim_allocations",
      "bank_transfer_claim_attachments",
      "bank_transfer_claim_events",
      "bank_claim_drafts",
    ].map((t) => guardian.c.from(t).select("*").limit(1)),
  );
  check(
    "48 all claim tables are RPC-only and sealed history cannot be deleted",
    directTables.every((r) => !!r.error) &&
      !!err(await admin.from("bank_transfer_claim_events").delete().eq("claim_id", claim1)) &&
      !!err(await admin.from("bank_transfer_claim_allocations").delete().eq("claim_id", claim1)),
  );
  const after = await fingerprints();
  check(
    "49 financial fingerprints remain unchanged: no payment, receipt, obligation or credit movement",
    JSON.stringify(before) === JSON.stringify(after),
    { before, after },
  );
  const actual = await admin
    .from("bank_accounts")
    .select(
      "school_id,beneficiary_name,iban,currency,is_active,visible_to_guardian,connection_status,is_synthetic,legacy_fin_pay_index,banks!inner(code)",
    )
    .eq("org_id", "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074");
  const expected = [
    {
      school_id: "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427",
      iban: "SA7280000365608011077772",
      code: "RJHI",
      beneficiary_name: "مدرسة الضاحية الأهلية للبنات",
    },
    {
      school_id: "94274676-8c78-497b-8ea5-b762403c0e48",
      iban: "SA8110000001400005331307",
      code: "SNB",
      beneficiary_name: "مدرسة الضاحية الأهلية",
    },
    {
      school_id: "cea2f42d-1d29-4218-9200-4d0ff11fc6ef",
      iban: "SA1510000001400003450210",
      code: "SNB",
      beneficiary_name: "مدرسة قناديل الشرق الأهلية",
    },
    {
      school_id: "de63e722-3005-4897-8f89-f13c47d94378",
      iban: "SA1210000017900000149402",
      code: "SNB",
      beneficiary_name: "مدرسة أجيال المعالي الأهلية",
    },
  ];
  const legacy = await admin
    .from("fin_branch_pay")
    .select("school_id,banks")
    .in("school_id", [expected[0]!.school_id, expected[3]!.school_id]);
  const legacyRows = (legacy.data ?? []).flatMap((r) =>
    (r.banks as unknown[]).map((b) => ({ ...b, school_id: r.school_id })),
  );
  const girlsLegacy = legacyRows.find(
    (r) => r.school_id === expected[0]!.school_id && r.iban === expected[0]!.iban,
  );
  const ajyalLegacy = legacyRows.find(
    (r) => r.school_id === expected[3]!.school_id && r.iban === expected[0]!.iban,
  );
  const approvedAccounts =
    actual.data?.length === 4 &&
    expected.every(
      (x) =>
        actual.data?.filter(
          (a) =>
            a.school_id === x.school_id &&
            a.iban === x.iban &&
            a.beneficiary_name === x.beneficiary_name &&
            a.banks?.code === x.code,
        ).length === 1,
    ) &&
    actual.data?.every(
      (a) =>
        a.is_active &&
        a.visible_to_guardian &&
        a.connection_status === "not_connected" &&
        !a.is_synthetic &&
        a.currency === "SAR",
    ) === true &&
    !!girlsLegacy &&
    !!ajyalLegacy &&
    actual.data?.find((a) => a.iban === expected[0]!.iban && a.school_id === expected[0]!.school_id)
      ?.legacy_fin_pay_index === 0 &&
    actual.data?.find((a) => a.school_id === expected[3]!.school_id)?.legacy_fin_pay_index === null;
  const simTransaction = must(
    await admin.from("bank_transactions").select("id").eq("account_id", mockAccount).single(),
    "sim transaction",
  )!.id as string;
  const simImport = must(
    await admin.from("bank_import_batches").select("id").eq("account_id", mockAccount).single(),
    "sim import",
  )!.id as string;
  await admin.from("organizations").update({ is_active: false }).eq("id", org);
  const retiredOverview = await owner.c.rpc("bank_overview", {
    _org: org,
    _f: {},
  });
  const retiredAdminAccounts = await owner.c.rpc("bank_admin_accounts", {
    _org: org,
    _f: {},
  });
  const retiredSync = await owner.c.rpc("bank_sync_log", { _org: org });
  const retiredAudit = await owner.c.rpc("bank_audit_list", {
    _org: org,
    _f: {},
  });
  const retiredRecon = await Promise.all([
    owner.c.rpc("bank_recon_accounts", { _school: S }),
    owner.c.rpc("bank_recon_overview", { _school: S, _f: {} }),
    owner.c.rpc("bank_recon_transactions", { _school: S, _f: {} }),
    owner.c.rpc("bank_recon_imports", { _school: S, _f: {} }),
    owner.c.rpc("bank_recon_transaction", { _school: S, _id: simTransaction }),
    owner.c.rpc("bank_recon_import_detail", { _school: S, _id: simImport }),
  ]);
  const retiredStaffClaims = await Promise.all([
    owner.c.rpc("bank_claim_overview", { _school: S }),
    owner.c.rpc("bank_claim_list", { _school: S, _f: {} }),
    owner.c.rpc("bank_claim_detail", { _school: S, _id: claim1 }),
  ]);
  const retiredFamilyAccounts = await guardian.c.rpc("bank_family_accounts");
  const retiredFamilyClaims = await guardian.c.rpc("bank_family_claims", {
    _f: {},
  });
  const retiredFamilyDetail = await guardian.c.rpc("bank_family_claim", {
    _id: claim1,
  });
  const retiredFamilyCancel = await guardian.c.rpc("bank_family_claim_cancel", {
    _id: claim2,
    _revision: 1,
  });
  const retiredFamilyAttachment = await guardian.c.rpc("bank_claim_attachment_read", {
    _claim: claim1,
    _attachment: att1[0].id,
  });
  const retiredFamilyOptions = await guardian.c.rpc("bank_family_claim_options", {
    _account: account,
  });
  const retiredFamilyBegin = await guardian.c.rpc("bank_claim_begin", {
    _p: base(crypto.randomUUID()),
    _files: [file1],
  });
  const retiredSimulator = await admin.rpc("_bank_simulator_run", {
    _account: mockAccount,
    _p: simPayload,
    _actor: owner.id,
  });
  await admin.from("organizations").update({ is_active: true }).eq("id", org);
  const restoredFamilyClaim = await guardian.c.rpc("bank_family_claim", {
    _id: claim2,
  });
  const zeroOverview =
    retiredOverview.data &&
    [
      "banks",
      "accounts",
      "schools",
      "active",
      "inactive",
      "connected",
      "pending",
      "conn_ok",
      "conn_stopped",
      "errors",
      "schools_without_accounts",
    ].every((k) => retiredOverview.data[k] === 0) &&
    retiredOverview.data.last_sync === null;
  check(
    "50 exact target accounts and retired exclusion across every operational surface",
    approvedAccounts &&
      !retiredOverview.error &&
      zeroOverview &&
      !retiredAdminAccounts.error &&
      retiredAdminAccounts.data?.length === 0 &&
      !retiredSync.error &&
      retiredSync.data?.length === 0 &&
      !retiredAudit.error &&
      retiredAudit.data?.length > 0 &&
      retiredRecon.every((r) => !!r.error) &&
      retiredStaffClaims.every((r) => !!r.error) &&
      !retiredFamilyAccounts.error &&
      retiredFamilyAccounts.data?.length === 0 &&
      !retiredFamilyClaims.error &&
      retiredFamilyClaims.data?.length === 0 &&
      !!retiredFamilyDetail.error &&
      !!retiredFamilyCancel.error &&
      !!retiredFamilyAttachment.error &&
      !!retiredFamilyOptions.error &&
      !!retiredFamilyBegin.error &&
      !!retiredSimulator.error &&
      !restoredFamilyClaim.error &&
      restoredFamilyClaim.data?.claim?.status === "submitted",
    {
      actual,
      legacyRows,
      retiredOverview,
      retiredAdminAccounts,
      retiredSync,
      retiredRecon: retiredRecon.map((r) => r.error ?? r.data),
      retiredStaffClaims: retiredStaffClaims.map((r) => r.error ?? r.data),
      retiredFamilyAccounts,
      retiredFamilyClaims,
      retiredFamilyDetail: retiredFamilyDetail.error,
      retiredFamilyCancel: retiredFamilyCancel.error,
      retiredFamilyAttachment: retiredFamilyAttachment.error,
      retiredFamilyOptions: retiredFamilyOptions.error,
      retiredFamilyBegin: retiredFamilyBegin.error,
      retiredSimulator: retiredSimulator.error,
      restoredFamilyClaim: restoredFamilyClaim.error,
    },
  );
  if (process.argv[2] === "--keep") {
    mkdirSync("/tmp/browser/bank-phase5", { recursive: true });
    writeFileSync(
      F,
      JSON.stringify({
        org,
        schools: [S, S2],
        users,
        pw,
        accounts: { account, account2, mockAccount },
        students: { st1, st2, st3, stX },
        claims: { claim1, claim2, claimOther },
        stamp,
      }),
    );
    console.log("KEEP fixture", F);
  }
  console.log(`\n${ok} passed, ${bad} failed`);
} catch (e) {
  bad++;
  console.error("FATAL", (e as Error).message);
} finally {
  if (org && process.argv[2] !== "--keep") {
    await retire({ org, users });
    console.log("sealed synthetic organization retired; append-only banking evidence retained");
  }
}
if (bad) process.exitCode = 1;
