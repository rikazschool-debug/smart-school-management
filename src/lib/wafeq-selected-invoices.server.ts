import { testDatabaseOrigin } from "./test-backend-pin";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { buildSourcePreview, type JsonRow } from "./wafeq/financial";
import { applyServiceItem } from "./wafeq-service-item.server";
import { applyInvoiceGuardianFields } from "./wafeq-guardian-fields.server";
import { phase2Documents } from "./wafeq-phase2.server";
import { phase2SimulateDraft } from "./wafeq-phase2-execution.server";
import { stageWafeqSourceJourney, runExternalWafeqWorker } from "./wafeq-financial.server";
import { wafeqOperationError, safeWafeqOperationCode } from "./wafeq-operation-errors";
export type SelectedInvoiceInput = {
  orgId: string;
  connectionId: string;
  schoolId: string;
  yearId: string;
  studentIds: string[];
};
export type SelectedInvoiceItem = {
  studentId: string;
  sourceId: string;
  state: "new" | "existing" | "blocked" | "unknown" | "simulated" | "confirmed";
  documentId: string | null;
  reason: string;
};
async function rpc(name: string, args: JsonRow): Promise<JsonRow> {
  const r = await supabaseAdmin.rpc(name as never, args as never);
  if (r.error) throw new Error("تعذر الإجراء ضمن صلاحيات المدرسة والاتصال");
  return r.data as JsonRow;
}
/** GET-only official discovery. Never create a source, record payment or change sending settings. */
export async function previewSelectedInvoices(actor: string, input: SelectedInvoiceInput) {
  await rpc("_wf_connection_authorize", {
    _actor: actor,
    _org: input.orgId,
    _connection: input.connectionId,
    _action: "manage",
  });
  const school = await supabaseAdmin
    .from("schools")
    .select("org_id")
    .eq("id", input.schoolId)
    .single();
  if (school.error || school.data.org_id !== input.orgId) throw new Error("المدرسة خارج المنشأة");
  const students = await supabaseAdmin
    .from("students")
    .select("id")
    .eq("school_id", input.schoolId)
    .in("id", input.studentIds);
  if (students.error || students.data.length !== new Set(input.studentIds).size)
    throw new Error("أحد الطلاب خارج المدرسة المحددة");
  const dues = await supabaseAdmin
    .from("sf_obligations")
    .select("id,student_id,wafeq_id,status")
    .eq("school_id", input.schoolId)
    .eq("year_id", input.yearId)
    .in("student_id", input.studentIds)
    .order("id");
  if (dues.error) throw new Error("تعذر قراءة المستحقات");
  const items: SelectedInvoiceItem[] = [];
  for (const student of students.data) {
    let official: JsonRow[] = [];
    let readFailed = false;
    try {
      const result = await phase2Documents(actor, input.orgId, input.connectionId, student.id);
      official = Array.isArray(result.invoices) ? result.invoices : [];
    } catch {
      readFailed = true;
    }
    for (const due of dues.data.filter(
      (d) =>
        d.student_id === student.id &&
        !["void", "exempt", "cancelled", "reversed"].includes(d.status),
    )) {
      const matches = official.filter(
        (doc) =>
          doc["external_id"] === `rikaz:sf_obligations:${due.id}` ||
          (due.wafeq_id && doc["id"] === due.wafeq_id),
      );
      const item: SelectedInvoiceItem = {
        studentId: student.id,
        sourceId: due.id,
        state: "new",
        documentId: null,
        reason: "",
      };
      if (readFailed || matches.length > 1) {
        item.state = "unknown";
        item.reason = "بانتظار التحقق من وافق؛ لم يثبت وجود فاتورة وحيدة أو غيابها";
      } else if (matches.length === 1) {
        item.state = "existing";
        item.documentId = String(matches[0]!["id"]);
        item.reason = "تجاوز الإصدار وإعادة استخدام رابط الفاتورة القائمة، مسودة أو معتمدة";
      } else if (due.wafeq_id) {
        item.state = "unknown";
        item.reason = "الفاتورة المرتبطة لم تظهر في القراءة المصرح بها؛ لا يُعاد الإصدار";
      } else
        try {
          const projection = await rpc("_wf_source_projection", {
            _actor: actor,
            _org: input.orgId,
            _connection: input.connectionId,
            _type: "sf_obligations",
            _id: due.id,
          });
          const preview = buildSourcePreview(
            projection["source"] as JsonRow,
            projection["mapping_snapshot"] as JsonRow,
          );
          await applyServiceItem(input.connectionId, preview);
          await applyInvoiceGuardianFields(actor, input.orgId, input.connectionId, preview);
          if (preview.payload["status"] !== "DRAFT")
            preview.blockers.push("draft_invoice_policy_required");
          const prior = await supabaseAdmin
            .from("wf_operations")
            .select("state,wafeq_id,attempts,last_error")
            .eq("connection_id", input.connectionId)
            .eq("source_type", "sf_obligations")
            .eq("source_id", due.id)
            .eq("operation", "invoice.create")
            .maybeSingle();
          if (prior.error) throw new Error("تعذر التحقق من العملية السابقة");
          if (
            prior.data?.wafeq_id ||
            ["unknown", "processing"].includes(String(prior.data?.state)) ||
            Number(prior.data?.attempts) > 0
          ) {
            item.state = "unknown";
            item.reason = "توجد محاولة سابقة؛ بانتظار التحقق من وافق دون طلب إنشاء جديد";
          } else if (preview.blockers.length) {
            item.state = "blocked";
            item.reason = preview.blockers.map(wafeqOperationError).join(" · ");
          }
        } catch (e) {
          item.state = "blocked";
          item.reason =
            e instanceof Error
              ? wafeqOperationError(safeWafeqOperationCode(e.message))
              : "راجع المصدر والتعيينات المحاسبية";
        }
      items.push(item);
    }
  }
  return {
    items,
    newCount: items.filter((i) => i.state === "new").length,
    existingCount: items.filter((i) => i.state === "existing").length,
    blockedCount: items.filter((i) => i.state === "blocked" || i.state === "unknown").length,
  };
}
/** Recheck the complete preflight at confirmation. Identity and fencing remain in the existing wf_operations engine. */
export async function issueSelectedInvoices(
  actor: string,
  input: SelectedInvoiceInput,
  simulation: boolean,
) {
  if (process.env["SUPABASE_URL"] !== testDatabaseOrigin)
    throw new Error("متاح في بيئة الاختبار فقط");
  const preview = await previewSelectedInvoices(actor, input);
  const targets = preview.items.filter((i) => i.state === "new");
  if (!targets.length) return { ...preview, simulation };
  // Simulation must not release any real worker gate, even if current connection sending is open.
  if (!simulation)
    await rpc("_wf_request_student_invoices", {
      _actor: actor,
      _org: input.orgId,
      _connection: input.connectionId,
      _school: input.schoolId,
      _year: input.yearId,
      _ids: targets.map((i) => i.sourceId),
    });
  for (const item of targets) {
    try {
      if (simulation) {
        // Reuse the existing persistent multi-invoice simulation; no wf posting authority is opened.
        const result = await phase2SimulateDraft(actor, input.orgId, input.connectionId, {
          studentId: item.studentId,
          obligationIds: [item.sourceId],
          edits: [],
        });
        item.state = "simulated";
        item.reason = result.replayed
          ? "استُرجعت مسودة المحاكاة نفسها"
          : "حُفظت مسودة محاكاة؛ ليست فاتورة رسمية";
      } else {
        await stageWafeqSourceJourney(
          actor,
          input.orgId,
          input.connectionId,
          "sf_obligations",
          item.sourceId,
        );
        await runExternalWafeqWorker(actor, input.orgId, undefined, [item.sourceId], {
          connectionId: input.connectionId,
          prepareSources: false,
          limit: 1,
        });
        const saved = await supabaseAdmin
          .from("wf_operations")
          .select("state,wafeq_id")
          .eq("connection_id", input.connectionId)
          .eq("source_type", "sf_obligations")
          .eq("source_id", item.sourceId)
          .eq("operation", "invoice.create")
          .single();
        if (!saved.error && saved.data.state === "succeeded" && saved.data.wafeq_id) {
          item.state = "confirmed";
          item.documentId = saved.data.wafeq_id;
          item.reason = "تأكدت المسودة في وافق";
        } else {
          item.state = "unknown";
          item.reason = "بانتظار التحقق من وافق";
        }
      }
    } catch (e) {
      // A refused simulation wrote nothing; a real request whose reply was lost stays undecided and is never repeated blindly.
      if (simulation) {
        item.state = "blocked";
        item.reason =
          e instanceof Error && /[\u0600-\u06FF]/.test(e.message)
            ? e.message
            : "تعذرت المحاكاة؛ راجع المصدر والتعيينات";
      } else {
        item.state = "unknown";
        item.reason = "بانتظار التحقق من وافق؛ لا تُكرر طلب الإنشاء";
      }
    }
  }
  return {
    ...preview,
    blockedCount: preview.items.filter((i) => i.state === "blocked" || i.state === "unknown")
      .length,
    simulation,
  };
}
