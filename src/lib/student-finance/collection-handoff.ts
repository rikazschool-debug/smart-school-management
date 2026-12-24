type Row = Record<string, unknown>;
/** Recover a lost collection response by its original request key, never a new write. */
export async function recordCollectionOnce(steps: {
  record: () => Promise<{ data: unknown; error: unknown }>;
  findExisting: () => Promise<{ data: { id: string } | null; error: unknown }>;
}) {
  try {
    const result = await steps.record();
    if (result.error) throw result.error;
    if (typeof result.data !== "string" || !result.data)
      throw new Error("collection_identity_missing");
    return result.data;
  } catch (cause) {
    let found;
    try {
      found = await steps.findExisting();
    } catch {
      throw new Error("collection_result_unknown");
    }
    if (found.error) throw new Error("collection_result_unknown");
    if (found.data) return found.data.id;
    // An empty read cannot prove an in-flight write will not commit later.
    const code = cause && typeof cause === "object" ? (cause as Row)["code"] : "";
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) throw cause; // Definitive PostgreSQL rollback.
    throw new Error("collection_result_unknown");
  }
}
/** Once recorded, receipt/worker failures must never masquerade as a failed collection. */
export async function completeCollectionHandoff(
  collectionId: string,
  steps: {
    notify: () => Promise<unknown>;
    readReceipt: () => Promise<{ data: Row[] | null; error: unknown }>;
  },
) {
  const warnings: string[] = [];
  let officialDocumentId: string | null = null;
  try {
    const notified = await steps.notify();
    if (notified && typeof notified === "object") {
      const r = notified as Row;
      if (
        (r["accountingConfirmed"] === true || r["alreadyAccounted"] === true) &&
        typeof r["documentId"] === "string"
      )
        officialDocumentId = r["documentId"];
      else if (r["bankReviewRequired"] === true)
        warnings.push("سُجل السداد؛ إرسال الحوالة إلى وافق ينتظر اعتماد المحاسب.");
      else if (r["queued"] === true && r["postingEnabled"] === false)
        warnings.push("سُجل السداد؛ لم يُرسل إلى وافق لأن الترحيل العام غير مفعّل.");
      else if (r["queued"] === true && r["accountingConfirmed"] === false)
        warnings.push(
          "سُجل السداد؛ لم يتأكد صدور سند وافق بعد. تابع العملية الموجودة دون تسجيل سداد آخر.",
        );
    }
  } catch {
    warnings.push("سُجل السداد؛ تعذرت متابعة الربط الآن. لا تُعد تسجيل السداد.");
  }
  let receipt: Row | null = null;
  try {
    const result = await steps.readReceipt();
    if (result.error) throw result.error;
    receipt = result.data?.find((r) => r["collection_id"] === collectionId) ?? null;
    if (!receipt && !officialDocumentId)
      warnings.push("سُجل السداد؛ لم تظهر نسخة السند بعد. أعد قراءة السند فقط.");
  } catch {
    if (!officialDocumentId)
      warnings.push("سُجل السداد؛ تعذرت قراءة السند. أعد القراءة فقط دون تسجيل سداد آخر.");
  }
  return { collectionId, receipt, warnings, officialDocumentId };
}
