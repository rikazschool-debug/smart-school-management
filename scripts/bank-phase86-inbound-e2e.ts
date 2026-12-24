import "./lib/user-pool.ts";
// Phase 8.6 — inbound bank notifications → bank transaction engine, acceptance A016–A030 on the TEST database only.
// Synthetic orgs, synthetic MOCK accounts, real HTTP route on the dev server; no bank or Wafeq call. Cleans up its orgs.
// Run: NODE_PATH=node_modules bun scripts/bank-phase86-inbound-e2e.ts   (dev server on :8080)   Evidence: P86_OUT=<json path>
import { createClient } from "@supabase/supabase-js";
import { spawn } from "child_process";
import { readFileSync, writeFileSync } from "fs";
import { TestRun } from "./lib/test-run.ts";
import { mockSignature } from "../src/lib/banking/adapters.ts";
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
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY,
  APP = process.env.P86_APP ?? "http://localhost:8080";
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
const run = new TestRun(admin, "bank-86"),
  stamp = Date.now(),
  pw = "Test-" + crypto.randomUUID();
const results: { id: string; name: string; pass: boolean; detail?: unknown }[] = [];
const check = (id: string, n: string, c: boolean, e?: unknown) => {
  results.push({ id, name: n, pass: c, detail: c ? undefined : e });
  console.log(c ? "PASS" : "FAIL", id, n, c ? "" : JSON.stringify(e));
};
const must = <T>(r: { data: T; error: unknown }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};
const err = (r: { error: unknown }) => String(r.error?.message ?? "");
const client = () =>
  createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
async function user(tag: string) {
  const email = `bank86-${tag}-${stamp}@rikaz.test`;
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
const iban = (n: number) => {
  const bban = `99${String(stamp).slice(-13)}${String(n).padStart(5, "0")}`;
  let rem = 0;
  for (const d of `${bban}281000`) rem = (rem * 10 + Number(d)) % 97;
  return `SA${String(98 - rem).padStart(2, "0")}${bban}`;
};
const orgs: string[] = [],
  conns: string[] = [];
const KEY = `nk-${crypto.randomUUID()}`,
  KEYX = `nkx-${crypto.randomUUID()}`,
  KEYP = `nkp-${crypto.randomUUID()}`;
try {
  const owner = await user("owner"),
    outsider = await user("outsider");
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `اختبار إشعارات بنكية ${stamp}`,
      _school_name: "فرع إشعارات",
    }),
    "org",
  ) as string;
  orgs.push(org);
  const org2 = must(
    await outsider.c.rpc("create_organization", {
      _org_name: `اختبار إشعارات خارجي ${stamp}`,
      _school_name: "فرع خارجي",
    }),
    "org2",
  ) as string;
  orgs.push(org2);
  const S = must(await admin.from("schools").select("id").eq("org_id", org).single(), "S")!
    .id as string;
  run.addSchool(S);
  const SX = must(await admin.from("schools").select("id").eq("org_id", org2).single(), "SX")!
    .id as string;
  run.addSchool(SX);
  const banks = must(await admin.from("banks").select("id,code").is("org_id", null), "banks") as {
    id: string;
    code: string;
  }[];
  const MOCK = banks.find((b) => b.code === "MOCK")!.id,
    SNB = banks.find((b) => b.code === "SNB")!.id;
  const IB1 = iban(1),
    IBX = iban(2),
    NUM1 = `77${String(stamp).slice(-8)}`;
  const a1 = must(
    await owner.c.rpc("bank_account_save", {
      _p: {
        school_id: S,
        bank: "MOCK",
        iban: IB1,
        beneficiary: "حساب محاكاة",
        account_number: NUM1,
        synthetic: true,
      },
    }),
    "a1",
  ) as string;
  const ax = must(
    await outsider.c.rpc("bank_account_save", {
      _p: {
        school_id: SX,
        bank: "MOCK",
        iban: IBX,
        beneficiary: "حساب خارجي",
        synthetic: true,
      },
    }),
    "ax",
  ) as string;
  const put = async (
    who: unknown,
    conn: string,
    kind: string,
    value: string,
    meta: unknown = {},
  ) => {
    const t = must(
      await who.c.rpc("bank_connection_ticket", {
        _conn: conn,
        _purpose: "secret",
        _kind: kind,
      }),
      "ticket",
    );
    return admin.rpc("_bank_conn_secret_put", {
      _ticket: t.ticket,
      _value: value,
      _meta: meta,
    });
  };
  const mkConn = async (who: unknown, o: string, bank: string, name: string, key: string) => {
    const id = must(
      await who.c.rpc("bank_connection_save", {
        _org: o,
        _p: {
          bank_id: bank,
          name,
          kind: bank === MOCK ? "mock" : "api",
          auth_method: "api_key",
          api_url: "https://mock.invalid/api",
          notify_enabled: true,
        },
      }),
      name,
    ) as string;
    conns.push(id);
    must(await put(who, id, "api_key", `ak-${crypto.randomUUID()}`), "ak");
    must(await put(who, id, "notify_key", key, { source: "bank_issued" }), "nk");
    const l = (await who.c.rpc("bank_connections_list", { _org: o })).data.connections.find(
      (x) => x.id === id,
    );
    return { id, token: l.notify_token as string };
  };
  const C1 = await mkConn(owner, org, MOCK, "إشعارات 8.6", KEY),
    CX = await mkConn(outsider, org2, MOCK, "إشعارات خارجية", KEYX),
    CP = await mkConn(owner, org, SNB, "بنك بانتظار المحوّل", KEYP);
  type Tx = Record<string, unknown>;
  const tx = (o: Tx = {}): Tx => ({
    direction: "in",
    amount: "1250.50",
    currency: "SAR",
    valueDate: "2026-12-10",
    account: { iban: IB1 },
    ...o,
  });
  const post = async (
    token: string,
    opts: {
      txns?: Tx[];
      raw?: string;
      delivery?: string;
      key?: string;
      ts?: number;
      ct?: string;
      noSig?: boolean;
      signRaw?: string;
    } = {},
  ) => {
    const ts = opts.ts ?? Math.floor(Date.now() / 1000);
    const raw = opts.raw ?? JSON.stringify({ transactions: opts.txns ?? [tx()] });
    const h: Record<string, string> = {
      "Content-Type": opts.ct ?? "application/json",
    };
    if (!opts.noSig) {
      h["X-Rikaz-Delivery"] = opts.delivery ?? `d-${crypto.randomUUID()}`;
      h["X-Rikaz-Timestamp"] = String(ts);
      h["X-Rikaz-Signature"] = await mockSignature(opts.key ?? KEY, ts, opts.signRaw ?? raw);
    }
    const t0 = Date.now();
    const r = await fetch(`${APP}/api/public/bank/notify/${token}`, {
      method: "POST",
      headers: h,
      body: raw,
    });
    return {
      status: r.status,
      ms: Date.now() - t0,
      body: await r.json().catch(() => null),
    };
  };
  const txns = async (acc = a1) =>
    must(
      await admin
        .from("bank_transactions")
        .select(
          "id,bank_txn_id,bank_ref,amount,currency,direction,source,status,needs_review,org_id,school_id,reversal_of,match_status",
        )
        .eq("account_id", acc),
      "txns",
    ) as unknown[];
  const byId = async (bid: string) => (await txns()).filter((t) => t.bank_txn_id === bid);
  const rejections = async (conn: string) =>
    must(
      await admin
        .from("bank_notification_rejections")
        .select("reason,payload_sha256,body_bytes")
        .eq("connection_id", conn),
      "rej",
    ) as unknown[];
  const T = (s: string) => `${s}-${stamp}`;

  // A016 real route bound to one connection
  const r16 = await post(C1.token, { txns: [] });
  check(
    "A016",
    "real HTTP route answers for a specific connection token; a malformed token is refused",
    r16.status === 200 &&
      r16.body?.status === "accepted" &&
      (await post("not-a-token")).status === 401,
    r16,
  );
  // A017 authenticated MOCK notification saved once in the engine
  const r17 = await post(C1.token, {
    txns: [tx({ bankTxnId: T("T1"), bankRef: T("R1"), payerName: "ولي أمر اختبار" })],
  });
  const t1 = await byId(T("T1"));
  const src1 = must(
    await admin.from("bank_transaction_sources").select("source,source_key").eq("account_id", a1),
    "src",
  ) as unknown[];
  check(
    "A017",
    "signed MOCK notification → one bank transaction (exact amount 1250.50, SAR, in, org/school from the account) + source link",
    r17.status === 200 &&
      r17.body?.created === 1 &&
      t1.length === 1 &&
      t1[0].amount === 1250.5 &&
      String(t1[0].amount) === "1250.5" &&
      t1[0].org_id === org &&
      t1[0].school_id === S &&
      t1[0].source === "mock" &&
      src1.some((x) => x.source === "mock" && x.source_key === `id:${T("T1")}`),
    { r17, t1, src1 },
  );
  // A018 wrong signature
  const before18 = (await txns()).length;
  const w1 = await post(C1.token, {
      key: "wrong-key",
      txns: [tx({ bankTxnId: T("T18") })],
    }),
    w2 = await post(C1.token, {
      txns: [tx({ bankTxnId: T("T18") })],
      signRaw: JSON.stringify({
        transactions: [tx({ bankTxnId: T("T18"), amount: "1.00" })],
      }),
    });
  check(
    "A018",
    "wrong key and tampered body refused 401, nothing saved, refusal logged without content",
    w1.status === 401 &&
      w2.status === 401 &&
      (await txns()).length === before18 &&
      (await rejections(C1.id)).filter((x) => x.reason === "auth_failed").length >= 2,
    [w1, w2],
  );
  // A019 missing authentication / no approved mechanism
  const n1 = await post(C1.token, {
      noSig: true,
      txns: [tx({ bankTxnId: T("T19") })],
    }),
    n2 = await post(CP.token, {
      key: KEYP,
      txns: [tx({ bankTxnId: T("T19") })],
    });
  check(
    "A019",
    "unsigned notification refused; a bank without an official adapter fails closed (no format accepted) even with a key",
    n1.status !== 200 &&
      n2.status === 401 &&
      (await byId(T("T19"))).length === 0 &&
      (await rejections(CP.id)).some((x) => x.reason === "notifications_unsupported"),
    [n1, n2],
  );
  // A020 unknown / unauthorised connection
  const u1 = await post(crypto.randomUUID()),
    u2 = await post(CX.token, { key: KEY });
  must(
    await owner.c.rpc("bank_connection_suspend", {
      _conn: C1.id,
      _on: true,
      _reason: "اختبار 8.6",
    }),
    "suspend",
  );
  const u3 = await post(C1.token, {
    delivery: T("d-paused"),
    txns: [tx({ bankTxnId: T("T20") })],
  });
  must(await owner.c.rpc("bank_connection_suspend", { _conn: C1.id, _on: false }), "resume");
  must(await admin.from("bank_runtime").insert({ key: "connections_halted", value: true }), "halt");
  let u4: unknown;
  try {
    u4 = await post(C1.token, {
      delivery: T("d-paused"),
      txns: [tx({ bankTxnId: T("T20") })],
    });
  } finally {
    await admin.from("bank_runtime").delete().eq("key", "connections_halted");
  }
  const u5 = await post(C1.token, {
    delivery: T("d-paused"),
    txns: [tx({ bankTxnId: T("T20") })],
  });
  check(
    "A020",
    "unknown token 401; another group's token with this key 401; suspended and centrally halted → 503 Retry-After (nothing saved, bank retries) then the same delivery is accepted after resume",
    u1.status === 401 &&
      u2.status === 401 &&
      u3.status === 503 &&
      u4.status === 503 &&
      u5.status === 200 &&
      u5.body?.created === 1 &&
      (await byId(T("T20"))).length === 1 &&
      (await rejections(C1.id)).filter((x) => x.reason === "paused").length === 2,
    [u1, u2, u3, u4, u5],
  );
  // A021 account of another organization
  const x1 = await post(C1.token, {
    txns: [tx({ bankTxnId: T("T21"), account: { iban: IBX } })],
  });
  const x2 = await post(C1.token, {
    txns: [tx({ bankTxnId: T("T21b"), account: { iban: iban(99) } })],
  });
  const x3 = await post(C1.token, {
    txns: [tx({ bankTxnId: T("T21c"), account: { accountNumber: NUM1 } })],
  });
  check(
    "A021",
    "account of another group (by IBAN) and an unknown account refused 422; nothing reaches either account; account number lookup works only inside the group",
    x1.status === 422 &&
      x2.status === 422 &&
      (await txns(ax)).length === 0 &&
      (await byId(T("T21"))).length === 0 &&
      x3.status === 200 &&
      (await byId(T("T21c"))).length === 1,
    [x1, x2, x3],
  );
  // A022 invalid / oversized body
  const big = await post(C1.token, {
    raw: JSON.stringify({
      transactions: [tx({ description: "x".repeat(270000) })],
    }),
  });
  const ct = await post(C1.token, { ct: "text/plain" }),
    notJson = await post(C1.token, { raw: "{not json" });
  const badAmt = await post(C1.token, {
      txns: [tx({ bankTxnId: T("T22a"), amount: "10.999" })],
    }),
    cur = await post(C1.token, {
      txns: [tx({ bankTxnId: T("T22b"), currency: "USD" })],
    });
  const atomic = await post(C1.token, {
    txns: [tx({ bankTxnId: T("T22c") }), tx({ bankTxnId: T("T22d"), account: { iban: IBX } })],
  });
  check(
    "A022",
    "over 256KB 413; wrong content type 415; non-JSON 422; bad amount 422; currency not the account's 422; one bad transaction rejects the whole delivery (first not saved)",
    big.status === 413 &&
      ct.status === 415 &&
      notJson.status === 422 &&
      badAmt.status === 422 &&
      cur.status === 422 &&
      atomic.status === 422 &&
      (await byId(T("T22c"))).length === 0 &&
      (await byId(T("T22b"))).length === 0,
    [big.status, ct.status, notJson.status, badAmt.status, cur.status, atomic.status],
  );
  // A023 XML external entities
  const xxe = `<?xml version="1.0"?><!DOCTYPE t [<!ENTITY e SYSTEM "file:///etc/passwd">]><t>&e;</t>`;
  const xa = await post(C1.token, { raw: xxe, ct: "application/xml" }),
    xb = await post(C1.token, { raw: "<t/>", ct: "application/xml" });
  check(
    "A023",
    "XML with DTD/external entity refused 400 before parsing; plain XML refused 415 (MOCK accepts JSON only)",
    xa.status === 400 &&
      xb.status === 415 &&
      (await rejections(C1.id)).some((x) => x.reason === "xml_dtd_refused"),
    [xa, xb],
  );
  // A024 legitimate redelivery
  const D24 = T("d24"),
    body24 = [tx({ bankTxnId: T("T24") })];
  const a = await post(C1.token, { delivery: D24, txns: body24 });
  const b = await post(C1.token, { delivery: D24, txns: body24 });
  const cdiff = await post(C1.token, {
    delivery: D24,
    txns: [tx({ bankTxnId: T("T24"), amount: "9.00" })],
  });
  const other = await post(C1.token, { txns: body24 });
  const replay = await post(C1.token, {
    delivery: D24,
    txns: body24,
    ts: Math.floor(Date.now() / 1000) - 600,
  });
  check(
    "A024",
    "same delivery re-sent (fresh signature) → 200 duplicate; same delivery id with another body → 422; a new delivery repeating the transaction → linked duplicate; captured old signature refused; one transaction",
    a.body?.created === 1 &&
      b.status === 200 &&
      b.body?.status === "duplicate" &&
      b.body?.created === 1 &&
      cdiff.status === 422 &&
      other.status === 200 &&
      other.body?.created === 0 &&
      other.body?.duplicates === 1 &&
      replay.status === 401 &&
      (await byId(T("T24"))).length === 1,
    [a, b, cdiff, other, replay],
  );
  // A025 concurrency
  const D25 = T("d25"),
    body25 = [tx({ bankTxnId: T("T25") })];
  const same = await Promise.all(
    Array.from({ length: 12 }, () => post(C1.token, { delivery: D25, txns: body25 })),
  );
  const distinct = await Promise.all(
    Array.from({ length: 8 }, () => post(C1.token, { txns: [tx({ bankTxnId: T("T25b") })] })),
  );
  const deliv25 = must(
    await admin
      .from("bank_notification_deliveries")
      .select("id")
      .eq("connection_id", C1.id)
      .eq("delivery_id", D25),
    "d25",
  ) as unknown[];
  check(
    "A025",
    "12 parallel copies of one delivery → all 200, one accepted, one delivery row, one transaction; 8 parallel deliveries of the same bank id → one transaction",
    same.every((r) => r.status === 200) &&
      same.filter((r) => r.body?.status === "accepted").length === 1 &&
      deliv25.length === 1 &&
      (await byId(T("T25"))).length === 1 &&
      distinct.every((r) => r.status === 200) &&
      (await byId(T("T25b"))).length === 1,
    {
      same: same.map((r) => [r.status, r.body?.status]),
      distinct: distinct.map((r) => [r.status, r.body?.created]),
    },
  );
  // A026 notification ↔ statement (same shared core the statement import uses: _bank_txn_ingest)
  const st1 = must(
    await admin.rpc("_bank_txn_ingest", {
      _account: a1,
      _p: {
        source: "csv",
        source_key: `row-${T("T1")}`,
        bank_txn_id: T("T1"),
        bank_ref: T("R1"),
        direction: "in",
        amount: "1250.50",
        currency: "SAR",
        value_date: "2026-12-10",
      },
    }),
    "st1",
  );
  must(
    await admin.rpc("_bank_txn_ingest", {
      _account: a1,
      _p: {
        source: "csv",
        source_key: `row-${T("T26")}`,
        bank_txn_id: T("T26"),
        direction: "in",
        amount: "80.00",
        currency: "SAR",
        value_date: "2026-12-09",
      },
    }),
    "st2",
  );
  const n26 = await post(C1.token, {
    txns: [tx({ bankTxnId: T("T26"), amount: "80.00", valueDate: "2026-12-09" })],
  });
  const srcT1 = must(
    await admin.from("bank_transaction_sources").select("source").eq("transaction_id", t1[0].id),
    "srcT1",
  ) as unknown[];
  check(
    "A026",
    "notification then statement, and statement then notification, end on the same transaction with both sources linked",
    st1.duplicate === true &&
      st1.id === t1[0].id &&
      (await byId(T("T1"))).length === 1 &&
      srcT1
        .map((x) => x.source)
        .sort()
        .join() === "csv,mock" &&
      n26.body?.duplicates === 1 &&
      (await byId(T("T26"))).length === 1,
    { st1, n26, srcT1 },
  );
  // A027 uncertain match by amount/date only
  const noId = await post(C1.token, { txns: [tx({ amount: "300.00" })] }),
    noId2 = await post(C1.token, { txns: [tx({ amount: "300.00" })] });
  const r27 = (await txns()).filter((t) => !t.bank_txn_id && !t.bank_ref && t.amount === 300);
  const conflict = await post(C1.token, {
    txns: [tx({ bankTxnId: T("T1"), amount: "999.00" })],
  });
  const t1all = (await txns()).filter((t) => t.amount === 999);
  check(
    "A027",
    "same amount/date without bank id or ref → two separate transactions held for review, never merged; same bank id with a different amount → isolated for review, original untouched",
    noId.body?.review === 1 &&
      noId2.body?.review === 1 &&
      r27.length === 2 &&
      r27.every((t) => t.needs_review && t.status === "verifying") &&
      conflict.status === 200 &&
      conflict.body?.review === 1 &&
      t1all.length === 1 &&
      t1all[0].needs_review &&
      !t1all[0].bank_txn_id &&
      (await byId(T("T1")))[0].amount === 1250.5,
    { r27, conflict, t1all },
  );
  // A028 late notification per adapter contract
  const late = await post(C1.token, {
    txns: [
      tx({
        bankTxnId: T("T28"),
        valueDate: "2026-10-01",
        occurredAt: "2026-10-01T09:00:00Z",
      }),
    ],
  });
  const stale = await post(C1.token, {
    txns: [tx({ bankTxnId: T("T28b") })],
    ts: Math.floor(Date.now() / 1000) - 301,
  });
  check(
    "A028",
    "a transaction from 70 days ago in a freshly signed delivery is accepted (banks send late); a delivery signed more than 300s ago is refused per the MOCK contract",
    late.status === 200 &&
      late.body?.created === 1 &&
      stale.status === 401 &&
      (await byId(T("T28b"))).length === 0,
    [late, stale],
  );
  // A029 reversal without collection/refund
  const sfBefore =
    (
      await admin
        .from("sf_collections")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org)
    ).count ?? 0;
  const rv = await post(C1.token, {
    txns: [
      tx({
        bankTxnId: T("T29"),
        direction: "reversal",
        reversalOfBankTxnId: T("T24"),
        amount: "1250.50",
      }),
    ],
  });
  const rvUnknown = await post(C1.token, {
    txns: [
      tx({
        bankTxnId: T("T29b"),
        direction: "reversal",
        reversalOfBankTxnId: T("nope"),
        amount: "5.00",
      }),
    ],
  });
  const orig = (await byId(T("T24")))[0],
    rvt = (await byId(T("T29")))[0];
  const links =
    (
      await admin
        .from("bank_collection_links")
        .select("id", { count: "exact", head: true })
        .in(
          "transaction_id",
          (await txns()).map((t) => t.id),
        )
    ).count ?? 0;
  const sfAfter =
    (
      await admin
        .from("sf_collections")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org)
    ).count ?? 0;
  check(
    "A029",
    "reversal recorded and linked to its original (original → reversed); reversal of an unknown transaction refused; no collection, receipt, refund or bank-collection link created",
    rv.status === 200 &&
      rv.body?.reversals === 1 &&
      rvt?.reversal_of === orig?.id &&
      orig?.status === "reversed" &&
      rvUnknown.status === 422 &&
      links === 0 &&
      sfAfter === sfBefore &&
      sfAfter === 0,
    { rv, rvUnknown, orig, rvt, links, sfAfter },
  );
  // A030 no acknowledgement before durable save
  const D30 = T("d30");
  const failed = await post(C1.token, {
    delivery: D30,
    txns: [
      tx({ bankTxnId: T("T30") }),
      tx({
        bankTxnId: T("T30x"),
        direction: "reversal",
        reversalOfBankTxnId: T("missing"),
      }),
    ],
  });
  const savedAfterFail =
    (await byId(T("T30"))).length +
    ((
      await admin
        .from("bank_notification_deliveries")
        .select("id")
        .eq("connection_id", C1.id)
        .eq("delivery_id", D30)
    ).data?.length ?? 0);
  const fixed = await post(C1.token, {
    delivery: D30,
    txns: [tx({ bankTxnId: T("T30") })],
  });
  // Hold the account row lock in another session: the route must not answer until the save can commit.
  const holder = spawn(
    "psql",
    [
      process.env.RIKAZ_TEST_DB_URL!,
      "-q",
      "-c",
      `begin; select 1 from bank_accounts where id='${a1}' for update; select pg_sleep(4); commit;`,
    ],
    { stdio: "ignore" },
  );
  const holderDone = new Promise((r) => holder.on("exit", r));
  await new Promise((r) => setTimeout(r, 1200));
  const slow = await post(C1.token, { txns: [tx({ bankTxnId: T("T30b") })] });
  const visible = (await byId(T("T30b"))).length;
  await holderDone;
  check(
    "A030",
    "a delivery that fails mid-batch is answered non-2xx with nothing saved (no delivery row), so the bank re-sends and the same delivery id then succeeds; under a held lock the 200 comes only after commit and the row is visible at once",
    failed.status === 422 &&
      savedAfterFail === 0 &&
      fixed.status === 200 &&
      fixed.body?.status === "accepted" &&
      slow.status === 200 &&
      slow.ms >= 2000 &&
      visible === 1,
    { failed, savedAfterFail, fixed, slowMs: slow.ms, visible },
  );

  // Matching link (existing engine, suggestions only)
  const runs = (await admin.from("bank_match_runs").select("trigger").eq("org_id", org)).data ?? [];
  check(
    "MATCH",
    "accepted transactions entered the existing matching engine automatically (auto_txn runs) and stayed unmatched/review — no allocation",
    runs.some((r) => r.trigger === "auto_txn") &&
      (await txns()).every((t) =>
        ["unmatched", "possible", "review", "conflict", "special"].includes(t.match_status),
      ),
    { runs: runs.length },
  );
  // Security: service-only surfaces
  for (const [fn, args] of [
    [
      "_bank_notify_ingest",
      {
        _conn: C1.id,
        _delivery: "x",
        _sha: "0".repeat(64),
        _bytes: 1,
        _ip: null,
        _txns: [],
      },
    ],
    ["_bank_notify_reject", { _conn: C1.id, _reason: "x", _sha: null, _bytes: 1, _ip: null }],
    ["_bank_conn_secret_peer", { _ticket: crypto.randomUUID() }],
    ["_bank_notify_lookup", { _token: C1.token }],
  ] as const)
    check(
      "SEC",
      `signed-in owner cannot call service-only ${fn}`,
      /permission denied/i.test(err(await owner.c.rpc(fn, args))),
      err(await owner.c.rpc(fn, args)),
    );
  check(
    "SEC",
    "owner cannot read refusal log or deliveries directly",
    !!(await owner.c.from("bank_notification_rejections").select("*").limit(1)).error &&
      !!(await owner.c.from("bank_notification_deliveries").select("*").limit(1)).error,
  );
  check(
    "SEC",
    "refusal log is append-only",
    /append-only/.test(
      err(await admin.from("bank_notification_rejections").delete().eq("connection_id", C1.id)),
    ),
  );
  const rejCols = Object.keys(
    ((
      await admin
        .from("bank_notification_rejections")
        .select("*")
        .eq("connection_id", C1.id)
        .limit(1)
    ).data ?? [{}])[0] ?? {},
  );
  check(
    "SEC",
    "refusal log stores reason/hash/size/ip only — no body, headers or key",
    rejCols.sort().join() ===
      "body_bytes,connection_id,id,payload_sha256,reason,received_at,source_ip",
    rejCols,
  );
  const evs = JSON.stringify(
    (
      await admin
        .from("bank_events")
        .select("after_data")
        .eq("org_id", org)
        .eq("action", "notification_received")
    ).data,
  );
  check(
    "SEC",
    "audit events carry counts only — no key, IBAN or payer name",
    !evs.includes(KEY) && !evs.includes(IB1) && !evs.includes("ولي أمر اختبار"),
  );
  // Certificate ↔ key peer lookup: ticket-bound, not consumed
  const { execFileSync } = await import("child_process");
  const { mkdtempSync, rmSync } = await import("fs");
  const dir = mkdtempSync("/tmp/p86-");
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-nodes",
        "-newkey",
        "rsa:2048",
        "-keyout",
        `${dir}/k.pem`,
        "-out",
        `${dir}/c.pem`,
        "-days",
        "30",
        "-subj",
        "/CN=rikaz-86-e2e",
      ],
      { stdio: "ignore" },
    );
    const certPem = readFileSync(`${dir}/c.pem`, "utf8");
    must(await put(owner, C1.id, "certificate", certPem, {}), "cert");
    const t = must(
      await owner.c.rpc("bank_connection_ticket", {
        _conn: C1.id,
        _purpose: "secret",
        _kind: "private_key",
      }),
      "pk ticket",
    );
    const peer = must(
      await admin.rpc("_bank_conn_secret_peer", { _ticket: t.ticket }),
      "peer",
    ) as string;
    const { certificateMatchesKey } = await import("../src/lib/banking/connection-crypto.ts");
    const otherKey = (
      execFileSync("openssl", [
        "genpkey",
        "-algorithm",
        "RSA",
        "-pkeyopt",
        "rsa_keygen_bits:2048",
      ]) as Buffer
    ).toString();
    check(
      "CERT",
      "server reads the stored certificate for a private-key ticket (ticket not consumed) and the right key matches, another key does not",
      peer.trim() === certPem.trim() &&
        (await certificateMatchesKey(peer, readFileSync(`${dir}/k.pem`, "utf8"))) === "match" &&
        (await certificateMatchesKey(peer, otherKey)) === "mismatch" &&
        !(
          await admin.rpc("_bank_conn_secret_put", {
            _ticket: t.ticket,
            _value: readFileSync(`${dir}/k.pem`, "utf8"),
            _meta: { format: "pkcs8" },
          })
        ).error,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
} finally {
  for (const id of conns) {
    const r = ((
      await admin.from("bank_connection_secrets").select("kind,vault_id").eq("connection_id", id)
    ).data ?? []) as unknown[];
    for (const s of r) {
      await admin
        .from("bank_connection_secrets")
        .delete()
        .eq("connection_id", id)
        .eq("kind", s.kind);
      await admin
        .schema("vault")
        .from("secrets")
        .delete()
        .eq("id", s.vault_id)
        .then(
          () => undefined,
          () => undefined,
        );
    }
    for (const t of ["bank_connection_ips", "bank_secret_tickets"])
      await admin.from(t).delete().eq("connection_id", id);
  }
  for (const o of orgs) await run.purgeOrg(o).catch((e) => console.log("purge", o, e.message));
  for (const u of run.users) await admin.auth.admin.deleteUser(u).catch(() => undefined);
}
const ok = results.filter((r) => r.pass).length,
  bad = results.length - ok;
console.log(`\n${ok} passed, ${bad} failed`);
if (process.env.P86_OUT)
  writeFileSync(
    process.env.P86_OUT,
    JSON.stringify({ at: new Date().toISOString(), passed: ok, failed: bad, results }, null, 2),
  );
if (bad) process.exitCode = 1;
