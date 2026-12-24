import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { formatAcademicYear } from "@/lib/academic-year";
import { useT, t, localeOf } from "@/i18n";
import { tw } from "@/i18n/ws28";
import { lo } from "@/i18n/ws28";

const QS = [
  ["has_file", "هل يوجد ملف الطالب؟"],
  ["noor", "هل الطالب محجوب في نظام نور؟"],
  ["promissory", "هل عليه سند لأمر؟"],
  ["legal", "هل تم الرفع قضائيًا؟"],
] as const;
type Q = (typeof QS)[number][0];
const yn = (v: unknown) => (v ? t("w28.344") : t("w28.345"));

function useActiveEnrollment(student: string) {
  return useQuery({
    queryKey: ["withdraw-enr", student],
    queryFn: async () => {
      const { data, error } = await db
        .from("enrollments")
        .select(
          "id, start_date, schools(name, org_id), academic_years(name), sections(name, grades(name))",
        )
        .eq("student_id", student)
        .eq("status", "active")
        .maybeSingle();
      if (error) throw error;
      return data as Row | null;
    },
  });
}

/** «انسحاب الطالب»: read-only student data + the registration fields; saved only by student_withdraw. */
export function WithdrawForm({ student, onDone }: { student: Row; onDone: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const e = useActiveEnrollment(student["id"]);
  const org = e.data?.["schools"]?.org_id as string | undefined;
  const schools = useQuery({
    queryKey: ["withdraw-schools", org],
    enabled: !!org,
    queryFn: async () => {
      const { data } = await db
        .from("schools")
        .select("id,name")
        .eq("org_id", org as string)
        .order("name");
      return (data ?? []) as Row[];
    },
  });
  const [date, setDate] = useState("");
  const [to, setTo] = useState("");
  const [ext, setExt] = useState("");
  const [notes, setNotes] = useState("");
  const [a, setA] = useState<Partial<Record<Q, boolean>>>({});
  const [busy, setBusy] = useState(false);
  if (e.isLoading) return <LoadingState rows={2} />;
  if (!e.data) return <p className="text-sm text-muted-foreground">{t("w28.1653")}</p>;
  const ready = !!date && QS.every(([k]) => a[k] !== undefined);
  const submit = async () => {
    setBusy(true);
    const { error } = await db.rpc(
      "student_withdraw" as never,
      {
        _enrollment: e.data!["id"],
        _effective: date,
        _to_school: to && to !== "__ext" ? to : null,
        _to_name: to === "__ext" ? ext : null,
        _has_file: a.has_file,
        _noor: a.noor,
        _promissory: a.promissory,
        _legal: a.legal,
        _notes: notes,
      } as never,
    );
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(t("w28.1654"));
    void qc.invalidateQueries();
    onDone();
  };
  const info: [string, unknown][] = [
    [t("w28.970"), student["full_name"]],
    [t("w28.1257"), student["national_id"] ?? "—"],
    [t("w28.757"), e.data["schools"]?.name],
    [t("w28.380"), formatAcademicYear(e.data["academic_years"]?.name)],
    [
      t("w28.1655"),
      `${e.data["sections"]?.grades?.name ?? ""} / ${e.data["sections"]?.name ?? ""}`,
    ],
  ];
  return (
    <div className="space-y-4">
      <dl className="grid gap-2 rounded-xl border bg-muted/30 p-3 text-sm sm:grid-cols-2">
        {info.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="font-semibold">{String(v ?? "—")}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wd-date">{t("w28.1656")}</Label>
          <Input
            id="wd-date"
            type="date"
            value={date}
            min={e.data["start_date"]}
            onChange={(x) => setDate(x.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wd-to">{t("w28.1657")}</Label>
          <select
            id="wd-to"
            className={selectCls("w-full")}
            value={to}
            onChange={(x) => setTo(x.target.value)}
          >
            <option value="">{t("w28.1658")}</option>
            {(schools.data ?? [])
              .filter((s) => s["name"] !== e.data!["schools"]?.name)
              .map((s) => (
                <option key={s["id"]} value={s["id"]}>
                  {s["name"]}
                </option>
              ))}
            <option value="__ext">{t("w28.1659")}</option>
          </select>
          {to === "__ext" && (
            <Input
              aria-label={t("w28.1660")}
              placeholder={t("w28.1660")}
              value={ext}
              onChange={(x) => setExt(x.target.value)}
            />
          )}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {QS.map(([k, l]) => (
          <fieldset key={k} className="rounded-lg border p-2.5">
            <legend className="px-1 text-sm font-semibold">{tw(l)} *</legend>
            <div className="flex gap-4 text-sm">
              {[true, false].map((v) => (
                <label key={String(v)} className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name={`wd-${k}`}
                    checked={a[k] === v}
                    onChange={() => setA({ ...a, [k]: v })}
                  />
                  {yn(v)}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="wd-notes">{t("w28.383")}</Label>
        <Textarea id="wd-notes" value={notes} onChange={(x) => setNotes(x.target.value)} />
      </div>
      <p className="text-xs text-muted-foreground">{t("w28.1661")}</p>
      <Button variant="destructive" disabled={!ready || busy} onClick={() => void submit()}>
        {busy ? t("w28.1662") : t("w28.1663")}
      </Button>
    </div>
  );
}

/** «الانسحاب» tab of the student file: recorded withdrawals for authorised staff (RLS: can_manage_students). */
export function WithdrawalRecord({ student }: { student: string }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["withdrawals", student],
    queryFn: async () => {
      const { data, error } = await db
        .from("student_withdrawals")
        .select(
          "*, academic_years(name), sections(name, grades(name)), to:schools!student_withdrawals_to_school_id_fkey(name)",
        )
        .eq("student_id", student)
        .order("approved_at", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  const names = useQuery({
    queryKey: ["withdraw-approvers", (q.data ?? []).map((r) => r["approved_by"]).join(",")],
    enabled: !!q.data?.length,
    queryFn: async () => {
      const { data } = await db
        .from("profiles")
        .select("id, full_name")
        .in(
          "id",
          (q.data ?? []).map((r) => r["approved_by"]),
        );
      return Object.fromEntries(
        ((data ?? []) as Row[]).map((p) => [p["id"], p["full_name"]]),
      ) as Record<string, string>;
    },
  });
  if (q.isLoading) return <LoadingState rows={2} />;
  if (!q.data?.length) return <p className="pt-3 text-sm text-muted-foreground">{t("w28.1664")}</p>;
  return (
    <div className="space-y-3 pt-3">
      {q.data.map((r) => (
        <dl key={r["id"]} className="grid gap-2 rounded-xl border p-3 text-sm sm:grid-cols-3">
          {(
            [
              [t("w28.380"), formatAcademicYear(r["academic_years"]?.name)],
              [
                t("w28.1655"),
                `${r["sections"]?.grades?.name ?? ""} / ${r["sections"]?.name ?? ""}`,
              ],
              [t("w28.1665"), r["effective_date"]],
              [t("w28.1657"), r["to"]?.name ?? r["to_school_name"] ?? t("w28.1658")],
              [t("w28.1666"), yn(r["has_file"])],
              [t("w28.1667"), yn(r["noor_blocked"])],
              [t("w28.1668"), yn(r["has_promissory"])],
              [t("w28.1669"), yn(r["legal_action"])],
              [t("w28.1670"), names.data?.[r["approved_by"]] ?? "—"],
              [
                t("w28.1671"),
                new Date(r["approved_at"]).toLocaleString(lo("ar-SA"), {
                  timeZone: "Asia/Riyadh",
                }),
              ],
              [t("w28.383"), r["notes"] ?? "—"],
            ] as [string, unknown][]
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-medium">{String(v)}</dd>
            </div>
          ))}
        </dl>
      ))}
    </div>
  );
}
