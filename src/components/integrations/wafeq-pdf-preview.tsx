import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Renders the authorized original locally, never sends the file to an external viewer. */
export function WafeqPdfPreview({ blob }: { blob: Blob }) {
  const host = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1),
    [pages, setPages] = useState(0),
    [zoom, setZoom] = useState(1),
    [width, setWidth] = useState(0);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    setWidth(node.clientWidth);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let stopped = false;
    let destroy: (() => void) | undefined;
    setLoading(true);
    setError("");
    void (async () => {
      if (!width) return;
      const pdfjs = await import("pdfjs-dist"),
        worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      if (stopped) return;
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const task = pdfjs.getDocument({ data: await blob.arrayBuffer() });
      destroy = () => {
        void task.destroy();
      };
      const pdf = await task.promise;
      if (stopped) return;
      setPages(pdf.numPages);
      const original = await pdf.getPage(Math.min(page, pdf.numPages));
      if (stopped) return;
      const natural = original.getViewport({ scale: 1 }),
        scale = Math.max(0.1, (width - 16) / natural.width) * zoom;
      const viewport = original.getViewport({ scale }),
        node = canvas.current;
      if (!node) return;
      const context = node.getContext("2d");
      if (!context) throw new Error("canvas unavailable");
      node.width = Math.ceil(viewport.width);
      node.height = Math.ceil(viewport.height);
      node.style.width = `${viewport.width}px`;
      node.style.height = `${viewport.height}px`;
      await original.render({ canvas: node, canvasContext: context, viewport }).promise;
      if (!stopped) setLoading(false);
    })().catch(() => {
      if (!stopped) {
        setError("تعذرت معاينة الأصل داخل ركاز؛ يمكنك إعادة المحاولة أو تحميل الأصل.");
        setLoading(false);
      }
    });
    return () => {
      stopped = true;
      destroy?.();
    };
  }, [blob, page, zoom, width, retry]);
  return (
    <section aria-label="معاينة المستند الأصلي" className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-2">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            aria-label="تصغير المعاينة"
            disabled={zoom <= 0.5}
            onClick={() => setZoom((v) => Math.max(0.5, v - 0.25))}
          >
            <ZoomOut className="size-4" />
          </Button>
          <output aria-label="نسبة التكبير" className="min-w-12 text-center text-xs" dir="ltr">
            {Math.round(zoom * 100)}%
          </output>
          <Button
            size="icon"
            variant="outline"
            aria-label="تكبير المعاينة"
            disabled={zoom >= 2.5}
            onClick={() => setZoom((v) => Math.min(2.5, v + 0.25))}
          >
            <ZoomIn className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="ملاءمة عرض المستند"
            onClick={() => setZoom(1)}
          >
            <RotateCcw className="size-4" />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            aria-label="الصفحة السابقة"
            disabled={page <= 1}
            onClick={() => setPage((v) => v - 1)}
          >
            <ChevronRight className="size-4" />
          </Button>
          <span className="text-xs">
            صفحة {page} من {pages || "…"}
          </span>
          <Button
            size="icon"
            variant="outline"
            aria-label="الصفحة التالية"
            disabled={!pages || page >= pages}
            onClick={() => setPage((v) => v + 1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
        </div>
      </div>
      {loading && (
        <p role="status" className="text-sm text-muted-foreground">
          جارٍ عرض صفحة الأصل…
        </p>
      )}
      {error && (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{error}</p>
          <Button variant="outline" onClick={() => setRetry((v) => v + 1)}>
            إعادة المعاينة
          </Button>
        </div>
      )}
      <div
        ref={host}
        className="max-h-[55dvh] min-w-0 overflow-auto rounded-lg border bg-muted/30 p-2"
        dir="ltr"
      >
        <canvas
          ref={canvas}
          aria-label={`الصفحة ${page} من المستند الأصلي`}
          className="mx-auto bg-white"
          hidden={loading || !!error}
        />
      </div>
    </section>
  );
}
