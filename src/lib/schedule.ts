import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { useWorkspaceYear } from "@/lib/workspace-year";

export const DAY_NAMES = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const SLOT_SELECT =
  "id, timetable_id, day, period_id, course_id, section_id, teacher_id, room_id, pinned, periods(name, sort_order, start_time, end_time), courses(subjects(name, department_id)), sections(name, grades(name)), teachers(full_name, department_id), rooms(name)";

export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** Sunday-based start of the week containing `iso`. */
export function weekDates(iso: string): string[] {
  const d = new Date(iso + "T00:00:00");
  const start = new Date(d);
  start.setDate(d.getDate() - d.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(start);
    x.setDate(start.getDate() + i);
    return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  });
}

export function useDaySetup(schoolId: string) {
  return useQuery({
    queryKey: ["day-setup", schoolId],
    queryFn: async () => {
      const [s, p, r] = await Promise.all([
        db.from("school_day_settings").select("*").eq("school_id", schoolId).maybeSingle(),
        db.from("periods").select("*").eq("school_id", schoolId).order("sort_order"),
        db.from("rooms").select("*").eq("school_id", schoolId).order("name"),
      ]);
      if (p.error) throw p.error;
      return {
        studyDays: (s.data?.study_days as number[] | undefined) ?? [0, 1, 2, 3, 4],
        settings: s.data as Row | null,
        periods: (p.data ?? []) as Row[],
        rooms: (r.data ?? []) as Row[],
      };
    },
  });
}

export function useSlots(timetableId: string | null | undefined) {
  return useQuery({
    queryKey: ["slots", timetableId],
    enabled: !!timetableId,
    queryFn: async () => {
      // page past the 1000-row API cap: large schools have thousands of slots per timetable
      const page = async () => {
        const all: Row[] = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await db
            .from("timetable_slots")
            .select(SLOT_SELECT)
            .eq("timetable_id", timetableId)
            .order("id")
            .range(from, from + 999);
          if (error) return { data: null, error };
          all.push(...(data as Row[]));
          if ((data as Row[]).length < 1000) return { data: all, error: null };
        }
      };
      const [{ data, error }, names, subs] = await Promise.all([
        page(),
        db.rpc("schedule_teacher_names", { _timetable: timetableId }),
        db.rpc("schedule_slot_subjects" as never, { _timetable: timetableId } as never),
      ]);
      if (error) throw error;
      const nm = new Map(
        ((names.data ?? []) as Row[]).map((n) => [n["teacher_id"], n["full_name"]]),
      );
      // subject names for viewers who may see the slot but not the course record (e.g. administrative assistant)
      const sn = new Map(
        ((subs.data ?? []) as unknown as Row[]).map((n) => [n["slot_id"], n["subject"]]),
      );
      return (data as Row[]).map((s): Row => ({
        ...s,
        courses: s["courses"] ?? (sn.has(s["id"]) ? { subjects: { name: sn.get(s["id"]) } } : null),
        teachers: {
          ...(s["teachers"] ?? {}),
          full_name: s["teachers"]?.full_name ?? nm.get(s["teacher_id"]) ?? "",
        },
        _names: nm,
      }));
    },
  });
}

export function useCurrentTimetable(schoolId: string, date: string) {
  const scope = useWorkspaceYear(schoolId);
  const year = scope?.year?.id;
  return useQuery({
    queryKey: ["current-tt", schoolId, date, year],
    queryFn: async () => {
      if (scope && !year) return null;
      const { data, error } = await db.rpc("current_timetable", {
        _school: schoolId,
        _date: date,
      });
      if (error) throw error;
      if (year && data) {
        const result = await db
          .from("timetables")
          .select("id")
          .eq("id", data)
          .eq("year_id", year)
          .maybeSingle();
        if (result.error) throw result.error;
        return (result.data?.id as string | undefined) ?? null;
      }
      return (data as string | null) ?? null;
    },
  });
}

export function slotLabel(s: Row) {
  return {
    subject: s["courses"]?.subjects?.name ?? "مقرر",
    section: `${s["sections"]?.grades?.name ?? ""} / ${s["sections"]?.name ?? ""}`,
    teacher: s["teachers"]?.full_name ?? "",
    room: s["rooms"]?.name ?? "",
  };
}

/** day|period -> slots, so each grid cell is a lookup instead of a scan over every slot. */
export const byCell = (slots: Row[]) => {
  const m = new Map<string, Row[]>();
  for (const s of slots) {
    const k = `${s["day"]}|${s["period_id"]}`;
    const l = m.get(k);
    if (l) l.push(s);
    else m.set(k, [s]);
  }
  return m;
};
