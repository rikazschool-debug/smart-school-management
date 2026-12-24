import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
const f = JSON.parse(readFileSync("/tmp/browser/payment-gateway/fixture.json", "utf8"));
const e = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = process.env["SUPABASE_URL"],
  sk = process.env["SUPABASE_SERVICE_ROLE_KEY"],
  pk = e["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (!url || new URL(url).hostname !== "czoaudsfbinpkwqsmhrd.supabase.co" || !sk || !pk)
  throw Error("Test only");
const admin = createClient(url, sk, { auth: { persistSession: false } });
const must = <T>(r: { data: T; error: unknown }, label: string): T => {
  if (r.error) throw Error(label);
  return r.data;
};
async function login(tag: string) {
  const c = createClient(url ?? "", pk ?? "", {
    auth: { persistSession: false },
  });
  must(await c.auth.signInWithPassword(f.users[tag]), "login");
  return c;
}
const owner = await login("owner"),
  guardian = await login("guardian"),
  accountant = await login("accountant");
let ok = 0,
  bad = 0;
function check(name: string, pass: boolean) {
  if (pass) {
    ok++;
  } else {
    bad++;
  }
  console.log(pass ? "PASS" : "FAIL", name);
}
for (const [student, name, school] of [
  [f.student, "بوابة تجربة أ", f.schools[0]],
  [f.studentB, "بوابة تجربة ب", f.schools[1]],
]) {
  const request = must(
    await admin
      .from("pg_requests")
      .select("*")
      .eq("student_id", student)
      .eq("status", "paid")
      .single(),
    "request",
  );
  const receipt = must(
    await guardian.rpc("sf_student_receipts", { _student: student }),
    "guardian receipts",
  ).find((r: Record<string, unknown>) => r["collection_id"] === request.collection_id);
  const snap = receipt?.snapshot;
  check(
    `${name}: frozen metadata and exact 400 SAR`,
    Number(snap?.amount) === 400 &&
      snap?.payment_gateway?.name === name &&
      snap.payment_gateway.transaction === request.transaction_id &&
      snap.payment_gateway.currency === "SAR" &&
      receipt.school_id === school,
  );
  check(
    `${name}: automatic snapshot has no human issuer`,
    snap && !("actor" in snap) && !("payer" in snap),
  );
  const fin = must(await guardian.rpc("sf_get", { _student: student }), "finance");
  check(
    `${name}: server balance 400 recorded / 600 remaining`,
    fin.obligations.some(
      (o: { balance: { recorded: number; remaining: number } }) =>
        o.balance.recorded === 400 && o.balance.remaining === 600,
    ),
  );
  check(
    `${name}: authorized finance reads retain metadata`,
    fin.collections.find((c: { id: string }) => c.id === request.collection_id)?.payment_gateway
      ?.name === name,
  );
  const payload = {
    _request: request.id,
    _status: "paid",
    _transaction: request.transaction_id,
    _reference: request.id,
    _amount: 400,
    _currency: "SAR",
  };
  const before = JSON.stringify(snap);
  const replay = await Promise.all(
    Array.from({ length: 5 }, () => admin.rpc("_pg_confirm", payload)),
  );
  check(
    `${name}: five repeated confirmations share collection`,
    replay.every((r) => !r.error && r.data?.collection_id === request.collection_id),
  );
  const rows = must(
    await admin.from("sf_receipts").select("snapshot").eq("collection_id", request.collection_id),
    "receipt replay",
  );
  check(
    `${name}: one immutable receipt after replay`,
    rows.length === 1 && JSON.stringify(rows[0]?.snapshot) === before,
  );
  const audit = must(
    await admin
      .from("pg_events")
      .select("id")
      .eq("request_id", request.id)
      .eq("event", "electronic_receipt_issued"),
    "audit",
  );
  check(`${name}: exactly one receipt-issuance audit event`, audit.length === 1);
  check(
    `${name}: mismatch refused before replay resolution`,
    !!(await admin.rpc("_pg_confirm", { ...payload, _amount: 401 })).error,
  );
}
const manual = must(
  await admin
    .from("sf_collections")
    .select("id,payment_gateway,created_by")
    .eq("student_id", f.otherStudent)
    .eq("method", "cash")
    .order("created_at", { ascending: false })
    .limit(1)
    .single(),
  "manual",
);
const manualReceipt = must(
  await accountant.rpc("sf_student_receipts", { _student: f.otherStudent }),
  "accountant receipts",
).find((r: Record<string, unknown>) => r["collection_id"] === manual.id);
check(
  "manual receipt preserves independent accountant identity",
  manual.created_by === f.users.accountant.id &&
    manual.payment_gateway === null &&
    manualReceipt?.snapshot?.actor === "محاسب السند اليدوي التجريبي",
);
check(
  "branch-A accountant cannot read school-B receipts",
  !!(await accountant.rpc("sf_student_receipts", { _student: f.studentB })).error,
);
const gu = must(
  await admin
    .from("guardians")
    .select("id")
    .eq("user_id", f.users.guardian.id)
    .eq("school_id", f.schools[0])
    .single(),
  "guardian",
);
must(
  await admin
    .from("student_guardians")
    .delete()
    .eq("student_id", f.otherStudent)
    .eq("guardian_id", gu.id),
  "remove extra test-only link",
);
check(
  "guardian cannot open unlinked child's receipt",
  !!(await guardian.rpc("sf_student_receipts", { _student: f.otherStudent })).error,
);
const direct = await guardian.from("sf_receipts").select("id").eq("collection_id", manual.id);
check(
  "guardian cannot read an unlinked receipt directly",
  !!direct.error || direct.data?.length === 0,
);
const b = must(
  await accountant.rpc("sf_transfer_submit", {
    _student: f.otherStudent,
    _request_key: crypto.randomUUID(),
    _p: {
      method: "bank",
      paid_at: "2026-12-06",
      ref: "isolated-bank-review",
      allocations: [{ obligation_id: f.otherObligation, amount: 10 }],
    },
  }),
  "bank submit",
);
const review = must(
  await owner.rpc("sf_transfers_list", {
    _school: f.schools[0],
    _student: f.otherStudent,
  }),
  "bank reviews",
);
check(
  "bank transfer retains existing accountant-review path",
  review.some(
    (r: { status: string; collection_id: string }) =>
      r.status === "pending" && r.collection_id === b,
  ),
);
const bank = must(
  await admin.from("sf_collections").select("payment_gateway").eq("id", b).single(),
  "bank",
);
check("bank review cannot acquire automatic gateway metadata", bank.payment_gateway === null);
check(
  "guardian cannot supply confirmation metadata",
  !!(
    await guardian.rpc("_pg_confirm", {
      _request: crypto.randomUUID(),
      _status: "paid",
      _transaction: "tx",
      _reference: "ref",
      _amount: 400,
      _currency: "SAR",
    })
  ).error,
);
console.log(`${ok} passed / ${bad} failed`);
if (bad) process.exit(1);
