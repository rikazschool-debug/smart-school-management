import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { selectCls } from "@/components/ui/native-select";
import { useSchoolYears, YEAR_STATUS } from "@/components/school-years";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ErrorState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { displayAcademicYear } from "@/lib/academic-year";
import { YearStructureList } from "./year-structure";
import type { StructureItem, StructureStage } from "./year-structure-model";
import { ask, askText } from "@/components/confirm";

/** One atomic allocation per school/year; definitions are reused by the server. */
export function YearsStagesTab({ org }: { org: string }) {
  const qc = useQueryClient();
  const [school, setSchool] = useState("");
  const [year, setYear] = useState("");
  const [adding, setAdding] = useState<{
    kind: "stage" | "grade";
    stage?: StructureStage;
  } | null>(null);
  const [name, setName] = useState("");
  const [order, setOrder] = useState("0");
  const [busy, setBusy] = useState(false);
  const schools = useQuery({
    queryKey: ["ys-schools", org],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id,name,kind")
        .eq("org_id", org)
        .order("name");
      if (error) throw error;
      return (data as Row[]).filter((s) => s["kind"] !== "branch");
    },
  });
  const years = useSchoolYears(school);
  const selectedYear = years.data?.find((y) => y["id"] === year);
  const selectedSchool = schools.data?.find((s) => s["id"] === school);
  const canAdd = !!selectedYear && selectedYear["status"] !== "closed";
  const catalog = useQuery({
    queryKey: ["ys-catalog", org],
    queryFn: async () => {
      const [base, own] = await Promise.all([
        db.from("academic_catalog").select("kind,name,stage,sort_order"),
        db.from("org_academic_catalog").select("kind,name,stage,sort_order").eq("org_id", org),
      ]);
      if (base.error) throw base.error;
      if (own.error) throw own.error;
      return [...base.data, ...own.data] as Row[];
    },
  });
  const suggestions = (catalog.data ?? []).filter(
    (r) =>
      r["kind"] === adding?.kind &&
      (adding?.kind !== "grade" ||
        String(r["stage"]).replace(/^المرحلة\s+/, "") ===
          adding.stage?.name.replace(/^المرحلة\s+/, "")),
  );
  const open = (stage?: StructureStage) => {
    setName("");
    setOrder("0");
    setAdding(stage ? { kind: "grade", stage } : { kind: "stage" });
  };
  const save = async () => {
    if (!adding || !canAdd || busy) return;
    setBusy(true);
    try {
      const { error } = await db.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: adding.kind,
        _name: name,
        _stage: adding.stage?.id ?? null,
        _order: Number(order),
      });
      if (error) throw error;
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["year-structure", school, year] }),
        qc.invalidateQueries({ queryKey: ["ys-catalog", org] }),
        qc.invalidateQueries({ queryKey: ["opts"] }),
      ]);
      setAdding(null);
      toast.success("حُفظت الإضافة للمدرسة والعام المحددين");
    } catch (error) {
      toast.error(arabicError(error));
    } finally {
      setBusy(false);
    }
  };
  const where = () =>
    `«${selectedSchool?.["name"] ?? ""}» · ${displayAcademicYear(selectedYear?.["name"] ?? "")}`;
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["year-structure", school, year] }),
      qc.invalidateQueries({ queryKey: ["opts"] }),
    ]);
  const rename = async (item: StructureItem) => {
    if (!canAdd || busy) return;
    const next = await askText(
      `تعديل اسم ${item.kind === "stage" ? "المرحلة" : "الصف"} «${item.name}» في ${where()}`,
      { required: true, initial: item.name, ok: "حفظ" },
    );
    if (next === null || next.trim() === item.name) return;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("school_year_structure_rename", {
        _school: school,
        _year: year,
        _kind: item.kind,
        _id: item.id,
        _name: next,
      });
      if (error) throw error;
      await refresh();
      toast.success(
        (data as Row | null)?.["mode"] === "year"
          ? "صُحّح الاسم لهذه المدرسة وهذا العام فقط؛ التعريف مستخدم في أعوام أخرى ويبقى كما هو فيها"
          : "صُحّح الاسم مع الإبقاء على جميع الارتباطات",
      );
    } catch (error) {
      toast.error(arabicError(error));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (item: StructureItem) => {
    if (!canAdd || busy) return;
    if (
      !(await ask(
        `إزالة ${item.kind === "stage" ? "المرحلة" : "الصف"} «${item.name}» من ${where()}؟ تُزال من هذه المدرسة وهذا العام فقط، ولا يُحذف أي سجل. تُرفض الإزالة إذا كان العنصر مستخدمًا.`,
        { destructive: true, ok: "إزالة" },
      ))
    )
      return;
    setBusy(true);
    try {
      const { error } = await db.rpc("school_year_structure_remove", {
        _school: school,
        _year: year,
        _kind: item.kind,
        _id: item.id,
      });
      if (error) throw error;
      await refresh();
      toast.success("أُزيل العنصر من هذه المدرسة وهذا العام");
    } catch (error) {
      toast.error(arabicError(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5" dir="rtl">
      <div className="grid items-end gap-3 border-b pb-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-2">
          <label htmlFor="ys-school" className="text-sm font-semibold">
            المدرسة
          </label>
          <select
            id="ys-school"
            className={selectCls("w-full")}
            value={school}
            onChange={(e) => {
              setSchool(e.target.value);
              setYear("");
              setAdding(null);
            }}
          >
            <option value="">اختر المدرسة</option>
            {(schools.data ?? []).map((s) => (
              <option key={s["id"]} value={s["id"]}>
                {s["name"]}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 space-y-2">
          <label htmlFor="ys-year" className="text-sm font-semibold">
            العام الدراسي
          </label>
          <select
            id="ys-year"
            className={selectCls("w-full")}
            value={year}
            disabled={!school || years.isLoading}
            onChange={(e) => {
              setYear(e.target.value);
              setAdding(null);
            }}
          >
            <option value="">اختر العام الدراسي</option>
            {(years.data ?? []).map((y) => (
              <option key={y["id"]} value={y["id"]}>
                {displayAcademicYear(y["name"])} — {YEAR_STATUS[y["status"]]}
              </option>
            ))}
          </select>
        </div>
        <Button disabled={!canAdd} onClick={() => open()}>
          <Plus className="size-4" />
          إضافة مرحلة
        </Button>
      </div>
      {(schools.error || years.error) && (
        <ErrorState message={arabicError(schools.error ?? years.error)} />
      )}
      {school && year && selectedYear ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold">
              {selectedSchool?.["name"]}{" "}
              <span className="font-normal text-muted-foreground">
                · {displayAcademicYear(selectedYear["name"])}
              </span>
            </h2>
            <Button variant="outline" size="sm" asChild>
              <Link to="/app/academic" search={{ s: school, y: year, tab: "structure" }}>
                <ExternalLink className="size-4" />
                عرض الهيكل الأكاديمي
              </Link>
            </Button>
          </div>
          <YearStructureList
            key={`${school}-${year}`}
            school={school}
            year={year}
            {...(canAdd
              ? {
                  onAddGrade: (stage: StructureStage) => open(stage),
                  onEdit: (item: StructureItem) => void rename(item),
                  onRemove: (item: StructureItem) => void remove(item),
                }
              : {})}
          />
        </>
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">
          اختر المدرسة والعام الدراسي
        </p>
      )}
      <Dialog
        open={!!adding}
        onOpenChange={(value) => {
          if (!value && !busy) setAdding(null);
        }}
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>{adding?.kind === "grade" ? "إضافة صف" : "إضافة مرحلة"}</DialogTitle>
            <DialogDescription>
              {selectedSchool?.["name"]} · {displayAcademicYear(selectedYear?.["name"] ?? "")}
              {adding?.stage ? ` · ${adding.stage.name}` : ""}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="space-y-2">
              <label htmlFor="ys-name" className="text-sm font-semibold">
                {adding?.kind === "grade" ? "اسم الصف" : "اسم المرحلة"}
              </label>
              <Input
                id="ys-name"
                list="ys-names"
                required
                maxLength={100}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  const preset = suggestions.find((s) => s["name"] === e.target.value);
                  if (preset) setOrder(String(preset["sort_order"] ?? 0));
                }}
              />
              <datalist id="ys-names">
                {[...new Set(suggestions.map((r) => String(r["name"])))].map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div className="space-y-2">
              <label htmlFor="ys-order" className="text-sm font-semibold">
                الترتيب الدراسي
              </label>
              <Input
                id="ys-order"
                type="number"
                min={0}
                step={1}
                required
                value={order}
                onChange={(e) => setOrder(e.target.value)}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="submit" disabled={busy || !name.trim() || !canAdd}>
                {busy ? "جارٍ الحفظ…" : "حفظ"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setAdding(null)}
              >
                إلغاء
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
