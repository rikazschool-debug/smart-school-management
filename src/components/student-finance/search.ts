import { useQuery } from "@tanstack/react-query";
import { db } from "@/components/crud-page";
import { SF_KEY } from "@/lib/student-finance/labels";
import {
  exactStudentNumbers,
  studentSearchMatches,
  type StudentSearchIdentity,
} from "@/lib/student-finance/search";

/** One search for finance lists: student name/ID/number + guardian name/ID/mobile (sf_search_index, finance-view only). */
export function useStudentSearch(schoolId: string) {
  // Keep the original single-query hook shape during preview refreshes. The two reads share one lifecycle.
  const search = useQuery({
    queryKey: [...SF_KEY, "student-search-v2", schoolId],
    queryFn: async () => {
      const { data: index, error: indexError } = await db.rpc("sf_search_index", {
        _school: schoolId,
      });
      if (indexError) throw indexError;
      const rows: StudentSearchIdentity[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await db
          .from("students")
          .select("id,full_name,student_no,csmart_no,is_synthetic")
          .eq("school_id", schoolId)
          .order("id")
          .range(offset, offset + 499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) return { identities: rows, index: index as Record<string, string> };
      }
    },
    retry: false,
    staleTime: 60_000,
  });
  return Object.assign(
    (q: string, studentId: unknown, ...fallback: unknown[]) =>
      studentSearchMatches(
        q,
        studentId,
        search.data?.identities ?? [],
        search.data?.index ?? {},
        fallback,
      ),
    {
      identities: search.data?.identities ?? [],
      pending: search.isPending,
      error: search.error,
      refetch: search.refetch,
      exact: (q: string) => exactStudentNumbers(q, search.data?.identities ?? []),
    },
  );
}
export const SEARCH_HINT_KEY = "sf.532";
