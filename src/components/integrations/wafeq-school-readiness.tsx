import { Button } from "@/components/ui/button";
import type { WafeqRow } from "@/lib/wafeq-display";
import { setupConnectionReady } from "@/lib/wafeq-phase1";
import { approvalPresentation } from "./wafeq-workspace-context";
import { WafeqSection } from "./wafeq-ui";

export function schoolMappingReadiness(
  data: WafeqRow | undefined,
  school: string,
  pending: boolean,
  failed: boolean,
) {
  if (!school) return "select";
  if (pending) return "pending";
  if (
    failed ||
    !data ||
    !Array.isArray(data["missing_setup"]) ||
    !Array.isArray(data["missing_policies"])
  )
    return "unknown";
  const missing = (data["missing_setup"] as WafeqRow[]).some(
    (item) =>
      (!item["school_id"] || item["school_id"] === school) &&
      !["connection", "school_link"].includes(String(item["code"])),
  );
  return missing || data["missing_policies"].length > 0 ? "missing" : "ready";
}

export function schoolHasLiveLink(links: WafeqRow[], school: string, today: string) {
  return links.some(
    (l) =>
      l["school_id"] === school &&
      l["approved"] === true &&
      !l["cancelled_at"] &&
      (!l["effective_from"] || String(l["effective_from"]) <= today) &&
      (!l["effective_to"] || String(l["effective_to"]) >= today),
  );
}

export function WafeqSchoolReadiness({
  connection,
  monitor,
  school,
  linked,
  readiness,
  pending,
  failed,
  onStep,
  onFollowUp,
  delegated = false,
}: {
  connection: WafeqRow;
  monitor?: WafeqRow | undefined;
  school?: WafeqRow | undefined;
  linked?: boolean | undefined;
  readiness?: WafeqRow | undefined;
  pending: boolean;
  failed: boolean;
  onStep: (step: number) => void;
  onFollowUp: () => void;
  delegated?: boolean;
}) {
  const id = String(school?.["id"] ?? "");
  const name = String(school?.["name"] ?? "");
  const mapping = schoolMappingReadiness(readiness, id, pending, failed);
  const read = approvalPresentation(monitor, pending, failed);
  const connected = setupConnectionReady(connection);
  const label =
    !connected || !read.startsWith("ساري")
      ? "مراجعة التحقق وتصريح القراءة"
      : linked !== true
        ? "فتح ربط المدرسة"
        : mapping === "missing"
          ? `عرض نواقص ${name}`
          : "فتح المتابعة";
  const canAct = !!id && !pending && !failed && linked !== undefined && mapping !== "unknown";
  return (
    <WafeqSection title="جاهزية ربط المدرسة" description={id ? name : "كل المدارس المصرح بها"}>
      {!id ? (
        <p role="status" className="text-sm">
          اختر مدرسة من «نطاق المدرسة» لمراجعة جاهزيتها الفردية. عدم الاختيار لا يعني فشل الربط.
        </p>
      ) : (
        <>
          <dl
            aria-label="جاهزية المدرسة المختارة"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {[
              [
                "التحقق من الاتصال",
                pending
                  ? "جارٍ التحقق"
                  : failed
                    ? "تعذر التحقق"
                    : connected
                      ? "متحقق"
                      : "يحتاج تحققًا",
              ],
              ["صلاحية القراءة", read],
              [
                "ربط المدرسة",
                pending
                  ? "جارٍ التحقق"
                  : failed || linked === undefined
                    ? "تعذر التحقق"
                    : linked
                      ? "مرتبطة ومعتمدة"
                      : "غير مكتمل",
              ],
              [
                "التعيينات المحاسبية",
                mapping === "pending"
                  ? "جارٍ التحقق"
                  : mapping === "unknown"
                    ? "تعذر التحقق"
                    : mapping === "ready"
                      ? "مكتملة ضمن المدرسة"
                      : "توجد نواقص ضمن المدرسة",
              ],
            ].map(([title, value]) => (
              <div key={title} className="rounded-lg bg-muted/30 p-3 text-sm">
                <dt className="text-xs text-muted-foreground">{title}</dt>
                <dd className="mt-1 font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p role="status" className="text-sm">
            {pending
              ? "جارٍ مراجعة الحالة المحفوظة…"
              : failed || mapping === "unknown"
                ? "تعذر التحقق؛ لا تُعد المدرسة جاهزة حتى تكتمل القراءة."
                : linked
                  ? mapping === "missing"
                    ? "ربط المدرسة متحقق؛ الخطوة التالية معالجة التعيينات الناقصة."
                    : "ربط المدرسة متحقق؛ راجع حالة الاتصال والقراءة قبل المتابعة."
                  : "استكمل سجل ربط المدرسة ثم راجع تعييناتها."}
          </p>
          {delegated &&
          (!connected || !read.startsWith("ساري") || linked !== true || mapping === "missing") ? (
            <p className="text-sm text-muted-foreground">
              المعالجة تتطلب مدير النظام؛ صلاحيتك الحالية للعرض فقط.
            </p>
          ) : (
            <Button
              disabled={!canAct}
              onClick={() =>
                !connected || !read.startsWith("ساري")
                  ? onStep(2)
                  : linked !== true
                    ? onStep(3)
                    : onFollowUp()
              }
            >
              {label}
            </Button>
          )}
        </>
      )}
    </WafeqSection>
  );
}
