import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

const url = process.env["SUPABASE_URL"],
  key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!url || new URL(url).hostname !== "czoaudsfbinpkwqsmhrd.supabase.co" || !key)
  throw Error("Test database only");
const db = createClient(url, key, { auth: { persistSession: false } });
const f = JSON.parse(readFileSync("/tmp/browser/payment-gateway/fixture.json", "utf8"));
const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw Error("Receipt evidence read failed");
  return r.data;
};
let passed = 0;
function check(name: string, value: boolean) {
  if (!value) throw Error(name);
  passed++;
  console.log("PASS", name);
}
const student = must(
  await db.from("students").select("id,full_name,school_id").eq("id", f.student).single(),
);
const links = must(
  await db
    .from("student_guardians")
    .select("verified,can_follow,guardian_id")
    .eq("student_id", student.id),
);
check(
  "manual student is the existing school-A student",
  student.full_name === "طالب دفع تجريبي" && student.school_id === f.schools[0],
);
check(
  "manual student has an actual verified guardian link",
  links.some((l) => l.verified && l.can_follow),
);
const collection = must(
  await db
    .from("sf_collections")
    .select("id,created_by,payment_gateway,amount")
    .eq("student_id", f.student)
    .eq("method", "cash")
    .single(),
);
const receipt = must(
  await db.from("sf_receipts").select("snapshot").eq("collection_id", collection.id).single(),
);
check(
  "manual 100 SAR recorded by independent accountant",
  Number(collection.amount) === 100 && collection.created_by === f.users.accountant.id,
);
check(
  "manual frozen receipt contains the correct student",
  receipt.snapshot.student.name === student.full_name,
);
check(
  "manual frozen receipt contains the correct accountant",
  receipt.snapshot.actor === "محاسب السند اليدوي التجريبي" && collection.payment_gateway === null,
);
const electronic = must(
  await db
    .from("sf_collections")
    .select("id,ref,payment_gateway")
    .eq("student_id", f.student)
    .eq("method", "electronic")
    .single(),
);
check(
  "electronic ref is copied from the confirmed gateway transaction",
  electronic.ref === electronic.payment_gateway.transaction,
);
const er = must(
  await db.from("sf_receipts").select("snapshot").eq("collection_id", electronic.id).single(),
);
check(
  "electronic frozen snapshot has no human issuer",
  !("actor" in er.snapshot) && !("payer" in er.snapshot),
);
console.log(`${passed}/${passed} passed`);
