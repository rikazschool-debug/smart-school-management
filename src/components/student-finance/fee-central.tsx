import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { FeeSetup } from "./fee-setup";

/** Central «الرسوم والخصومات» (owner): pick the school once, then the year and section inside FeeSetup. */
export function FeeCentral({
  org,
  initialSchool = "",
  initialYear = "",
  section = "tuition",
}: {
  org: string;
  initialSchool?: string;
  initialYear?: string;
  section?: string;
}) {
  const [school, setSchool] = useState(initialSchool);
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
  if (schools.isLoading) return <LoadingState />;
  if (schools.error) return <ErrorState message={arabicError(schools.error)} />;
  const picked = schools.data?.find((s) => s["id"] === school);
  return (
    <div className="space-y-4" dir="rtl">
      <div className="max-w-md space-y-2">
        <label htmlFor="fc-school" className="text-sm font-semibold">
          المدرسة
        </label>
        <select
          id="fc-school"
          className={selectCls("w-full")}
          value={school}
          onChange={(e) => setSchool(e.target.value)}
        >
          <option value="">اختر المدرسة</option>
          {(schools.data ?? []).map((s) => (
            <option key={s["id"]} value={s["id"]}>
              {s["name"]}
            </option>
          ))}
        </select>
      </div>
      {picked ? (
        <>
          <p className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
            التهيئة تُحفظ على: <b>{picked["name"]}</b> والعام الظاهر أدناه.
          </p>
          <FeeSetup
            key={school}
            schoolId={school}
            schoolName={String(picked["name"])}
            initialYear={school === initialSchool ? initialYear : ""}
            section={section}
          />
        </>
      ) : (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          اختر المدرسة لعرض تهيئة الرسوم والنقل والخصومات.
        </p>
      )}
    </div>
  );
}
