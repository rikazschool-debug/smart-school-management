import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"],
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  server = process.env["SUPABASE_URL"],
  secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url ||
  !key ||
  !server ||
  !secret ||
  env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd"
)
  throw Error("test project only");
const file = "/tmp/browser/workspace-years/fixture.json",
  fx = JSON.parse(readFileSync(file, "utf8"));
const admin = createClient(server, secret, { auth: { persistSession: false } });
const make = () =>
  createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
const must = (r: unknown, what: string) => {
  if (r.error) throw Error(what + ": " + r.error.message);
  return r.data;
};
const owner = make(),
  principal = make(),
  accountant = make();
for (const [c, tag] of [
  [owner, "owner"],
  [principal, "principal"],
  [accountant, "accountant"],
] as const) {
  const a = fx.users[tag];
  if (!a.email.endsWith("@rikaz.test")) throw Error("synthetic only");
  must(await c.auth.signInWithPassword({ email: a.email, password: a.password }), "login");
}
// Bank transfer waits for approval (no balance/receipt), approval records once with one receipt; other methods are immediate. Reverses what it creates.
const A = fx.schools.A,
  Y = fx.years.A,
  P = fx.students.current;
let pass = 0;
function check(label: string, ok: boolean) {
  if (!ok) throw Error(label);
  pass++;
  console.log("PASS", label);
}
const rem = async () =>
  Number(
    must(await owner.rpc("sf_get", { _student: P, _year: Y.current }), "get").summary.annual
      .remaining,
  );
const receipts = async () =>
  must(
    await admin.from("sf_receipts").select("id", { count: "exact" }).eq("org_id", fx.org),
    "receipts",
  ).length;
const ob = must(
  await owner.rpc("sf_get", { _student: P, _year: Y.current }),
  "get",
).obligations.find((o) => Number(o.balance.remaining) >= 150).id;
const r0 = await rem(),
  c0 = await receipts();
const p = {
  method: "bank",
  paid_at: "2026-11-30",
  ref: "TR-TEST",
  payer: "",
  notes: "اختبار حوالة",
  allocations: [{ obligation_id: ob, amount: 100 }],
};
const direct = await accountant.rpc("sf_collect", {
  _student: P,
  _request_key: crypto.randomUUID(),
  _p: p,
});
check(
  "direct bank payment refused",
  !!direct.error && direct.error.message.includes("بانتظار الاعتماد"),
);
const tkey = crypto.randomUUID();
const tid = must(
  await accountant.rpc("sf_transfer_submit", {
    _student: P,
    _request_key: tkey,
    _p: p,
  }),
  "submit",
);
check(
  "resubmit returns same pending transfer",
  must(
    await accountant.rpc("sf_transfer_submit", {
      _student: P,
      _request_key: tkey,
      _p: p,
    }),
    "resubmit",
  ) === tid,
);
check("pending: balance unchanged", (await rem()) === r0);
check("pending: no receipt", (await receipts()) === c0);
const listed = must(
  await accountant.rpc("sf_transfers_list", { _school: A, _student: P }),
  "list",
).find((x) => x.id === tid);
check(
  "listed as pending, accountant cannot decide",
  listed?.status === "pending" && listed.can_decide === false,
);
check(
  "accountant approval refused",
  !!(
    await accountant.rpc("sf_transfer_decide", {
      _id: tid,
      _approve: true,
      _reason: null,
    })
  ).error,
);
const cid = must(
  await owner.rpc("sf_transfer_decide", {
    _id: tid,
    _approve: true,
    _reason: null,
  }),
  "approve",
);
check("approved: balance -100", (await rem()) === r0 - 100);
check("approved: exactly one receipt", (await receipts()) === c0 + 1);
check(
  "re-approve returns same payment",
  must(
    await owner.rpc("sf_transfer_decide", {
      _id: tid,
      _approve: true,
      _reason: null,
    }),
    "reapprove",
  ) === cid,
);
check("re-approve: no extra receipt", (await receipts()) === c0 + 1);
const cashKey = crypto.randomUUID(),
  cp = {
    ...p,
    method: "cash",
    ref: "",
    allocations: [{ obligation_id: ob, amount: 50 }],
  };
const cash = must(
  await accountant.rpc("sf_collect", {
    _student: P,
    _request_key: cashKey,
    _p: cp,
  }),
  "cash",
);
must(
  await accountant.rpc("sf_collect", {
    _student: P,
    _request_key: cashKey,
    _p: cp,
  }),
  "cash retry",
);
check(
  "cash immediate: balance -150 and one more receipt",
  (await rem()) === r0 - 150 && (await receipts()) === c0 + 2,
);
const t2 = must(
  await accountant.rpc("sf_transfer_submit", {
    _student: P,
    _request_key: crypto.randomUUID(),
    _p: { ...p, ref: "TR-REJ" },
  }),
  "submit2",
);
check(
  "reject needs reason",
  !!(
    await owner.rpc("sf_transfer_decide", {
      _id: t2,
      _approve: false,
      _reason: "",
    })
  ).error,
);
must(
  await owner.rpc("sf_transfer_decide", {
    _id: t2,
    _approve: false,
    _reason: "اختبار رفض",
  }),
  "reject",
);
check("rejected: balance unchanged", (await rem()) === r0 - 150);
for (const c of [cid, cash])
  must(
    await owner.rpc("sf_reverse", {
      _student: P,
      _collection: c,
      _reason: "تنظيف اختبار الحوالة",
    }),
    "reverse",
  );
check("restored after reversals", (await rem()) === r0);
console.log(`${pass} checks passed`);
