import { tl } from "@/i18n";
import { useState } from "react";
import { toast } from "sonner";
import { FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportPdf, exportXlsx, printReport, type ExportMeta } from "@/lib/export";
import { useT } from "@/i18n";

type Cell = string | number | null;

/** One Excel/PDF/print trio for every procurement section; exports exactly the rows the section shows (already scoped by the server).
 * `print` replaces the shared report print with the section's own document (the payment-request list has its own layout);
 * `printLabel` names that button where a bare «طباعة» would be ambiguous, e.g. the selected-rows bar. */
export function ExportButtons({
  meta,
  headers,
  rows,
  print,
  printLabel,
}: {
  meta: ExportMeta;
  headers: string[];
  rows: () => Cell[][];
  print?: (() => void) | undefined;
  printLabel?: string | undefined;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  async function run(kind: "xlsx" | "pdf") {
    const data = rows();
    if (!data.length) {
      toast.error(t("ws22.pc.exportbuttons.1"));
      return;
    }
    setBusy(true);
    try {
      if (kind === "xlsx") exportXlsx(meta, headers, data as never);
      else await exportPdf(meta, headers, data as never);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function doPrint() {
    if (print) {
      print();
      return;
    }
    const data = rows();
    if (!data.length) {
      toast.error(t("ws22.pc.exportbuttons.1"));
      return;
    }
    try {
      printReport(meta, headers, data as never);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="flex gap-1">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void run("xlsx")}>
        <FileSpreadsheet className="size-4" />
        Excel
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void run("pdf")}>
        <FileDown className="size-4" />
        PDF
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={doPrint}>
        <Printer className="size-4" />
        {printLabel ?? tl("طباعة")}
      </Button>
    </div>
  );
}
