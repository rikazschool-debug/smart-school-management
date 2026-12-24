import "./lib/user-pool.ts";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import {
  defaultGateway,
  verifiedPayment,
  setField,
  type GatewayConfig,
} from "@/lib/payment-gateway";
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
  pk = env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  server = process.env["SUPABASE_URL"],
  sk = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url?.includes("czoaudsfbinpkwqsmhrd") ||
  !server?.includes("czoaudsfbinpkwqsmhrd") ||
  !pk ||
  !sk
)
  throw Error("Test only");
const admin = createClient(server, sk, { auth: { persistSession: false } }),
  f = JSON.parse(readFileSync("/tmp/browser/payment-gateway/fixture.json", "utf8")) as {
    org: string;
    schools: string[];
    users: Record<string, { email: string; password: string }>;
    student: string;
    otherStudent: string;
    obligation: string;
    otherObligation: string;
  };
async function login(tag: string) {
  const u = f.users[tag];
  if (!u) throw Error("Missing account");
  const c = createClient(url, pk, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (h.get("Authorization") === `Bearer ${pk}`) h.delete("Authorization");
        h.set("apikey", pk);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
  const r = await c.auth.signInWithPassword(u);
  if (r.error) throw r.error;
  return c;
}
const owner = await login("owner"),
  guardian = await login("guardian"),
  teacher = await login("teacher");
let ok = 0,
  bad = 0;
const check = (name: string, value: boolean) => {
  if (value) {
    ok++;
  } else {
    bad++;
  }
  console.log(value ? "PASS" : "FAIL", name);
};
const must = <T>(r: { data: T; error: unknown }, name: string) => {
  if (r.error) throw Error(name);
  return r.data;
};
const gateways = must(
  await admin.from("pg_gateways").select("*").eq("org_id", f.org),
  "gateway read",
);
const a = gateways.find((g) => (g.config as GatewayConfig).name === "بوابة تجربة أ"),
  b = gateways.find((g) => (g.config as GatewayConfig).name === "بوابة تجربة ب"),
  unsupported = gateways.find((g) => (g.config as GatewayConfig).verification === "unsupported");
if (!a || !b || !unsupported) throw Error("Run browser first");
const paid = must(
  await admin.from("pg_requests").select("*").eq("org_id", f.org).eq("status", "paid").single(),
  "paid read",
);
const payload = {
  _request: paid.id,
  _status: "paid",
  _transaction: paid.transaction_id ?? "",
  _reference: paid.id,
  _amount: 400,
  _currency: "SAR",
};
check(
  "guardian cannot configure schools",
  !!(
    await guardian.rpc("pg_school_set", {
      _org: f.org,
      _gateway: a.id,
      _schools: f.schools,
      _defaults: f.schools,
    })
  ).error,
);
check("teacher cannot list gateways", !!(await teacher.rpc("pg_list", { _org: f.org })).error);
check(
  "guardian cannot read encrypted credentials directly",
  !!(await guardian.from("pg_gateways").select("*")).error,
);
check(
  "owner cannot read encrypted credentials directly",
  !!(await owner.from("pg_gateways").select("*")).error,
);
check(
  "safe gateway listing contains no ciphertext",
  !JSON.stringify(must(await owner.rpc("pg_list", { _org: f.org }), "safe listing")).includes(
    "credential_cipher",
  ),
);
check(
  "guardian cannot call confirmation helper",
  !!(await guardian.rpc("_pg_confirm", payload)).error,
);
check(
  "teacher cannot start guardian payment",
  !!(
    await teacher.rpc("pg_begin", {
      _student: f.student,
      _obligation: f.obligation,
      _amount: 100,
      _key: crypto.randomUUID(),
    })
  ).error,
);
check(
  "guardian cannot pay unlinked student",
  !!(
    await guardian.rpc("pg_begin", {
      _student: f.otherStudent,
      _obligation: f.otherObligation,
      _amount: 100,
      _key: crypto.randomUUID(),
    })
  ).error,
);
check(
  "guardian cannot inject a school-B gateway into initiation",
  !!(
    await guardian.rpc(
      "pg_begin" as never,
      {
        _student: f.student,
        _obligation: f.obligation,
        _amount: 100,
        _key: crypto.randomUUID(),
        _gateway: b.id,
      } as never,
    )
  ).error,
);
check(
  "unsupported verification cannot activate",
  !!(
    await owner.rpc("pg_school_set", {
      _org: f.org,
      _gateway: unsupported.id,
      _schools: [f.schools[0]],
      _defaults: [f.schools[0]],
    } as never)
  ).error,
);
check(
  "wrong organization cannot change school gateways",
  !!(
    await owner.rpc("pg_school_set", {
      _org: crypto.randomUUID(),
      _gateway: a.id,
      _schools: f.schools,
      _defaults: f.schools,
    })
  ).error,
);
for (const amount of [0, -1, 601, 400.001])
  check(
    `invalid requested amount ${amount} refused`,
    !!(
      await guardian.rpc("pg_begin", {
        _student: f.student,
        _obligation: f.obligation,
        _amount: amount,
        _key: crypto.randomUUID(),
      })
    ).error,
  );
check(
  "wrong amount confirmation refused",
  !!(await admin.rpc("_pg_confirm", { ...payload, _amount: 401 })).error,
);
check(
  "wrong currency confirmation refused",
  !!(await admin.rpc("_pg_confirm", { ...payload, _currency: "USD" })).error,
);
check(
  "wrong reference confirmation refused",
  !!(
    await admin.rpc("_pg_confirm", {
      ...payload,
      _reference: crypto.randomUUID(),
    })
  ).error,
);
check(
  "wrong transaction confirmation refused",
  !!(
    await admin.rpc("_pg_confirm", {
      ...payload,
      _transaction: crypto.randomUUID(),
    })
  ).error,
);
const replays = await Promise.all(
  Array.from({ length: 5 }, () => admin.rpc("_pg_confirm", payload)),
);
check(
  "five concurrent confirmations resolve to same collection",
  replays.every(
    (r) => !r.error && (r.data as { collection_id?: string }).collection_id === paid.collection_id,
  ),
);
check(
  "one 400 internal receipt after concurrent replay",
  must(
    await admin.from("sf_receipts").select("id,snapshot").eq("collection_id", paid.collection_id),
    "receipt",
  ).length === 1,
);
const fin = must(await guardian.rpc("sf_get", { _student: f.student }), "finance") as {
  obligations: {
    id: string;
    balance: { remaining: number; recorded: number };
  }[];
};
const ob = fin.obligations.find((o) => o.id === f.obligation);
check(
  "1000 minus 400 equals 600 remaining",
  Number(ob?.balance.remaining) === 600 && Number(ob.balance.recorded) === 400,
);
const collections = must(
  await admin.from("sf_collections").select("id,amount,method").eq("student_id", f.student),
  "collections",
);
check(
  "cancelled/failed payments do not collect",
  collections.length === 1 &&
    Number(collections[0]?.amount) === 400 &&
    collections[0]?.method === "electronic",
);
check(
  "electronic payment creates no bank review",
  must(
    await admin.from("sf_pending_transfers").select("id").eq("student_id", f.student),
    "bank review",
  ).length === 0,
);
// HTTP signature tests use the real saved B credentials without printing them.
const raw = process.env["PAYMENT_GATEWAY_CRED_KEY"];
if (!raw) throw Error("Encryption unavailable");
const enc = JSON.parse(b.credential_cipher) as { iv: number[]; ct: number[] };
const key = await crypto.subtle.importKey(
  "raw",
  await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)),
  "AES-GCM",
  false,
  ["decrypt"],
);
const credentials = JSON.parse(
  new TextDecoder().decode(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(enc.iv),
        additionalData: new TextEncoder().encode(f.org),
      },
      key,
      new Uint8Array(enc.ct),
    ),
  ),
) as { webhook: string };
const config = b.config as GatewayConfig,
  body: Record<string, unknown> = {};
for (const [k, v] of [
  [config.statusField, config.success],
  [config.verifiedAmountField, 40000],
  [config.verifiedCurrencyField, "SAR"],
  [config.verifiedReferenceField, paid.id],
  [config.verifiedTransactionField, paid.transaction_id],
] as const)
  setField(body, k, v);
check("B field mapping normalizes 40000 to 400 SAR", verifiedPayment(config, body).amount === 400);
const text = JSON.stringify(body),
  hook = `http://localhost:8080/api/public/payments/webhook?gateway=${b.id}`;
check(
  "unsigned webhook refused",
  (
    await fetch(hook, {
      method: "POST",
      body: text,
      headers: { "Content-Type": "application/json" },
    })
  ).status === 401,
);
check(
  "valid B signature cannot confirm A school transaction",
  (
    await fetch(hook, {
      method: "POST",
      body: text,
      headers: {
        "Content-Type": "application/json",
        [config.signatureHeader]: createHmac("sha256", credentials.webhook)
          .update(text)
          .digest("hex"),
      },
    })
  ).status === 400,
);
// A separate synthetic child exercises B's real HTTP webhook without altering the 1000/400/600 acceptance child.
const guardianRecord = must(
  await admin
    .from("guardians")
    .select("id")
    .eq("user_id", (await guardian.auth.getUser()).data.user?.id ?? "")
    .single(),
  "guardian record",
);
must(
  await admin.from("student_guardians").insert({
    school_id: f.schools[0],
    student_id: f.otherStudent,
    guardian_id: guardianRecord.id,
    relationship: "father",
    verified: true,
    can_follow: true,
  }),
  "additional synthetic link",
);
must(
  await owner.rpc("pg_school_set", {
    _org: f.org,
    _gateway: b.id,
    _schools: f.schools,
    _defaults: f.schools,
  }),
  "B school activation",
);
const br = must(
  await guardian.rpc("pg_begin", {
    _student: f.otherStudent,
    _obligation: f.otherObligation,
    _amount: 100,
    _key: crypto.randomUUID(),
  }),
  "B intent",
) as { id: string };
const transaction = crypto.randomUUID();
must(
  await admin.from("pg_requests").update({ transaction_id: transaction }).eq("id", br.id),
  "B synthetic provider transaction",
);
const confirmed: Record<string, unknown> = {};
for (const [k, v] of [
  [config.statusField, config.success],
  [config.verifiedAmountField, 10000],
  [config.verifiedCurrencyField, "SAR"],
  [config.verifiedReferenceField, br.id],
  [config.verifiedTransactionField, transaction],
] as const)
  setField(confirmed, k, v);
const signed = (body: Record<string, unknown>) => {
  const raw = JSON.stringify(body);
  return fetch(hook, {
    method: "POST",
    body: raw,
    headers: {
      "Content-Type": "application/json",
      [config.signatureHeader]: createHmac("sha256", credentials.webhook).update(raw).digest("hex"),
    },
  });
};
const wrongAmount = structuredClone(confirmed);
setField(wrongAmount, config.verifiedAmountField, 11000);
check("signed webhook rejects mismatched amount", (await signed(wrongAmount)).status === 400);
const wrongCurrency = structuredClone(confirmed);
setField(wrongCurrency, config.verifiedCurrencyField, "USD");
check("signed webhook rejects mismatched currency", (await signed(wrongCurrency)).status === 400);
check("B valid signed webhook collects once", (await signed(confirmed)).status === 200);
check(
  "five concurrent signed webhooks are idempotent",
  (await Promise.all(Array.from({ length: 5 }, () => signed(confirmed)))).every(
    (r) => r.status === 200,
  ),
);
const bp = must(
  await admin.from("pg_requests").select("collection_id,status").eq("id", br.id).single(),
  "B confirmation",
);
check(
  "B webhook leaves one receipt for 100 SAR",
  bp.status === "paid" &&
    must(
      await admin
        .from("sf_receipts")
        .select("id")
        .eq("collection_id", bp.collection_id ?? ""),
      "B receipt",
    ).length === 1,
);
check(
  "primary acceptance child still has 600 remaining",
  Number(
    (
      must(await guardian.rpc("sf_get", { _student: f.student }), "final finance") as typeof fin
    ).obligations.find((o) => o.id === f.obligation)?.balance.remaining,
  ) === 600,
);
console.log(`${ok} passed / ${bad} failed`);
if (bad) process.exit(1);
