// Creates Wafeq customers for synthetic (is_synthetic) students only, on the approved test connection «اختبار». Idempotent.
import { createClient } from "@supabase/supabase-js";
import { wafeqSecret, refreshOAuth } from "@/lib/wafeq.server";
import { API_BASE } from "@/lib/wafeq";
const CONN = "b95a27b8-6adc-4f04-b752-1b8e1d7850f5";
const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const secret = (await wafeqSecret(CONN)) as Record<string, unknown>;
let token = String(secret["access_token"] ?? "");
if (
  !secret["token_expires_at"] ||
  Date.parse(String(secret["token_expires_at"])) <= Date.now() + 30000
)
  token = await refreshOAuth({ ...secret, connection_id: CONN });
const { data: sts } = await db
  .from("students")
  .select("id,full_name,school_id")
  .eq("is_synthetic", true)
  .eq("school_id", "aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427");
const out: unknown[] = [];
for (const s of sts ?? []) {
  const { data: ex } = await db
    .from("wf_customer_links")
    .select("id")
    .eq("connection_id", CONN)
    .eq("party_kind", "student")
    .eq("party_id", s.id)
    .eq("status", "linked")
    .maybeSingle();
  if (ex) {
    out.push({ student: s.full_name, skipped: "linked" });
    continue;
  }
  const r = await fetch(`${API_BASE}/contacts/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ name: s.full_name, relationship: ["CUSTOMER"] }),
  });
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok || !body["id"]) {
    out.push({ student: s.full_name, status: r.status, error: body });
    continue;
  }
  const { error } = await db.from("wf_customer_links").insert({
    org_id: "a9a4b7e2-ab44-4bcf-a1bf-ebce6489f074",
    connection_id: CONN,
    party_kind: "student",
    party_id: s.id,
    wafeq_contact_id: body["id"],
    status: "linked",
    basis: "create",
    reason: "إنشاء عميل تجريبي بموافقة المالك 14 ديسمبر",
  });
  out.push({
    student: s.full_name,
    contact: body["id"],
    linked: !error,
    error: error?.message,
  });
}
console.log(JSON.stringify(out, null, 1));
