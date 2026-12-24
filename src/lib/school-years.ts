import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { WorkspaceYear } from "./workspace-year-model";

/** Every academic picker uses the caller-bound availability and permission checks. */
export function schoolYearsQuery(userId: string, school: string | null) {
  return queryOptions({
    queryKey: ["workspace-years", userId, school],
    enabled: !!school,
    refetchInterval: 10_000,
    refetchOnWindowFocus: "always" as const,
    retry: false,
    queryFn: async (): Promise<WorkspaceYear[]> => {
      if (!school) return [];
      const { data, error } = await supabase
        .from("academic_years")
        .select("id,name,status,is_current,start_date,end_date")
        .eq("school_id", school)
        .eq("available", true)
        .order("start_date", { ascending: false });
      if (error) throw error;
      const years = data as WorkspaceYear[];
      const access = await Promise.all(
        years.map(async (year) => {
          const result = await supabase.rpc("year_allowed", { _year: year.id });
          if (result.error) throw result.error;
          return result.data === true;
        }),
      );
      return years.filter((_, index) => access[index]);
    },
  });
}
