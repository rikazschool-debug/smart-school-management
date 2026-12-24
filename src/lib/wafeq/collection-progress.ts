/** Rikaz record, Wafeq invoice approval and Wafeq payment confirmation are separate facts; none implies another. */
export type ProgressInput = {
  collection: {
    status: string;
    method: string;
    wafeq_id: string | null;
    accounting_confirmed: boolean;
  };
  transferApproved: boolean | null;
  invoices: {
    obligationId: string;
    invoiceId: string | null;
    finalizeState: string | null;
  }[];
  paymentState: string | null;
};
export type StageState = "done" | "waiting" | "unknown" | "blocked";
export function collectionProgress(input: ProgressInput) {
  const reversed = input.collection.status === "reversed";
  const missing = input.invoices.filter((i) => !i.invoiceId).map((i) => i.obligationId);
  const paid = input.collection.accounting_confirmed === true && !!input.collection.wafeq_id;
  let invoice: StageState,
    invoiceNote = "";
  if (missing.length) {
    invoice = "blocked";
    invoiceNote = "لا توجد فاتورة أصلية؛ أصدرها من «إصدار الفواتير» ثم تابع";
  } else if (
    paid ||
    (input.invoices.length > 0 && input.invoices.every((i) => i.finalizeState === "succeeded"))
  )
    invoice = "done";
  else if (
    input.invoices.some((i) => i.finalizeState === "unknown" || i.finalizeState === "processing")
  ) {
    invoice = "unknown";
    invoiceNote = "بانتظار التحقق من وافق";
  } else invoice = "waiting";
  let payment: StageState,
    paymentNote = "";
  if (paid) payment = "done";
  else if (input.paymentState === "unknown" || input.paymentState === "processing") {
    payment = "unknown";
    paymentNote = "بانتظار التحقق من وافق؛ لا يُعاد الإرسال";
  } else if (input.collection.method === "bank" && input.transferApproved !== true) {
    payment = "blocked";
    paymentNote = "الحوالة تنتظر اعتماد المحاسب";
  } else if (missing.length) {
    payment = "blocked";
    paymentNote = "ينتظر الفاتورة الأصلية";
  } else {
    payment = "waiting";
    paymentNote = "بانتظار تأكيد وافق";
  }
  return {
    recorded: !reversed,
    reversed,
    invoice,
    invoiceNote,
    payment,
    paymentNote,
    missingObligations: missing,
    documentId: paid ? input.collection.wafeq_id : null,
  };
}
