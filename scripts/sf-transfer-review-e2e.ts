// Bank transfers (user decision Dec 2 2026): balance + receipt at once, then accountant review; rejection cancels the receipt and
// restores the balance; other methods never enter review. Needs: bun scripts/sf-prev-fixture.ts setup (teardown after).
// Run: NODE_PATH=node_modules bun scripts/sf-transfer-review-e2e.ts   (test DB only)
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
const URL = env.VITE_SUPABASE_URL,
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!String(URL).includes("czoaudsfbinpkwqsmhrd")) {
  console.error("not the Rikaz test DB");
  process.exit(2);
}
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
const fx = JSON.parse(readFileSync("/tmp/browser/sfprev/fixture.json", "utf8"));
const login = async (tag: string) => {
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({
    email: fx.users[tag].email,
    password: fx.pw,
  });
  if (s.error) throw s.error;
  return c;
};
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
try {
  const owner = await login("owner"),
    acc = await login("accountant"),
    parent = await login("guardian");
  const S = fx.K1,
    OB = fx.K1_OB;
  const remaining = async () =>
    Number(
      (await admin.rpc("_sf_balance", { _ob: OB })).data?.remaining ??
        (await admin.rpc("_sf_balance", { _obligation: OB })).data?.remaining,
    );
  const receipts = async () =>
    ((await admin.from("sf_receipts").select("id,collection_id").eq("org_id", fx.org)).data ??
      []) as unknown[];
  const col = async (id: string) =>
    (await admin.from("sf_collections").select("status,method,amount").eq("id", id).single()).data;
  const transfers = async (c = owner) =>
    ((await c.rpc("sf_transfers_list", { _school: fx.A, _student: S })).data ?? []) as unknown[];
  const p = (method: string, amount: number) => ({
    method,
    paid_at: "2026-12-02",
    ref: "TR-1",
    allocations: [{ obligation_id: OB, amount }],
  });
  const r0 = await remaining(),
    n0 = (await receipts()).length;

  // 1 the accountant (collect permission) records a bank transfer
  const key = crypto.randomUUID();
  const t1 = await acc.rpc("sf_transfer_submit", {
    _student: S,
    _request_key: key,
    _p: p("bank", 300),
  });
  const c1 = t1.data ? await col(t1.data as string) : null;
  let list = await transfers();
  check(
    "1 bank transfer changes the balance at once (−300) and issues one receipt",
    !t1.error &&
      c1?.method === "bank" &&
      c1?.status !== "reversed" &&
      Number(c1?.amount) === 300 &&
      (await remaining()) === r0 - 300 &&
      (await receipts()).filter((x) => x.collection_id === t1.data).length === 1,
    [t1.error, c1, r0, await remaining()],
  );
  check(
    "2 the transfer waits in the accountant's review, linked to its payment",
    list.length === 1 &&
      list[0].status === "pending" &&
      list[0].collection_id === t1.data &&
      Number(list[0].amount) === 300,
    list,
  );
  const again = await acc.rpc("sf_transfer_submit", {
    _student: S,
    _request_key: key,
    _p: p("bank", 300),
  });
  check(
    "3 repeating the same request records nothing twice",
    !again.error &&
      again.data === t1.data &&
      (await remaining()) === r0 - 300 &&
      (await receipts()).length === n0 + 1 &&
      (await transfers()).length === 1,
    [again.error, again.data],
  );
  const direct = await owner.rpc("sf_collect", {
    _student: S,
    _request_key: crypto.randomUUID(),
    _p: p("bank", 50),
  });
  check(
    "4 a bank payment cannot skip the review path",
    !!direct.error && (await remaining()) === r0 - 300,
    direct.error,
  );

  // 2 review
  const accDecide = await acc.rpc("sf_transfer_decide", {
    _id: list[0].id,
    _approve: true,
    _reason: null,
  });
  const gDecide = await parent.rpc("sf_transfer_decide", {
    _id: list[0].id,
    _approve: false,
    _reason: "x",
  });
  check(
    "5 review belongs to the approver only (collector without approve and guardian refused)",
    !!accDecide.error &&
      !!gDecide.error &&
      list[0].can_decide === true &&
      (await transfers(acc))[0].can_decide === false,
    [accDecide.error, gDecide.error],
  );
  const okd = await owner.rpc("sf_transfer_decide", {
    _id: list[0].id,
    _approve: true,
    _reason: null,
  });
  list = await transfers();
  check(
    "6 confirming the review changes neither balance nor receipt",
    !okd.error &&
      okd.data === t1.data &&
      list[0].status === "approved" &&
      (await remaining()) === r0 - 300 &&
      (await receipts()).length === n0 + 1,
    [okd.error, list[0]],
  );

  // 3 rejection
  const t2 = await acc.rpc("sf_transfer_submit", {
    _student: S,
    _request_key: crypto.randomUUID(),
    _p: p("bank", 200),
  });
  const mid = await remaining();
  const pend = (await transfers()).find((x) => x.status === "pending");
  const noReason = await owner.rpc("sf_transfer_decide", {
    _id: pend.id,
    _approve: false,
    _reason: " ",
  });
  const rej = await owner.rpc("sf_transfer_decide", {
    _id: pend.id,
    _approve: false,
    _reason: "لم تصل الحوالة",
  });
  const c2 = await col(t2.data as string);
  const after = (await transfers()).find((x) => x.id === pend.id);
  check(
    "7 rejection needs a reason, cancels the payment and returns the amount to the student's balance",
    !t2.error &&
      mid === r0 - 500 &&
      !!noReason.error &&
      !rej.error &&
      c2.status === "reversed" &&
      after.status === "rejected" &&
      after.reason === "لم تصل الحوالة" &&
      (await remaining()) === r0 - 300,
    [t2.error, mid, noReason.error, rej.error, c2, after],
  );
  const twice = await owner.rpc("sf_transfer_decide", {
    _id: pend.id,
    _approve: true,
    _reason: null,
  });
  check(
    "8 a decided transfer cannot be decided again",
    !!twice.error && (await remaining()) === r0 - 300,
    twice.error,
  );

  // 4 other methods: no review at all
  const before = (await transfers()).length;
  const cash = await acc.rpc("sf_collect", {
    _student: S,
    _request_key: crypto.randomUUID(),
    _p: p("cash", 100),
  });
  const card = await acc.rpc("sf_collect", {
    _student: S,
    _request_key: crypto.randomUUID(),
    _p: p("mada", 50),
  });
  check(
    "9 cash and card payments are immediate and never enter review",
    !cash.error &&
      !card.error &&
      (await transfers()).length === before &&
      (await remaining()) === r0 - 450,
    [cash.error, card.error, await remaining()],
  );
  // 5 a transfer whose payment was cancelled by the system manager cannot be confirmed, only closed by rejection
  const t3 = await acc.rpc("sf_transfer_submit", {
    _student: S,
    _request_key: crypto.randomUUID(),
    _p: p("bank", 60),
  });
  const rv = await owner.rpc("sf_reverse", {
    _student: S,
    _collection: t3.data,
    _reason: "أُدخلت بالخطأ",
  });
  const p3 = (await transfers()).find((x) => x.collection_id === t3.data);
  const conf = await owner.rpc("sf_transfer_decide", {
    _id: p3.id,
    _approve: true,
    _reason: null,
  });
  const close = await owner.rpc("sf_transfer_decide", {
    _id: p3.id,
    _approve: false,
    _reason: "أُلغي السند",
  });
  check(
    "10 a transfer with a cancelled payment cannot be confirmed; rejecting closes it without touching the balance again",
    !t3.error && !rv.error && !!conf.error && !close.error && (await remaining()) === r0 - 450,
    [t3.error, rv.error, conf.error, close.error, await remaining()],
  );
} catch (e) {
  bad++;
  console.error(e);
}
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
