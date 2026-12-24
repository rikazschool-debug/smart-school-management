// Assign one teacher to one subject across several sections at once: per section the course (subject+section+year)
// is reused or created, then a pending teacher_assignments row is filed — each approval prepares that section's classroom.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Layers, Plus } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { supabase } from "@/integrations/supabase/client";
import { arabicError } from "@/lib/session";
import { useSchoolYear } from "@/lib/workspace-year";

/** mode «course»: the course add form — several sections at once, teacher optional.
 *  mode «assign»: teacher required. With canApprove the assignments are approved at once (decide_assignment),
 *  so each section's classroom shows the teacher right away; otherwise they wait for approval. */
export function MultiSectionAssign({
  schoolId,
  canCreateCourses,
  canApprove = false,
  canAssign = true,
  mode = "assign",
}: {
  schoolId: string;
  canCreateCourses: boolean;
  canApprove?: boolean;
  canAssign?: boolean;
  mode?: "course" | "assign";
}) {
  const isCourse = mode === "course";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [teacher, setTeacher] = useState(""),
    [subject, setSubject] = useState(""),
    [year, setYear] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [start, setStart] = useState(new Date().toISOString().slice(0, 10)),
    [end, setEnd] = useState("");
  const [periods, setPeriods] = useState("4");
  const [busy, setBusy] = useState(false);
  const [approveNow, setApproveNow] = useState(true);
  const sel = selectCls("w-full");

  const data = useQuery({
    enabled: open,
    queryKey: ["multi-assign", schoolId],
    queryFn: async () => {
      const [t, s, y, sec, co] = await Promise.all([
        canAssign
          ? db.rpc("workspace_teacher_options", { _school: schoolId })
          : Promise.resolve({ data: [], error: null }),
        db.from("subjects").select("id, name").eq("school_id", schoolId).order("name"),
        db
          .from("academic_years")
          .select("id, name, is_current")
          .eq("school_id", schoolId)
          .order("start_date", { ascending: false }),
        db
          .from("sections")
          .select("id, name, year_id, grades(name, sort_order, stages(name, sort_order))")
          .eq("school_id", schoolId),
        db
          .from("courses")
          .select(
            "id, subject_id, section_id, year_id, teacher_assignments(status, teachers(full_name))",
          )
          .eq("school_id", schoolId),
      ]);
      for (const r of [t, s, y, sec, co]) if (r.error) throw r.error;
      return {
        teachers: t.data as Row[],
        subjects: s.data as Row[],
        years: y.data as Row[],
        sections: sec.data as Row[],
        courses: co.data as Row[],
      };
    },
  });
  const scope = useSchoolYear(schoolId, year || undefined);
  const yearId = scope.year?.id ?? "";
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; order: number; items: Row[] }>();
    for (const s of data.data?.sections ?? []) {
      if (s["year_id"] !== yearId) continue;
      const g = s["grades"] ?? {};
      const label = `${g.stages?.name ? g.stages.name + " — " : ""}${g.name ?? ""}`;
      const cur = m.get(label) ?? {
        label,
        order: (g.stages?.sort_order ?? 0) * 1000 + (g.sort_order ?? 0),
        items: [] as Row[],
      };
      cur.items.push(s);
      m.set(label, cur);
    }
    return [...m.values()]
      .sort((a, b) => a.order - b.order)
      .map((g) => ({
        ...g,
        items: g.items.sort((a, b) => String(a["name"]).localeCompare(String(b["name"]), "ar")),
      }));
  }, [data.data, yearId]);
  const courseOf = (sec: string) =>
    data.data?.courses.find(
      (c) => c["subject_id"] === subject && c["section_id"] === sec && c["year_id"] === yearId,
    );
  const takenBy = (sec: string) =>
    (courseOf(sec)?.["teacher_assignments"] as Row[] | undefined)?.find(
      (a) => a["status"] === "approved" || a["status"] === "pending",
    )?.["teachers"]?.full_name as string | undefined;

  function toggle(id: string) {
    const n = new Set(picked);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setPicked(n);
  }

  async function save() {
    if ((!teacher && !isCourse) || !subject || !yearId)
      return void toast.error(isCourse ? "اختر المقرر والسنة" : "اختر المعلم والمقرر والسنة");
    if (!picked.size) return void toast.error("اختر شعبة واحدة على الأقل");
    if (end && end < start) return void toast.error("نهاية السريان قبل بدايته");
    setBusy(true);
    let ok = 0,
      made = 0,
      approved = 0;
    const fails: string[] = [];
    for (const sec of picked) {
      const label = data.data?.sections.find((x) => x["id"] === sec);
      const name = `${label?.["grades"]?.name ?? ""} / ${label?.["name"] ?? ""}`;
      try {
        let cid = courseOf(sec)?.["id"] as string | undefined;
        if (!cid) {
          if (!canCreateCourses)
            throw new Error("هذا المقرر غير مُنشأ لهذه الشعبة؛ تطلب إنشاءه من الإدارة");
          const c = await db
            .from("courses")
            .insert({
              school_id: schoolId,
              year_id: yearId,
              subject_id: subject,
              section_id: sec,
              weekly_periods: Number(periods) || null,
            })
            .select("id")
            .single();
          if (c.error) throw c.error;
          cid = c.data.id as string;
          made++;
        }
        if (!teacher) {
          ok++;
          continue;
        }
        if (takenBy(sec)) throw new Error(`مكلف بها ${takenBy(sec)}`);
        const a = await db
          .from("teacher_assignments")
          .insert({
            school_id: schoolId,
            course_id: cid,
            teacher_id: teacher,
            start_date: start,
            end_date: end || null,
            status: "pending",
          })
          .select("id")
          .single();
        if (a.error) throw a.error;
        ok++;
        if (canApprove && approveNow) {
          const d = await supabase.rpc("decide_assignment", {
            _id: a.data.id as string,
            _approve: true,
          });
          if (d.error) throw new Error(`أُرسل التكليف لكن تعذر اعتماده: ${arabicError(d.error)}`);
          approved++;
        }
      } catch (e) {
        fails.push(`${name}: ${arabicError(e)}`);
      }
    }
    setBusy(false);
    qc.invalidateQueries();
    if (ok)
      toast.success(
        [
          made ? `أُنشئ ${made} مقرر` : "",
          teacher
            ? approved
              ? `اعتُمد ${approved} تكليف — يظهر المعلم الآن في الفصل الرقمي لكل شعبة`
              : `أُرسل ${ok} تكليف للاعتماد — يظهر المعلم في الفصل الرقمي لكل شعبة بعد الاعتماد`
            : "",
        ]
          .filter(Boolean)
          .join(" · ") || "تم",
      );
    if (fails.length) toast.error(fails.join("\n"), { duration: 10000 });
    if (!fails.length) {
      setOpen(false);
      setPicked(new Set());
    }
  }

  return (
    <>
      {isCourse ? (
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="size-4" /> إضافة مقرر
        </Button>
      ) : (
        <Button size="sm" onClick={() => setOpen(true)}>
          <Layers className="size-4" /> تكليف معلم بعدة شعب
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent dir="rtl" className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isCourse ? "إضافة مقرر لعدة شعب" : "تكليف معلم بعدة شعب"}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            {isCourse
              ? "اختر السنة والمقرر ثم الشعب، ويُنشأ مقرر لكل شعبة. اختر المعلم الآن ليُكلَّف بها كلها ويظهر في الفصل الرقمي لكل شعبة، أو اتركه وكلّفه لاحقًا."
              : "اختر المعلم والمقرر ثم كل الشعب التي يدرّسها. يُنشأ تكليف مستقل لكل شعبة، وبعد الاعتماد يظهر المعلم في الفصل الرقمي لكل شعبة."}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ma-t">{isCourse ? "المعلم (اختياري)" : "المعلم *"}</Label>
              <select
                id="ma-t"
                className={sel}
                disabled={!canAssign}
                value={teacher}
                onChange={(e) => {
                  setTeacher(e.target.value);
                  setPicked(new Set());
                }}
              >
                <option value="">{isCourse ? "— بدون تكليف الآن —" : "— اختر المعلم —"}</option>
                {data.data?.teachers.map((t) => (
                  <option key={t["id"]} value={t["id"]}>
                    {t["full_name"]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ma-s">المقرر *</Label>
              <select
                id="ma-s"
                className={sel}
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setPicked(new Set());
                }}
              >
                <option value="">— اختر المقرر —</option>
                {data.data?.subjects.map((t) => (
                  <option key={t["id"]} value={t["id"]}>
                    {t["name"]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ma-y">السنة الدراسية</Label>
              <select
                id="ma-y"
                className={sel}
                value={yearId}
                onChange={(e) => {
                  setYear(e.target.value);
                  scope.select(e.target.value);
                  setPicked(new Set());
                }}
              >
                <option value="">— اختر السنة الدراسية —</option>
                {scope.years.map((t) => (
                  <option key={t["id"]} value={t["id"]}>
                    {t["name"]}
                    {t["is_current"] ? " (الحالية)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ma-p">الحصص الأسبوعية{isCourse ? "" : " (للمقررات الجديدة)"}</Label>
              <Input
                id="ma-p"
                type="number"
                min={0}
                value={periods}
                onChange={(e) => setPeriods(e.target.value)}
              />
            </div>
            {teacher && (
              <>
                <div className="space-y-1">
                  <Label htmlFor="ma-st">بداية السريان *</Label>
                  <Input
                    id="ma-st"
                    type="date"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ma-en">نهاية السريان</Label>
                  <Input
                    id="ma-en"
                    type="date"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </div>
                {canApprove && (
                  <label className="flex items-center gap-2 text-sm sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={approveNow}
                      onChange={(e) => setApproveNow(e.target.checked)}
                    />
                    اعتماد التكليف مباشرة (يظهر المعلم في الفصل الرقمي فورًا)
                  </label>
                )}
              </>
            )}
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>الشعب *</Label>
              <span className="text-xs text-muted-foreground">المختار: {picked.size}</span>
            </div>
            {!subject ? (
              <p className="text-sm text-muted-foreground">اختر المقرر أولًا لعرض الشعب.</p>
            ) : !groups.length ? (
              <p className="text-sm text-muted-foreground">لا توجد شعب في هذه السنة.</p>
            ) : (
              groups.map((g) => (
                <fieldset key={g.label} className="rounded-lg border p-3">
                  <legend className="px-1 text-sm font-semibold">{g.label}</legend>
                  <div className="flex flex-wrap gap-2">
                    {g.items.map((s) => {
                      const exists = !!courseOf(s["id"]);
                      const by = teacher
                        ? takenBy(s["id"])
                        : isCourse && exists
                          ? "المقرر موجود"
                          : undefined;
                      const on = picked.has(s["id"]);
                      return (
                        <button
                          key={s["id"]}
                          type="button"
                          disabled={!!by}
                          onClick={() => toggle(s["id"])}
                          aria-pressed={on}
                          title={by ? (teacher ? `مكلف بها ${by}` : by) : undefined}
                          className={`rounded-full border px-3 py-1 text-sm transition ${on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"} disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          شعبة {s["name"]}
                          {by ? ` — ${by}` : ""}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))
            )}
          </div>
          <div className="flex justify-end">
            <Button onClick={save} disabled={busy}>
              {busy
                ? "جارٍ الحفظ…"
                : !teacher
                  ? `إنشاء ${picked.size || ""} مقرر`
                  : canApprove && approveNow
                    ? `حفظ واعتماد ${picked.size || ""} تكليف`
                    : `إرسال ${picked.size || ""} تكليف`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
