import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { TransportDialog, type Fin } from "@/components/student-finance/student-finance";
import { useSchoolYear } from "@/lib/workspace-year";
import { arabicError, useSession } from "@/lib/session";
import { CR_KEY, crRpc } from "@/lib/continuation";
import { SF_KEY } from "@/lib/student-finance/labels";
import { formatAcademicYear } from "@/lib/academic-year";

export function TransportStudentAdd() {
  const { active } = useSession();
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: [...CR_KEY, "workspace", active?.orgId],
    enabled: !!active?.orgId,
    queryFn: () => crRpc<Row>("cr_transport_workspace", { _org: active?.orgId }),
    retry: false,
  });
  const schools = (q.data?.["schools"] ?? []) as Row[];
  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button variant="outline" disabled={!schools.length} onClick={() => setOpen(true)}>
          <UserPlus className="size-4" />
          إضافة طالب
        </Button>
      </div>
      {open && (
        <StudentPicker
          key={active?.schoolId ?? active?.orgId}
          schools={schools}
          initialSchool={active?.schoolId ?? ""}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function StudentPicker({
  schools,
  initialSchool,
  onClose,
}: {
  schools: Row[];
  initialSchool: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [school, setSchool] = useState(
    schools.some((s) => s["id"] === initialSchool)
      ? initialSchool
      : String(schools[0]?.["id"] ?? ""),
  );
  const years = useSchoolYear(school);
  const year = years.year?.id ?? "";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [student, setStudent] = useState("");
  const [assign, setAssign] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const results = useQuery({
    queryKey: ["transport-student-search", school, query],
    enabled: !!school && query.length > 0,
    queryFn: async () => {
      const { data, error } = await db
        .from("students")
        .select("id,full_name,national_id")
        .eq("school_id", school)
        .ilike("full_name", `%${query.replace(/[%_]/g, "")}%`)
        .order("full_name")
        .limit(20);
      if (error) throw error;
      return data as Row[];
    },
    retry: false,
  });
  const detail = useQuery({
    queryKey: [...SF_KEY, "transport-picker", student, year],
    enabled: !!student && !!year,
    queryFn: () => crRpc<Fin>("sf_get", { _student: student, _year: year }),
    retry: false,
  });
  const reset = () => {
    setStudent("");
    setAssign(false);
  };
  if (assign && detail.data && detail.data.caps["transport"] && student && year)
    return (
      <TransportDialog
        f={detail.data}
        studentId={student}
        yearId={year}
        onClose={() => setAssign(false)}
        onDone={() => {
          void qc.invalidateQueries({ queryKey: CR_KEY });
          void qc.invalidateQueries({ queryKey: SF_KEY });
          onClose();
        }}
      />
    );
  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>إضافة طالب إلى المواصلات</DialogTitle>
        </DialogHeader>
        <select
          aria-label="المدرسة"
          className={selectCls("w-full")}
          value={school}
          onChange={(e) => {
            setSchool(e.target.value);
            setSearch("");
            reset();
          }}
        >
          {schools.map((s) => (
            <option key={s["id"]} value={s["id"]}>
              {s["name"]}
            </option>
          ))}
        </select>
        <select
          aria-label="العام الدراسي"
          className={selectCls("w-full")}
          value={year}
          onChange={(e) => {
            years.select(e.target.value);
            reset();
          }}
        >
          <option value="">اختر العام الدراسي</option>
          {years.years.map((y) => (
            <option key={y["id"]} value={y["id"]}>
              {formatAcademicYear(String(y["name"]))}
            </option>
          ))}
        </select>
        {!!years.error && <ErrorState message={arabicError(years.error)} />}
        <Input
          aria-label="البحث عن طالب بالاسم"
          placeholder="اسم الطالب المسجل"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            reset();
          }}
        />
        {results.isFetching && <LoadingState />}
        {results.error && <ErrorState message={arabicError(results.error)} />}
        {!student && (
          <div className="max-h-60 space-y-1 overflow-y-auto">
            {results.data?.map((s) => (
              <Button
                key={s["id"]}
                variant="ghost"
                className="h-auto w-full justify-start whitespace-normal text-start"
                onClick={() => setStudent(String(s["id"]))}
              >
                <span>
                  {s["full_name"]}{" "}
                  <span className="ms-2 text-xs text-muted-foreground">{s["national_id"]}</span>
                </span>
              </Button>
            ))}
            {query && !results.isFetching && results.data?.length === 0 && (
              <p className="py-4 text-sm text-muted-foreground">
                لا يوجد طالب مسجل بهذا الاسم في المدرسة المحددة
              </p>
            )}
          </div>
        )}
        {student && (
          <p className="text-xs text-muted-foreground">
            اخترت هذا الطالب. عدّل الاسم في حقل البحث للبحث عن غيره.
          </p>
        )}
        {detail.isFetching && <LoadingState />}
        {detail.error && <ErrorState message={arabicError(detail.error)} />}
        {detail.data && (
          <div className="space-y-2 border-t pt-3">
            <p className="font-semibold">{detail.data.student["name"]}</p>
            {detail.data.student["grade"] && (
              <p className="text-sm text-muted-foreground">{detail.data.student["grade"]}</p>
            )}
            {!detail.data.caps["transport"] && (
              <p className="text-sm text-destructive">ليس لديك صلاحية تسكين الطالب في المواصلات</p>
            )}
            {detail.data.student["placed"] === false && (
              <p className="text-sm text-destructive">
                يجب تسكين الطالب دراسيًا في العام المحدد أولًا
              </p>
            )}
          </div>
        )}
        <Button
          disabled={
            !year ||
            !student ||
            detail.isFetching ||
            !detail.data?.caps["transport"] ||
            detail.data.student["placed"] === false
          }
          onClick={() => setAssign(true)}
        >
          اختيار الباص والتسكين
        </Button>
      </DialogContent>
    </Dialog>
  );
}
