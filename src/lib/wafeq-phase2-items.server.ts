import { integrationOrigins } from "./integration-origins";
/** Owner-authorized creation of exactly the two approved workbook course items. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { phase2Access, phase2Read } from "./wafeq-phase2.server";
import { WAFEQ_PHASE2_ORGANIZATION } from "./wafeq-phase2-map";
import { WAFEQ_WORKBOOK_ADDITIONAL } from "./wafeq-phase2-workbook";
import { approvedRead, WAFEQ_WRITE_TEST_CONNECTIONS } from "./wafeq.server";
import { authHeaders } from "./wafeq";
import { requestHash, validateContract } from "./wafeq/financial";
import { p2Row, type P2Row } from "./wafeq-phase2";

const COURSE_SKUS = new Set(["DHB-COURSE-ACH", "DHB-COURSE-APT"]);
const referenceId = (value: unknown) => String(p2Row(value)["id"] ?? value ?? "");

export function itemWriteAuthority(secret: P2Row, connection: string) {
  if (
    !WAFEQ_WRITE_TEST_CONNECTIONS.has(connection) ||
    secret["environment"] !== "demo" ||
    secret["status"] !== "connected" ||
    secret["wafeq_organization_id"] !== WAFEQ_PHASE2_ORGANIZATION
  )
    throw new Error("إنشاء الصنفين غير مصرح لهذا الاتصال");
  if (secret["auth_method"] === "oauth") {
    const scopes = Array.isArray(secret["scopes"])
      ? secret["scopes"]
      : String(secret["scopes"] ?? "").split(/\s+/);
    // Official authorization: items have no independent scope; a restricted credential may change
    // them only when it has Read & write on at least one resource.
    if (
      !scopes.some((s) =>
        ["contacts.write", "invoices.write", "payments.write", "journals.write"].includes(s),
      ) ||
      !secret["access_token"]
    )
      throw new Error("يلزم تصريح كتابة واحد على الأقل في وافق");
  } else if (!secret["api_key"]) throw new Error("صلاحية الاتصال غير مكتملة");
}

export function courseItemAccounting(accounts: P2Row[], rates: P2Row[]) {
  const accountMatches = accounts.filter(
    (a) =>
      a["account_code"] === "417" && a["classification"] === "REVENUE" && a["is_posting"] === true,
  );
  const taxMatches = rates.filter(
    (r) => Number(r["rate"]) === 0.15 && r["tax_type"] === "SALES" && r["is_active"] !== false,
  );
  if (accountMatches.length !== 1 || taxMatches.length !== 1)
    throw new Error("يلزم حساب إيراد 417 وضريبة مبيعات 15% فريدان ومتحققان");
  return {
    revenue_account: String(accountMatches[0]!["id"]),
    revenue_tax_rate: String(taxMatches[0]!["id"]),
  };
}

export function courseItemPayload(sku: string, accounts: P2Row[], rates: P2Row[]) {
  const definition = WAFEQ_WORKBOOK_ADDITIONAL.find(
    (i) => i.sku === sku && i.active && COURSE_SKUS.has(i.sku),
  );
  if (!definition) throw new Error("الصنف خارج الصنفين المصرح بإنشائهما");
  return validateContract("item", {
    name: definition.name_ar,
    sku: definition.sku,
    external_id: `rikaz:phase2:${definition.sku}`,
    is_active: true,
    is_tracked_inventory: false,
    costing_method: "WEIGHTED_AVERAGE",
    ...courseItemAccounting(accounts, rates),
  });
}

export function courseItemProof(sku: string, items: P2Row[], accounts: P2Row[], rates: P2Row[]) {
  const payload = courseItemPayload(sku, accounts, rates),
    matches = items.filter((i) => i["sku"] === sku);
  if (matches.length !== 1) return undefined;
  const item = matches[0]!;
  const valid =
    item["name"] === payload["name"] &&
    (item["external_id"] === "" ||
      item["external_id"] == null ||
      item["external_id"] === payload["external_id"]) &&
    item["is_active"] === true &&
    item["is_tracked_inventory"] === false &&
    referenceId(item["revenue_account"]) === payload["revenue_account"] &&
    referenceId(item["revenue_tax_rate"]) === payload["revenue_tax_rate"];
  return valid && /^itm_[A-Za-z0-9_]+$/.test(String(item["id"])) ? String(item["id"]) : undefined;
}

async function runRpc(name: string, args: P2Row) {
  const r = await supabaseAdmin.rpc(name as never, args as never);
  if (r.error)
    throw new Error(
      "تعذر إجراء الصنف؛ توجد محاولة سابقة أو تغيرت الصلاحية. استرجع النتيجة بالقراءة أولًا",
    );
  return p2Row(r.data);
}

export async function executePhase2CourseItem(
  actor: string,
  org: string,
  connection: string,
  sku: string,
  confirmed: boolean,
) {
  if (confirmed !== true || !COURSE_SKUS.has(sku))
    throw new Error("يلزم تأكيد إنشاء أحد صنفي الدورتين فقط");
  const initial = await phase2Access(actor, org, connection);
  itemWriteAuthority(initial, connection);
  approvedRead(initial, connection, "items");
  const readAll = () =>
    Promise.all([
      phase2Read(actor, org, connection, "items", "items"),
      phase2Read(actor, org, connection, "accounts", "accounts"),
      phase2Read(actor, org, connection, "tax-rates", "taxRates"),
    ]);
  let [items, accounts, rates] = await readAll();
  const existing = items.filter((i) => i["sku"] === sku);
  if (existing.length) {
    const itemId = courseItemProof(sku, items, accounts, rates);
    if (!itemId) throw new Error("الصنف موجود ببيانات مختلفة أو مكرر؛ لم يُعدّل ولم يُنشأ بديل");
    return {
      itemId,
      sku,
      reused: true,
      verified: true,
      noProviderWrites: true,
    };
  }
  const payload = courseItemPayload(sku, accounts, rates),
    hash = requestHash({ sku, payload });
  const claim = await runRpc("_wf_p2_item_claim", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _sku: sku,
    _revision: initial["revision"],
    _organization: initial["wafeq_organization_id"],
    _hash: hash,
  });
  if (claim["dispatch"] !== true)
    throw new Error("توجد محاولة سابقة؛ استرجاع النتيجة بالقراءة فقط، ولا يُعاد إرسال إنشاء الصنف");
  const run = String(claim["id"]);
  let rejected = false;
  try {
    const current = await phase2Access(actor, org, connection);
    itemWriteAuthority(current, connection);
    if (
      current["revision"] !== initial["revision"] ||
      current["wafeq_organization_id"] !== initial["wafeq_organization_id"]
    )
      throw new Error("تغير الاتصال؛ لا إرسال");
    [items, accounts, rates] = await readAll();
    if (
      items.some((i) => i["sku"] === sku) ||
      requestHash(courseItemPayload(sku, accounts, rates)) !== requestHash(payload)
    )
      throw new Error("تغيرت الأصناف أو الحساب أو الضريبة؛ لا إرسال");
    const transport = await phase2Access(actor, org, connection);
    itemWriteAuthority(transport, connection);
    const headers = authHeaders(
      transport["auth_method"] === "oauth"
        ? { kind: "bearer", value: String(transport["access_token"]) }
        : { kind: "apiKey", value: String(transport["api_key"]) },
      String(transport["wafeq_organization_id"]),
    );
    headers.set("Content-Type", "application/json");
    headers.set("X-Wafeq-Idempotency-Key", run);
    const response = await fetch(integrationOrigins.wafeqApi + "/v1/items/", {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
      headers,
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      rejected =
        response.status >= 400 &&
        response.status < 500 &&
        response.status !== 408 &&
        response.status !== 429;
      await runRpc("_wf_p2_item_finish", {
        _actor: actor,
        _run: run,
        _state: rejected ? "rejected" : "unknown",
        _item: null,
      });
      throw new Error("لم يؤكد وافق إنشاء الصنف؛ لن يُعاد الإرسال تلقائيًا");
    }
    await response.body?.cancel();
    [items, accounts, rates] = await readAll();
    const itemId = courseItemProof(sku, items, accounts, rates);
    if (!itemId) throw new Error("لم تثبت القراءة اللاحقة هوية الصنف والحساب والضريبة");
    await runRpc("_wf_p2_item_finish", {
      _actor: actor,
      _run: run,
      _state: "succeeded",
      _item: itemId,
    });
    const persisted = await supabaseAdmin
      .from("wf_phase2_item_runs")
      .select("state,item_id")
      .eq("id", run)
      .single();
    if (
      persisted.error ||
      persisted.data.state !== "succeeded" ||
      persisted.data.item_id !== itemId
    )
      throw new Error("لم تتأكد إعادة قراءة نتيجة إنشاء الصنف");
    return {
      itemId,
      sku,
      reused: false,
      verified: true,
      persistenceVerified: true,
      noFinancialDocuments: true,
    };
  } catch (error) {
    if (!rejected)
      await runRpc("_wf_p2_item_finish", {
        _actor: actor,
        _run: run,
        _state: "unknown",
        _item: null,
      }).catch(() => undefined);
    throw error;
  }
}
