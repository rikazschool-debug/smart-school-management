import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { buildSheet, sheetHtml, MASKED, type SheetItem, type SheetSection } from "@/lib/hr-sheet";
import { rpc, roleLabel } from "@/components/hr/shared";
import { useT } from "@/i18n";
import { lab } from "@/i18n/ws17";
import { HR_FIELDS } from "@/lib/hr-fields";

type Tf = ReturnType<typeof useT>;

/** النصوص العربية التي يبنيها lib/hr-sheet.ts (خارج هذه الدفعة) تُطابَق حرفيًا وتُترجم عبر القاموس. */
const ROW_KEY: Record<string, string> = {
  الفرع: "hr.f.school",
  "المسؤول المباشر": "hr.sheet.manager",
  الحالة: "hr.c.status",
  "تاريخ انتهاء الخدمة": "hr.sheet.endDate",
  "حساب الدخول": "hr.sheet.accLogin",
  "الوصول إلى «ملفي الوظيفي»": "hr.sheet.accSelf",
  الأدوار: "hr.sheet.accRoles",
  "قوالب الصلاحيات": "hr.sheet.accTemplates",
};
const FIELD_KEY: Record<string, string> = Object.fromEntries(
  HR_FIELDS.map((f) => [f.label, f.key]),
);
const VAL_KEY: Record<string, string> = {
  نعم: "hr.c.yes",
  لا: "hr.c.no",
  ذكر: "hr.sh.gender.male",
  أنثى: "hr.sh.gender.female",
  "على رأس العمل": "hr.sh.st.active",
  "موقوف مؤقتًا": "hr.sh.st.suspended",
  "انتهت الخدمة": "hr.sh.st.ended",
  مرتبط: "hr.sheet.linked",
  "لا يوجد حساب مرتبط": "hr.sheet.notLinked",
  مفعّل: "hr.sheet.enabled",
  "غير مفعّل": "hr.sheet.notEnabled",
  "الموارد البشرية (افتراضي)": "hr.mgr.hrDefault",
  "مدير النظام": "hr.sheet.owner",
  [MASKED]: "hr.sheet.masked",
};
function sheetValue(t: Tf, v: string): string {
  if (!v) return v;
  if (VAL_KEY[v]) return t(VAL_KEY[v]);
  return v
    .replace(/\(ميلادي\)/g, `(${t("hr.sh.cal.gregorian")})`)
    .replace(/\(هجري\)/g, `(${t("hr.sh.cal.hijri")})`)
    .replace(/ \(موقوف\)/g, t("hr.sheet.suspSuffix"));
}
function translateSheet(secs: SheetSection[], t: Tf): SheetSection[] {
  return secs.map((s) => ({
    ...s,
    title: lab(t, "hr.sheet.g." + s.key, s.title),
    rows: s.rows.map((r) => ({
      ...r,
      label: lab(
        t,
        ROW_KEY[r.label] ?? (FIELD_KEY[r.label] ? "hr.f." + FIELD_KEY[r.label] : ""),
        r.label,
      ),
      value: sheetValue(t, r.value),
    })),
  }));
}

/** On-screen employee file: same sections and order as «إضافة موظف» and the printout. */
export function EmployeeSheetView({ item }: { item: SheetItem }) {
  const t = useT();
  const secs = translateSheet(buildSheet(item, roleLabel), t);
  return (
    <div className="space-y-3" aria-label={t("hr.sheet.aria")}>
      {secs.map((s, i) => (
        <section key={s.key} className="rounded-lg border p-3" aria-label={s.title}>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold">
            <span className="grid size-6 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
              {i + 1}
            </span>
            {s.title}
          </h3>
          <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {s.rows.map((r) => (
              <div key={r.label} className="rounded-lg bg-secondary/40 p-2">
                <dt className="text-xs text-muted-foreground">{r.label}</dt>
                <dd
                  className={
                    r.masked && !r.value.startsWith("••••")
                      ? "text-xs text-muted-foreground"
                      : "font-medium"
                  }
                >
                  {r.value ? <bdi dir={r.ltr ? "ltr" : undefined}>{r.value}</bdi> : "—"}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

type PrintRes = { items: SheetItem[]; refused: number };

/** Arabic preview, then the browser print dialog. The server checks view + print + branch scope per employee and logs it. */
export function EmployeePrintDialog({
  org,
  ids,
  onClose,
}: {
  org: string;
  ids: string[];
  onClose: () => void;
}) {
  const t = useT();
  const { active } = useSession();
  const frame = useRef<HTMLIFrameElement>(null);
  const q = useQuery({
    queryKey: ["hr-print", org, ids],
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: () => rpc<PrintRes>("hr_employee_print", { _org: org, _ids: ids }),
  });
  const items = q.data?.items ?? [];
  const html = q.data ? sheetHtml(items, { org: active?.orgName, roleLabel }) : "";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl" dir="rtl">
        <DialogHeader>
          <DialogTitle>
            {t(ids.length > 1 ? "hr.sheet.printTitleMany" : "hr.sheet.printTitle")}
          </DialogTitle>
          <DialogDescription>{t("hr.sheet.printDesc")}</DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <LoadingState rows={3} />
        ) : q.error ? (
          <ErrorState message={arabicError(q.error)} />
        ) : (
          <div className="space-y-2">
            <p className="text-sm">
              {t("hr.sheet.ready", { n: items.length })}
              {q.data!.refused ? (
                <span className="ms-2 rounded bg-warning/15 px-2 py-0.5 text-xs">
                  {t("hr.sheet.excluded", { n: q.data!.refused })}
                </span>
              ) : null}
            </p>
            {items.length > 0 && (
              <iframe
                ref={frame}
                title={t("hr.sheet.previewTitle")}
                srcDoc={html}
                className="h-[65vh] w-full rounded-lg border bg-card"
              />
            )}
            <div className="flex gap-2">
              <Button
                disabled={!items.length}
                onClick={() => frame.current?.contentWindow?.print()}
              >
                <Printer className="size-4" />
                {t("hr.c.print")}
              </Button>
              <Button variant="ghost" onClick={onClose}>
                {t("hr.c.close")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
