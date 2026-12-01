import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { selectCls } from "@/components/ui/native-select";
import { AcademicAllocation, AcademicCatalogEditor } from "@/components/academic-allocation";
import { OfferedGrades } from "@/components/school-years";

/** Group-level stages/grades setup: the only place schools get stages, grades, years and terms. */
export function YearsStagesTab({ org }: { org: string }) {
  const [school, setSchool] = useState("");
  const schools = useQuery({ queryKey: ["ys-schools", org], queryFn: async () => { const { data, error } = await db.from("schools").select("id,name,kind").eq("org_id", org).order("name"); if (error) throw error; return (data as Row[]).filter((s) => s["kind"] !== "branch"); } });
  return <div className="space-y-6">
    <AcademicCatalogEditor org={org} />
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <label htmlFor="ys-school" className="block text-sm font-bold">المدرسة التي تُتاح لها المراحل والصفوف والأعوام</label>
      <select id="ys-school" className={selectCls("w-full sm:w-80")} value={school} onChange={(e) => setSchool(e.target.value)}>
        <option value="">اختر المدرسة</option>
        {(schools.data ?? []).map((s) => <option key={s["id"] as string} value={s["id"] as string}>{s["name"] as string}</option>)}
      </select>
      {school ? <AcademicAllocation key={school} school={school} org={org} /> : <p className="text-sm text-muted-foreground">اختر مدرسة لإتاحة المراحل والصفوف لها؛ ما يُتاح لمدرسة لا يظهر في غيرها.</p>}
    </section>
    <OfferedGrades org={org} />
  </div>;
}
