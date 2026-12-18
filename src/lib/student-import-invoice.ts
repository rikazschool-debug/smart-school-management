import { invoiceIssueText, type InvoiceIssue } from "./student-intake";

export type ImportedInvoiceStage = { ok: boolean; msg: string };

/** One imported student uses the exact same saved-student invoice path as the manual wizard. */
export async function importedInvoiceStage(
  studentId: string,
  issue: (studentId: string) => Promise<InvoiceIssue>,
): Promise<ImportedInvoiceStage> {
  try {
    const result = await issue(studentId);
    return {
      ok: result.state === "sent",
      msg: invoiceIssueText(result) || "لم تُرسل فاتورة: لا توجد مستحقات مفتوحة لهذا الطالب.",
    };
  } catch {
    return { ok: false, msg: "الطالب والرسوم محفوظان، وتعذّر إرسال الفاتورة إلى وافق الآن." };
  }
}
