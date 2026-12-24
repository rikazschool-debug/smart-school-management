import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  LayoutList,
  Printer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Filler } from "./filler";
import { printFrame } from "./form-print";
import { sectionProgress } from "./forms-model";
import type { SvSpec } from "./model";
import { useT } from "@/i18n";

type Data = Record<string, unknown>;

/** Short steps (one section per page) with a clear progress line; «عرض كل الأقسام» shows the long view. */
export function StepFiller({
  spec,
  data,
  onChange,
  missing,
  people,
  hidePrivate,
}: {
  spec: SvSpec;
  data: Data;
  onChange: (d: Data) => void;
  missing: string[];
  people?: { id: string; name: string }[] | undefined;
  hidePrivate?: boolean;
}) {
  const tr = useT();
  const [step, setStep] = useState(0);
  const [all, setAll] = useState(!spec.steps || spec.sections.length < 2);
  const prog = sectionProgress(spec, data);
  const req = prog.reduce((a, p) => a + p.required, 0);
  const done = req - prog.reduce((a, p) => a + p.missing, 0);
  const pct = req ? Math.round((done / req) * 100) : 100;
  const cur = Math.min(step, spec.sections.length - 1);
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold">
            {tr("ws19.form_ui.1", { done: String(done), req: String(req) })}
          </span>
          {spec.sections.length > 1 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setAll(!all)}>
              <LayoutList className="size-4" />
              {all ? tr("ws19.form_ui.2") : tr("ws19.form_ui.3")}
            </Button>
          )}
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={tr("ws19.form_ui.4")}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        {!all && (
          <ol
            className="mt-3 flex gap-1.5 overflow-x-auto [scrollbar-width:none]"
            aria-label={tr("ws19.form_ui.5")}
          >
            {prog.map((p, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-current={i === cur ? "step" : undefined}
                  onClick={() => setStep(i)}
                  className={`flex min-w-[9rem] items-center gap-1.5 rounded-lg border px-2 py-1.5 text-start text-xs ${i === cur ? "border-primary bg-primary/10 font-semibold" : "hover:bg-muted"}`}
                >
                  {p.missing ? (
                    <CircleDashed className="size-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <CheckCircle2 className="size-4 shrink-0 text-success" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate">
                      {i + 1}. {p.title}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {p.missing
                        ? tr("ws19.form_ui.6", { missing: String(p.missing) })
                        : p.required
                          ? tr("ws19.form_ui.7")
                          : tr("ws19.form_ui.8")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      <Filler
        spec={spec}
        data={data}
        onChange={onChange}
        missing={missing}
        people={people}
        hidePrivate={hidePrivate}
        {...(all ? {} : { only: cur })}
      />
      {!all && (
        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={cur === 0}
            onClick={() => setStep(cur - 1)}
          >
            <ChevronRight className="size-4" />
            {tr("ws19.form_ui.9")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={cur >= spec.sections.length - 1}
            onClick={() => setStep(cur + 1)}
          >
            {tr("ws19.form_ui.10")}
            <ChevronLeft className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

/** On-screen A4 preview of the exact print HTML; printing uses the same frame (choose «Save as PDF» for a PDF). */
export function PrintPreview({ html, title }: { html: string; title: string }) {
  const tr = useT();
  const ref = useRef<HTMLIFrameElement>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => {
            try {
              printFrame(ref.current);
            } catch (e) {
              toast.error(String((e as Error).message));
            }
          }}
        >
          <Printer className="size-4" />
          {tr("ws19.form_ui.11")}
        </Button>
        <span className="text-xs text-muted-foreground">{tr("ws19.form_ui.12")}</span>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-muted/40 p-3">
        <iframe
          ref={ref}
          title={tr("ws19.form_ui.13", { title: String(title) })}
          srcDoc={html}
          className="mx-auto block h-[70vh] w-full max-w-[794px] rounded bg-card shadow"
        />
      </div>
    </div>
  );
}
