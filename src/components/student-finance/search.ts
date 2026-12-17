import { useQuery } from "@tanstack/react-query";
import { db } from "@/components/crud-page";
import { SF_KEY } from "@/lib/student-finance/labels";
import { exactStudentNumbers, studentSearchMatches, type StudentSearchIdentity } from "@/lib/student-finance/search";

/** One search for finance lists: student name/ID/number + guardian name/ID/mobile (sf_search_index, finance-view only). */
export function useStudentSearch(schoolId: string) {
  const idx = useQuery({ queryKey: [...SF_KEY, "search-index", schoolId], queryFn: async () => { const { data, error } = await db.rpc("sf_search_index", { _school: schoolId }); if (error) throw error; return data as Record<string, string>; }, retry: false, staleTime: 60_000 });
  const identities = useQuery({ queryKey: [...SF_KEY, "search-identities", schoolId], queryFn: async () => {
    const rows: StudentSearchIdentity[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db.from('students').select('id,full_name,student_no,csmart_no,is_synthetic').eq('school_id', schoolId).order('id').range(offset, offset + 499);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }, retry: false, staleTime: 60_000 });
  return Object.assign((q: string, studentId: unknown, ...fallback: unknown[]) => studentSearchMatches(q, studentId, identities.data ?? [], idx.data ?? {}, fallback), {
    identities: identities.data ?? [],
    pending: identities.isPending,
    error: identities.error,
    refetch: identities.refetch,
    exact: (q: string) => exactStudentNumbers(q, identities.data ?? []),
  });
}
export const SEARCH_HINT_KEY = "sf.532";
