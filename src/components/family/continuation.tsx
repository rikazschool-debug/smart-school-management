import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bus, CalendarCheck, Check, Save } from "lucide-react";
import { toast } from "sonner";
import type { Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import {
  CR_KEY,
  crRpc,
  replyPayload,
  stamp,
  TRANSPORT,
  TRANSFER,
  transportPrice,
} from "@/lib/continuation";

export function FamilyContinuation() {
  const q = useQuery({
    queryKey: [...CR_KEY, "family"],
    queryFn: () => crRpc<Row[]>("cr_family"),
    retry: false,
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  if (!q.data?.length) return null;
  return (
    <section className="space-y-4 border-b pb-6" aria-label="تأكيد استمرار الأبناء">
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <CalendarCheck className="size-5 text-primary" />
        تأكيد استمرار الأبناء
      </h2>
      <div className="grid gap-4 xl:grid-cols-2">
        {q.data.map((child) => (
          <ChildReply
            key={`${child["campaign_id"]}:${child["student_id"]}:${child["response"]?.rev ?? 0}`}
            child={child}
          />
        ))}
      </div>
    </section>
  );
}
function ChildReply({ child }: { child: Row }) {
  const qc = useQueryClient();
  const saved = child["response"] as Row | null;
  const [choice, setChoice] = useState(String(saved?.["choice"] ?? ""));
  const [destination, setDestination] = useState(String(saved?.["destination_school_id"] ?? ""));
  const [transport, setTransport] = useState(String(saved?.["transport_type"] ?? "none"));
  const [reason, setReason] = useState(String(saved?.["reason"] ?? ""));
  const [outbound, setOutbound] = useState(String(saved?.["outbound_point"] ?? ""));
  const [back, setBack] = useState(String(saved?.["return_point"] ?? ""));
  const [details, setDetails] = useState<Row>(
    saved?.["transport_details"] ?? {
      duration: "term1",
      route: "",
      district: "",
      address: "",
      building: "",
    },
  );
  const [busy, setBusy] = useState(false);
  const school = choice === "transfer" ? destination : String(child["school_id"]);
  const options = useQuery({
    queryKey: [...CR_KEY, "options", child["campaign_id"], child["student_id"], school],
    enabled: !!school,
    queryFn: () =>
      crRpc<Row>("cr_options", {
        _campaign: child["campaign_id"],
        _student: child["student_id"],
        _school: school,
      }),
    retry: false,
  });
  const price = transportPrice((options.data?.["prices"] ?? []) as Row[], transport);
  const transfer = child["transfer"] as Row | null;
  const enrollment = child["enrollment"] as Row | null;
  const locked =
    !child["can_reply"] ||
    saved?.["transport_state"] === "confirmed" ||
    transfer?.["status"] === "completed";
  const save = async () => {
    setBusy(true);
    try {
      await crRpc("cr_reply_transport", {
        _campaign: child["campaign_id"],
        _student: child["student_id"],
        _rev: saved?.["rev"] ?? 0,
        _p: replyPayload(choice, transport, destination, reason, outbound, back),
        _details: details,
      });
      toast.success("حُفظ رد هذا الابن");
      await qc.invalidateQueries({ queryKey: CR_KEY });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <article
      className="min-w-0 space-y-4 rounded-lg border bg-card p-4"
      aria-label={`استمرار ${child["student"]}`}
    >
      <header className="space-y-1">
        <h3 className="font-bold">{child["student"]}</h3>
        <p className="text-sm text-muted-foreground">
          {child["school"]} · {child["grade"]}
        </p>
        <p className="text-sm font-semibold">العام الجديد: {child["year"]}</p>
        <p className="text-xs text-muted-foreground">
          آخر موعد: {stamp(child["deadline"])} · توقيت الرياض
        </p>
      </header>
      {saved && (
        <p className="flex items-center gap-2 text-xs text-success">
          <Check className="size-4" />
          آخر رد محفوظ: {stamp(saved["updated_at"])}
        </p>
      )}
      <fieldset disabled={locked || busy} className="min-w-0 space-y-4">
        <label className="block space-y-1 text-sm font-semibold">
          <span className="block">رغبة الاستمرار</span>
          <select
            aria-label="رغبة الاستمرار"
            className={selectCls("w-full")}
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="">اختر الرغبة</option>
            <option value="stay">الاستمرار في نفس المدرسة</option>
            <option value="transfer">النقل إلى مدرسة أخرى داخل المجموعة</option>
            <option value="leave">عدم الاستمرار</option>
          </select>
        </label>
        {choice === "transfer" && (
          <label className="block space-y-1 text-sm font-semibold">
            <span className="block">المدرسة المستقبلة</span>
            <select
              aria-label="المدرسة المستقبلة"
              className={selectCls("w-full")}
              value={destination}
              onChange={(e) => {
                setDestination(e.target.value);
                setOutbound("");
                setBack("");
              }}
            >
              <option value="">اختر المدرسة</option>
              {((child["schools"] ?? []) as Row[]).map((s) => (
                <option key={s["id"]} value={s["id"]}>
                  {s["name"]}
                </option>
              ))}
            </select>
          </label>
        )}
        {choice === "leave" && (
          <label className="block space-y-1 text-sm">
            <span>سبب عدم الاستمرار (اختياري)</span>
            <Textarea
              aria-label="سبب عدم الاستمرار"
              value={reason}
              maxLength={2000}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
        {choice && choice !== "leave" && (
          <div className="space-y-3 border-t pt-3">
            <h4 className="flex items-center gap-2 text-sm font-bold">
              <Bus className="size-4" />
              المواصلات للعام الجديد
            </h4>
            <select
              aria-label="رغبة المواصلات"
              className={selectCls("w-full")}
              value={transport}
              onChange={(e) => setTransport(e.target.value)}
            >
              {Object.entries(TRANSPORT).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            {transport !== "none" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span>مدة الاشتراك</span>
                    <select
                      aria-label="مدة الاشتراك"
                      className={selectCls()}
                      value={String(details["duration"] ?? "term1")}
                      onChange={(e) => setDetails({ ...details, duration: e.target.value })}
                    >
                      <option value="term1">الفصل الأول</option>
                      <option value="term2">الفصل الثاني</option>
                      <option value="year">سنة كاملة</option>
                    </select>
                  </label>
                  {(
                    [
                      ["route", "المسار المطلوب"],
                      ["district", "الحي"],
                      ["address", "العنوان"],
                      ["building", "تفاصيل المبنى"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="space-y-1 text-sm">
                      <span>{label}</span>
                      <Input
                        aria-label={label}
                        value={String(details[key] ?? "")}
                        maxLength={500}
                        onChange={(e) => setDetails({ ...details, [key]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {["outbound", "round_trip"].includes(transport) && (
                    <label className="space-y-1 text-sm">
                      <span>نقطة تجمع الذهاب</span>
                      <Input
                        aria-label="نقطة تجمع الذهاب"
                        value={outbound}
                        maxLength={300}
                        onChange={(e) => setOutbound(e.target.value)}
                      />
                    </label>
                  )}
                  {["return", "round_trip"].includes(transport) && (
                    <label className="space-y-1 text-sm">
                      <span>نقطة نزول العودة</span>
                      <Input
                        aria-label="نقطة نزول العودة"
                        value={back}
                        maxLength={300}
                        onChange={(e) => setBack(e.target.value)}
                      />
                    </label>
                  )}
                </div>
                {options.error ? (
                  <p className="text-sm text-destructive">{arabicError(options.error)}</p>
                ) : options.isLoading ? (
                  <p className="text-sm text-muted-foreground">جارٍ التحقق من الرسوم…</p>
                ) : price ? (
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <dt className="text-muted-foreground">رسوم الفصل الأول</dt>
                      <dd>{price["term1"]} ر.س</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">رسوم الفصل الثاني</dt>
                      <dd>{price["term2"]} ر.س</dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-sm text-warning-foreground">رسوم المواصلات غير مهيّأة بعد</p>
                )}
                <p className="text-xs text-muted-foreground">
                  رغبة اشتراك — بانتظار التأكيد. تُستكمل نقاط التسكين عند تجهيز المسار.
                </p>
              </>
            )}
          </div>
        )}
        <Button
          className="w-full sm:w-auto"
          disabled={busy || !choice || (choice === "transfer" && !destination) || options.isLoading}
          onClick={() => void save()}
        >
          <Save className="size-4" />
          حفظ رد الابن
        </Button>
      </fieldset>
      {locked && (
        <p className="text-sm text-muted-foreground">
          {!child["can_reply"] ? "استقبال الردود مغلق" : "الطلب معتمد؛ التعديل من المدرسة"}
        </p>
      )}
      {saved?.["transport_note"] && (
        <p className="border-t pt-3 text-sm">
          {saved["transport_decision"] === "rejected" ? "سبب رفض المواصلات" : "ملاحظة المدرسة"}:{" "}
          {saved["transport_note"]}
        </p>
      )}
      {saved &&
        saved["transport_type"] !== "none" &&
        saved["transport_state"] !== "confirmed" &&
        (locked || saved["transport_state"] === "reconfirm") && (
          <TransportReconfirm response={saved} prices={(options.data?.["prices"] ?? []) as Row[]} />
        )}
      {transfer && (
        <div className="border-t pt-3 text-sm">
          <p className="font-semibold">
            طلب النقل <bdi className="block break-all text-xs">{transfer["ref"]}</bdi>
          </p>
          <p>
            {transfer["school"]} · {TRANSFER[String(transfer["status"])]}
          </p>
          {transfer["grade"] && (
            <p>
              الصف المعتمد: {transfer["grade"]} · {transfer["section"]}
            </p>
          )}
        </div>
      )}
      {enrollment && (
        <p className="border-t pt-3 text-sm">
          القيد المعتمد: {enrollment["school"]} · {enrollment["grade"]} ·{" "}
          {enrollment["section"] || "غير مسكّن"}
        </p>
      )}
    </article>
  );
}

function TransportReconfirm({ response, prices }: { response: Row; prices: Row[] }) {
  const qc = useQueryClient();
  const [type, setType] = useState(String(response["transport_type"]));
  const [outbound, setOutbound] = useState(String(response["outbound_point"] ?? ""));
  const [back, setBack] = useState(String(response["return_point"] ?? ""));
  const [busy, setBusy] = useState(false);
  const price = transportPrice(prices, type);
  const save = async () => {
    setBusy(true);
    try {
      await crRpc("cr_transport_reconfirm", {
        _response: response["id"],
        _p: {
          transport_type: type,
          outbound_point: outbound,
          return_point: back,
        },
      });
      toast.success("تأكدت رغبة المواصلات");
      await qc.invalidateQueries({ queryKey: CR_KEY });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 border-t pt-3">
      <h4 className="text-sm font-bold">مراجعة رغبة المواصلات</h4>
      <select
        aria-label="إعادة تأكيد المواصلات"
        className={selectCls()}
        value={type}
        onChange={(e) => setType(e.target.value)}
      >
        {Object.entries(TRANSPORT).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
      {["outbound", "round_trip"].includes(type) && (
        <Input
          aria-label="تحديث نقطة الذهاب"
          value={outbound}
          maxLength={300}
          onChange={(e) => setOutbound(e.target.value)}
        />
      )}
      {["return", "round_trip"].includes(type) && (
        <Input
          aria-label="تحديث نقطة العودة"
          value={back}
          maxLength={300}
          onChange={(e) => setBack(e.target.value)}
        />
      )}
      {type !== "none" && (
        <p className="text-sm text-muted-foreground">
          {price
            ? `الفصل الأول: ${price["term1"]} ر.س · الفصل الثاني: ${price["term2"]} ر.س`
            : "رسوم المواصلات غير مهيّأة بعد"}
        </p>
      )}
      <Button disabled={busy} onClick={() => void save()}>
        تأكيد رغبة المواصلات
      </Button>
    </div>
  );
}
