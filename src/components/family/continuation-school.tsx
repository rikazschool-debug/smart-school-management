import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { toast } from "sonner";
import type { Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { CHOICE, CR_KEY, crRpc, responseState, stamp, TRANSPORT } from "@/lib/continuation";
type School = { id: string; name: string };
export function SchoolContinuation({
  schools,
  activeSchool,
}: {
  schools: School[];
  activeSchool?: string | null;
}) {
  const [picked, setPicked] = useState("");
  const school =
    picked || (schools.some((s) => s.id === activeSchool) ? activeSchool : schools[0]?.id) || "";
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">استمرار الطلاب للعام الجديد</h2>
      <select
        aria-label="مدرسة استقبال الردود"
        className={selectCls("sm:max-w-sm")}
        value={school}
        onChange={(e) => setPicked(e.target.value)}
      >
        {schools.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {school && <CampaignSchool key={school} school={school} />}
    </section>
  );
}
function CampaignSchool({ school }: { school: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...CR_KEY, "staff", school],
    queryFn: () => crRpc<Row>("cr_staff", { _school: school }),
    retry: false,
  });
  const [year, setYear] = useState("");
  const [grades, setGrades] = useState<string[]>([]);
  const [deadline, setDeadline] = useState("");
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const campaigns = (q.data?.["campaigns"] ?? []) as Row[];
  const target =
    year || String(campaigns[0]?.["target_year_id"] ?? q.data?.["years"]?.[0]?.id ?? "");
  const campaign = campaigns.find((c) => c["target_year_id"] === target);
  useEffect(() => {
    const c = ((q.data?.["campaigns"] ?? []) as Row[]).find((r) => r["target_year_id"] === target);
    setGrades((c?.["grade_ids"] ?? []) as string[]);
    setOpened(!!c?.["opened"]);
    setDeadline(
      c?.["deadline"]
        ? new Date(new Date(String(c["deadline"])).getTime() + 3 * 3600000)
            .toISOString()
            .slice(0, 16)
        : "",
    );
  }, [q.data, target]);
  const save = async () => {
    setBusy(true);
    try {
      await crRpc("cr_campaign_save", {
        _school: school,
        _year: target,
        _grades: grades,
        _deadline: deadline,
        _opened: opened,
      });
      toast.success("حُفظ استقبال الردود");
      await qc.invalidateQueries({ queryKey: CR_KEY });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  };
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  return (
    <div className="space-y-5">
      <div className="grid gap-4 border-b pb-5 md:grid-cols-2">
        <label className="space-y-1 text-sm font-semibold">
          <span>العام الدراسي الجديد</span>
          <select
            aria-label="العام الدراسي الجديد"
            className={selectCls()}
            value={target}
            onChange={(e) => setYear(e.target.value)}
          >
            <option value="">اختر العام الجديد</option>
            {((q.data?.["years"] ?? []) as Row[]).map((y) => (
              <option key={y["id"]} value={y["id"]}>
                {y["name"]}
              </option>
            ))}
          </select>
        </label>
        {q.data?.["can_manage"] && (
          <>
            <label className="space-y-1 text-sm font-semibold">
              <span>آخر موعد (توقيت الرياض)</span>
              <Input
                type="datetime-local"
                aria-label="آخر موعد"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </label>
            <fieldset className="md:col-span-2">
              <legend className="mb-2 text-sm font-semibold">المراحل والصفوف المشمولة</legend>
              <div className="flex flex-wrap gap-4">
                {((q.data?.["grades"] ?? []) as Row[]).map((g) => (
                  <label key={g["id"]} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={grades.includes(String(g["id"]))}
                      onChange={(e) =>
                        setGrades(
                          e.target.checked
                            ? [...grades, String(g["id"])]
                            : grades.filter((id) => id !== g["id"]),
                        )
                      }
                    />
                    {g["name"]}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={opened}
                onChange={(e) => setOpened(e.target.checked)}
              />
              فتح استقبال الردود
            </label>
            <Button
              className="justify-self-start"
              disabled={busy || !target || !deadline || !grades.length}
              onClick={() => void save()}
            >
              <Save className="size-4" />
              حفظ استقبال الردود
            </Button>
          </>
        )}
      </div>
      {campaign ? (
        <>
          <p className="text-sm font-semibold">
            {campaign["can_reply"] ? "استقبال الردود مفتوح" : "استقبال الردود مغلق"} · آخر موعد:{" "}
            {stamp(campaign["deadline"])}
          </p>
          <Roster campaign={String(campaign["id"])} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">لم يُفتح استقبال الردود لهذا العام.</p>
      )}
    </div>
  );
}
function Roster({ campaign }: { campaign: string }) {
  const q = useQuery({
    queryKey: [...CR_KEY, "roster", campaign],
    queryFn: () => crRpc<Row[]>("cr_roster", { _campaign: campaign }),
    retry: false,
  });
  const [stage, setStage] = useState("");
  const [grade, setGrade] = useState("");
  const [choice, setChoice] = useState("");
  const [transport, setTransport] = useState("");
  const all = q.data ?? [];
  const rows = all.filter(
    (r) =>
      (!stage || r["stage_id"] === stage) &&
      (!grade || r["grade_id"] === grade) &&
      (!choice || responseState(r["response"]) === choice) &&
      (!transport || r["response"]?.transport_type === transport),
  );
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const stages = [...new Map(all.map((r) => [r["stage_id"], r["stage"]])).entries()];
  const grades = [
    ...new Map(
      all.filter((r) => !stage || r["stage_id"] === stage).map((r) => [r["grade_id"], r["grade"]]),
    ).entries(),
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="تصفية المرحلة"
          className={selectCls("sm:w-auto")}
          value={stage}
          onChange={(e) => {
            setStage(e.target.value);
            setGrade("");
          }}
        >
          <option value="">كل المراحل</option>
          {stages.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="تصفية الصف"
          className={selectCls("sm:w-auto")}
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
        >
          <option value="">كل الصفوف</option>
          {grades.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="تصفية رغبة الاستمرار"
          className={selectCls("sm:w-auto")}
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
        >
          <option value="">كل الردود</option>
          {Object.entries(CHOICE).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="تصفية المواصلات"
          className={selectCls("sm:w-auto")}
          value={transport}
          onChange={(e) => setTransport(e.target.value)}
        >
          <option value="">كل أنواع المواصلات</option>
          {Object.entries(TRANSPORT).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">
        {rows.length} طالب · {all.filter((r) => !r["response"]).length} لم يردّوا
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              {["الطالب", "المرحلة / الصف", "رغبة الاستمرار", "المواصلات", "آخر رد"].map((h) => (
                <th key={h} className="whitespace-nowrap p-3 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r["student_id"]}>
                <td className="p-3 font-semibold">{r["name"]}</td>
                <td className="p-3">
                  {r["stage"]} / {r["grade"]}
                </td>
                <td className="p-3">{CHOICE[responseState(r["response"])]}</td>
                <td className="p-3">
                  {r["response"] ? TRANSPORT[String(r["response"].transport_type)] : "—"}
                </td>
                <td className="p-3">{stamp(r["response"]?.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-5 text-center text-sm text-muted-foreground">لا يوجد طلاب مطابقون</p>
        )}
      </div>
    </div>
  );
}
