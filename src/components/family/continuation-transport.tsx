import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bus, Check, MessageSquare, X } from "lucide-react";
import { toast } from "sonner";
import type { Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { CR_KEY, crRpc, stamp, TRANSPORT } from "@/lib/continuation";
import { ask } from "@/components/confirm";

export function ContinuationTransport({ orgId }: { orgId?: string }) {
  const { active } = useSession();
  const org = orgId || active?.orgId;
  const q = useQuery({
    queryKey: [...CR_KEY, "requests", org],
    enabled: !!org,
    queryFn: () => crRpc<Row[]>("cr_transport_requests", { _org: org }),
    retry: false,
  });
  const [status, setStatus] = useState("pending");
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const rows = (q.data ?? []).filter(
    (r) =>
      status === "all" ||
      (r["transport_decision"] === "accepted" || r["transport_state"] === "confirmed"
        ? "accepted"
        : r["transport_decision"] === "rejected"
          ? "rejected"
          : "pending") === status,
  );
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Bus className="size-5" />
          طلبات الاشتراك في الباصات
        </h2>
        <select
          aria-label="حالة طلب المواصلات"
          className={selectCls("sm:w-auto")}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="pending">بانتظار الموافقة</option>
          <option value="accepted">المقبولة والمسكنة</option>
          <option value="rejected">المرفوضة</option>
          <option value="all">كل الطلبات</option>
        </select>
      </div>
      {!rows.length ? (
        <p className="py-8 text-center text-muted-foreground">لا توجد طلبات مطابقة في نطاقك</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((r) => (
            <TransportIntent key={`${r["id"]}:${r["rev"]}`} row={r} />
          ))}
        </div>
      )}
    </section>
  );
}
function TransportIntent({ row }: { row: Row }) {
  const [bus, setBus] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const details = (row["transport_details"] ?? {}) as Row;
  const accepted =
    row["transport_decision"] === "accepted" || row["transport_state"] === "confirmed";
  const rejected = row["transport_decision"] === "rejected";
  const act = async (action: string) => {
    if (
      !(await ask(
        action === "approve"
          ? "الموافقة وتسكين الطالب في الباص وإنشاء الاشتراك بالمدة والرسوم المعتمدة؟"
          : action === "reject"
            ? "رفض طلب المواصلات؟"
            : "حفظ الملاحظة على الطلب؟",
      ))
    )
      return;
    setBusy(true);
    try {
      await crRpc("cr_transport_act", {
        _response: row["id"],
        _rev: row["rev"],
        _action: action,
        _bus: bus || null,
        _note: note || null,
      });
      toast.success(action === "approve" ? "تمت الموافقة وتسكين الطالب" : "حُفظ إجراء الطلب");
      await qc.invalidateQueries();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  };
  const fields = [
    ["المرحلة", row["stage"]],
    ["الصف / الشعبة", [row["grade"], row["section"]].filter(Boolean).join(" / ")],
    ["نوع النقل", TRANSPORT[String(row["transport_type"])]],
    [
      "مدة الاشتراك",
      details["duration"] === "year"
        ? "سنة كاملة"
        : details["duration"] === "term2"
          ? "الفصل الثاني"
          : details["duration"] === "term1"
            ? "الفصل الأول"
            : "غير محددة",
    ],
    ["المسار", details["route"]],
    ["الحي", details["district"]],
    ["العنوان", details["address"]],
    ["تفاصيل المبنى", details["building"]],
    ["نقطة الذهاب", row["outbound_point"]],
    ["نقطة العودة", row["return_point"]],
  ];
  return (
    <article
      aria-label={`طلب مواصلات ${row["student"]}`}
      className="min-w-0 space-y-3 rounded-lg border bg-card p-4"
    >
      <h3 className="font-bold">{row["student"]}</h3>
      <p className="text-sm text-muted-foreground">
        {row["school"]} · {row["year"]}
      </p>
      <p className="text-sm font-semibold">
        {accepted
          ? "مقبول — مسكّن في الباص"
          : rejected
            ? "مرفوض"
            : row["transport_state"] === "reconfirm"
              ? "بانتظار إعادة تأكيد ولي الأمر"
              : "بانتظار الموافقة والتسكين"}
      </p>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {fields.map(([label, value]) => (
          <div key={String(label)} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words">{value || "—"}</dd>
          </div>
        ))}
      </dl>
      {row["transport_note"] && (
        <p className="whitespace-pre-wrap border-t pt-3 text-sm">
          ملاحظة المدرسة: {row["transport_note"]}
        </p>
      )}
      <p className="text-xs text-muted-foreground">آخر رد: {stamp(row["updated_at"])}</p>
      {row["can_confirm"] && (
        <div className="space-y-3 border-t pt-3">
          {!accepted && !rejected && (
            <select
              aria-label={`باص ${row["student"]}`}
              className={selectCls()}
              value={bus}
              onChange={(e) => setBus(e.target.value)}
            >
              <option value="">اختر الباص للتسكين</option>
              {((row["buses"] ?? []) as Row[]).map((b) => (
                <option key={b["id"]} value={b["id"]}>
                  {b["code"]} · السعة {b["capacity"]}
                </option>
              ))}
            </select>
          )}
          <Textarea
            aria-label={`ملاحظة ${row["student"]}`}
            placeholder="ملاحظة أو سبب الرفض"
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {!accepted && !rejected && (
              <>
                <Button
                  disabled={busy || !bus || row["transport_state"] === "reconfirm"}
                  onClick={() => void act("approve")}
                >
                  <Check className="size-4" />
                  الموافقة والتسكين
                </Button>
                <Button
                  variant="destructive"
                  disabled={busy || note.trim().length < 3}
                  onClick={() => void act("reject")}
                >
                  <X className="size-4" />
                  رفض الطلب
                </Button>
              </>
            )}
            <Button
              variant="outline"
              disabled={busy || note.trim().length < 3}
              onClick={() => void act("note")}
            >
              <MessageSquare className="size-4" />
              حفظ الملاحظة
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}
