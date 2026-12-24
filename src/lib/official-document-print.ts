/** Rasterize the authorized, already downloaded PDF only; never reconstruct official receipt data. */
export async function prepareOfficialDocumentPrint(base64: string): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({
    data: Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)),
  });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      const viewport = page.getViewport({ scale: 2.5 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("تعذر تجهيز صفحة الطباعة");
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      // Remove only empty outer paper margins, retaining every visible mark, including the official footer.
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = canvas.width,
        top = canvas.height,
        right = -1,
        bottom = -1;
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++) {
          const offset = (y * canvas.width + x) * 4;
          if (
            (pixels[offset + 3] ?? 0) > 0 &&
            Math.min(pixels[offset] ?? 255, pixels[offset + 1] ?? 255, pixels[offset + 2] ?? 255) <
              250
          ) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
      const cropped = document.createElement("canvas");
      if (right >= left && bottom >= top) {
        const margin = 24;
        left = Math.max(0, left - margin);
        top = Math.max(0, top - margin);
        right = Math.min(canvas.width - 1, right + margin);
        bottom = Math.min(canvas.height - 1, bottom + margin);
        cropped.width = right - left + 1;
        cropped.height = bottom - top + 1;
        const cropContext = cropped.getContext("2d");
        if (!cropContext) throw new Error("تعذر تجهيز هوامش الطباعة");
        cropContext.drawImage(
          canvas,
          left,
          top,
          cropped.width,
          cropped.height,
          0,
          0,
          cropped.width,
          cropped.height,
        );
      } else throw new Error("المستند الرسمي لا يحتوي على صفحة مرئية");
      pages.push(
        `<section class="official-print-page"><img alt="صفحة المستند الرسمي ${index}" src="${cropped.toDataURL("image/png")}" /></section>`,
      );
      cropped.width = 0;
      cropped.height = 0;
      canvas.width = 0;
      canvas.height = 0;
    }
    return `<style>@page{size:A4;margin:10mm}.official-print-page{width:190mm;height:276mm;margin:0 auto;display:flex;align-items:center;justify-content:center;break-inside:avoid;break-after:page}.official-print-page:last-child{break-after:auto}.official-print-page img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain}</style>${pages.join("")}`;
  } finally {
    await task.destroy();
  }
}
