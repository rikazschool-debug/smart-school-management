import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
const input = z.object({
  schoolId: z.string().uuid(),
  yearId: z.string().uuid(),
  connectionId: z.string().uuid(),
  q: z.string().max(100).default(""),
  from: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .default(""),
  to: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .default(""),
  status: z.string().max(40).default(""),
  page: z.number().int().min(0).max(100000).default(0),
});
/** Official invoices of the caller's authorized students only; every student is re-authorized by the per-student read fence. */
export const readSchoolWafeqInvoices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    const allowed = await context.supabase.rpc("sf_can", {
      _school: data.schoolId,
      _action: "view",
    });
    if (allowed.error || allowed.data !== true) throw new Error("غير مصرح بعرض حسابات الطلاب");
    const school = await context.supabase
      .from("schools")
      .select("org_id")
      .eq("id", data.schoolId)
      .single();
    if (school.error) throw new Error("المدرسة خارج النطاق");
    const report = await context.supabase.rpc("sf_report", {
      _school: data.schoolId,
      _year: data.yearId,
    });
    if (report.error) throw new Error("تعذر قراءة الطلاب المصرح بهم");
    const all = ((report.data as unknown as { students: Record<string, unknown>[] }).students ?? [])
      .map((s) => ({ id: String(s["id"]), name: String(s["name"] ?? "") }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const identities = await context.supabase
      .from("students")
      .select("id,student_no,csmart_no")
      .eq("school_id", data.schoolId)
      .limit(20000);
    if (identities.error) throw new Error("تعذر قراءة أرقام الطلاب");
    const numberOf = (id: string) => {
      const s = identities.data.find((x) => x.id === id);
      return s?.student_no ?? s?.csmart_no ?? null;
    };
    const q = data.q.trim().toLowerCase();
    // Student name/number narrows the students first; an invoice number carrying its source id resolves to its student.
    let pool = all,
      byInvoice = false;
    if (q) {
      const byStudent = all.filter(
        (s) => s.name.toLowerCase().includes(q) || String(numberOf(s.id) ?? "").toLowerCase() === q,
      );
      const source = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(q)?.[0];
      if (byStudent.length) pool = byStudent;
      else if (source) {
        const owner = (
          (report.data as unknown as { students: Record<string, unknown>[] }).students ?? []
        ).find((s) =>
          (Array.isArray(s["obligations"])
            ? (s["obligations"] as Record<string, unknown>[])
            : []
          ).some((o) => o["id"] === source),
        );
        pool = owner ? all.filter((s) => s.id === String(owner["id"])) : [];
        byInvoice = true;
      } else byInvoice = true;
    }
    const { phase2Documents } = await import("./wafeq-phase2.server");
    const page = pool.slice(data.page * 10, data.page * 10 + 10);
    const rows: Record<string, string | null>[] = [];
    const errors: string[] = [];
    const s = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
    for (const student of page) {
      try {
        const documents = await phase2Documents(
          context.userId,
          school.data.org_id,
          data.connectionId,
          student.id,
        );
        if (documents.branchScopeNotice)
          errors.push(`${student.name}: بعض الفواتير خارج نطاق الفرع المثبت ولم تُعرض`);
        for (const invoice of documents.invoices) {
          const number = s(invoice["invoice_number"]),
            date = s(invoice["invoice_date"]);
          if (
            byInvoice &&
            q &&
            !String(number ?? "")
              .toLowerCase()
              .includes(q)
          )
            continue;
          if (
            (data.from && (!date || date < data.from)) ||
            (data.to && (!date || date > data.to)) ||
            (data.status && invoice["status"] !== data.status)
          )
            continue;
          rows.push({
            id: String(invoice["id"]),
            studentId: student.id,
            studentName: student.name,
            studentNumber: numberOf(student.id),
            invoice_number: number,
            invoice_date: date,
            status: s(invoice["status"]),
            amount: s(invoice["amount"]),
            tax_amount: s(invoice["tax_amount"]),
            balance: s(invoice["balance"]),
            paid_amount: s(invoice["paid_amount"] ?? invoice["amount_paid"]),
            currency: s(invoice["currency"]),
          });
        }
      } catch {
        errors.push(`تعذر جلب فواتير ${student.name}؛ البيانات غير مكتملة`);
      }
    }
    return {
      rows,
      errors,
      hasNext: (data.page + 1) * 10 < pool.length,
      scannedStudents: page.length,
      matchedStudents: pool.length,
      totalStudents: all.length,
      invoiceNumberScan: byInvoice && pool.length > 10,
    };
  });
