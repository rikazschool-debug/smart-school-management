/** Official Wafeq serial from selectable PDF text only; never infer it from an ID or reference. */
export function receiptNumberFromText(text: string): string | null {
  const serials = [...new Set(text.match(/\bSYS-CUS-PAY-[0-9]+\b/g) ?? [])];
  return serials.length === 1 ? serials[0]! : null;
}
export async function receiptNumberFromPdf(base64: string): Promise<string | null> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({
    data: Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)),
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 20) throw new Error("السند يتجاوز حد القراءة");
    const text: string[] = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      const content = await page.getTextContent();
      text.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    return receiptNumberFromText(text.join(" "));
  } finally {
    await task.destroy();
  }
}
