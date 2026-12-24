import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  createPaymentBody,
  fieldValue,
  setField,
  verifiedPayment,
  type GatewayConfig,
} from "./payment-gateway";
import { gateway, productionEnvironment, provider } from "./payment-gateway.server";
import { resolvePaymentUrl } from "./payment-transport.server";

type ProbeDetails = {
  revision: number;
  amount: number;
  status: string;
  transaction?: string;
  checkout?: string;
  expires: string;
};
type Probe = {
  id: string;
  gateway_id: string;
  org_id: string;
  details: ProbeDetails;
};

export async function productionProbe(id: string): Promise<Probe | null> {
  const r = await supabaseAdmin
    .from("pg_events")
    .select("*")
    .eq("id", id)
    .eq("event", "verification_probe")
    .maybeSingle();
  if (r.error) throw new Error("تعذّر قراءة اختبار التحقق");
  return r.data as unknown as Probe | null;
}

export async function createProductionProbe(id: string, actor: string, origin: string) {
  if (!productionEnvironment()) throw new Error("اختبار اعتماد الإنتاج متاح على VPS فقط");
  const g = await gateway(id),
    c = g.config;
  if (
    c.environment !== "production" ||
    c.simulated ||
    !g.row.last_test_ok ||
    c.verification === "unsupported"
  )
    throw new Error("احفظ إعداد إنتاج واختبر الاتصال أولًا");
  const probe = crypto.randomUUID();
  const details: ProbeDetails = {
    revision: g.row.revision,
    amount: 1,
    status: "creating",
    expires: new Date(Date.now() + 30 * 60_000).toISOString(),
  };
  const existing = await supabaseAdmin
    .from("pg_events")
    .select("id")
    .eq("gateway_id", id)
    .eq("event", "verification_probe")
    .eq("details->>revision" as never, String(g.row.revision))
    .in("details->>status" as never, ["creating", "ready", "unknown"])
    .limit(1);
  if (existing.error || existing.data?.length)
    throw new Error("يوجد اختبار قيد التنفيذ أو يحتاج مراجعة؛ لن يُرسل طلب آخر للمزوّد");
  const event = await supabaseAdmin.from("pg_events").insert({
    id: probe,
    org_id: g.row.org_id,
    gateway_id: id,
    actor_id: actor,
    event: "verification_probe",
    details,
  } as never);
  if (event.error) throw new Error("تعذّر إنشاء اختبار التحقق؛ لم يُرسل طلب للمزوّد");
  try {
    const body = createPaymentBody(c, details.amount, probe);
    if (c.returnUrlField)
      setField(body, c.returnUrlField, origin + "/app/integrations?tab=services");
    const output = await provider(c, g.credentials, c.createPath, c.createMethod, body, probe);
    const transaction = String(fieldValue(output, c.transactionField) ?? ""),
      checkout = String(fieldValue(output, c.urlField) ?? "");
    if (!transaction || transaction.length > 200)
      throw new Error("المزوّد لم يرجع معرّف عملية صالحًا");
    await resolvePaymentUrl(checkout, [
      new URL(c.baseUrl).hostname,
      ...c.checkoutHosts
        .split(",")
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean),
    ]);
    const ready = await supabaseAdmin
      .from("pg_events")
      .update({
        details: { ...details, status: "ready", transaction, checkout },
      } as never)
      .eq("id", probe)
      .select("id");
    if (ready.error || !ready.data?.length)
      throw new Error("تعذّر حفظ نتيجة الإنشاء؛ راجع العملية لدى المزوّد قبل إعادة الاختبار");
    return { id: probe, url: checkout };
  } catch (e) {
    await supabaseAdmin
      .from("pg_events")
      .update({ details: { ...details, status: "unknown" } } as never)
      .eq("id", probe);
    throw e;
  }
}

export async function completeProductionProbe(id: string, config: GatewayConfig, body: unknown) {
  const p = verifiedPayment(config, body);
  const r = await supabaseAdmin.rpc(
    "_pg_probe_confirm" as never,
    {
      _probe: id,
      _status: p.status,
      _transaction: p.transaction,
      _reference: p.reference,
      _amount: p.amount,
      _currency: p.currency,
    } as never,
  );
  if (r.error)
    throw new Error("لم ينجح اختبار التحقق: راجع المبلغ والعملة والمرجع والتوقيع ومدة الاختبار");
  return r.data as { status: string; duplicate?: boolean };
}
