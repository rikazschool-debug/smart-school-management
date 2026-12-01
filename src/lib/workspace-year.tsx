import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/session";
import { resolveWorkspaceYear, type WorkspaceYear } from "./workspace-year-model";

type YearScope = {
  school: string | null;
  years: WorkspaceYear[];
  year: WorkspaceYear | null;
  loading: boolean;
  error: unknown;
  selected: string | undefined;
  select: (year: string) => void;
};
const Context = createContext<YearScope | null>(null);

/** Selection is transient UI state, not a permission or a second source of academic data. */
export function WorkspaceYearProvider({ children }: { children: ReactNode }) {
  const { active, user } = useSession();
  const school = active?.schoolId ?? null;
  const [choices, setChoices] = useState<Record<string, string>>({});
  const path = useRouterState({ select: (state) => state.location.pathname });
  const requested = useRouterState({ select: (state) => {
    const search = state.location.search as Record<string, unknown>;
    return { year: typeof search["y"] === "string" ? search["y"] : null, school: String(search["s"] ?? search["b"] ?? "") };
  } });
  useEffect(() => {
    if (!school || (requested.school && requested.school !== school)) return;
    if (requested.year) setChoices((previous) => ({ ...previous, [school]: requested.year as string }));
    else if (path === "/app/school-home" && requested.school) setChoices((previous) => { const next = { ...previous }; delete next[school]; return next; });
  }, [school, path, requested.school, requested.year]);
  const query = useQuery({
    queryKey: ["workspace-years", user.id, school], enabled: !!school,
    refetchInterval: 10_000, refetchOnWindowFocus: "always", retry: false,
    queryFn: async () => {
      if (!school) return [];
      const { data, error } = await supabase.from("academic_years")
        .select("id,name,status,is_current,start_date,end_date").eq("school_id", school)
        .eq("available", true).order("start_date", { ascending: false });
      if (error) throw error;
      const years = data as WorkspaceYear[];
      const access = await Promise.all(years.map(async (year) => {
        const result = await supabase.rpc("year_allowed", { _year: year.id });
        if (result.error) throw result.error;
        return result.data === true;
      }));
      return years.filter((_, index) => access[index]);
    },
  });
  const years = query.data ?? [];
  const selected = school ? choices[school] : undefined;
  const value: YearScope = {
    school, years, selected, year: resolveWorkspaceYear(years, selected),
    loading: !!school && query.isLoading, error: query.error,
    select: (year) => { if (school) setChoices((previous) => ({ ...previous, [school]: year })); },
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useWorkspaceYear(school?: string | null) {
  const value = useContext(Context);
  return !school || value?.school === school ? value : null;
}