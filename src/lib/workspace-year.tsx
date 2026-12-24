import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { resolveSchoolYear, type WorkspaceYear } from "./workspace-year-model";
import { schoolYearsQuery } from "./school-years";

type YearScope = {
  school: string | null;
  years: WorkspaceYear[];
  year: WorkspaceYear | null;
  loading: boolean;
  error: unknown;
  selected: string | undefined;
  select: (year: string) => void;
};
type Choices = { ids: Record<string, string>; names: Record<string, string> };
const Selection = createContext<{
  choices: Choices;
  remember: (key: string, group: string, id: string, name?: string) => void;
} | null>(null);
const Context = createContext<YearScope | null>(null);

/** One per-session selection registry, shared even when Finance selects another branch. */
export function WorkspaceYearProvider({ children }: { children: ReactNode }) {
  const [choices, setChoices] = useState<Choices>({ ids: {}, names: {} });
  const remember = (key: string, group: string, id: string, name?: string) =>
    setChoices((previous) => {
      if (previous.ids[key] === id && (!name || previous.names[group] === name)) return previous;
      return {
        ids: { ...previous.ids, [key]: id },
        names: name ? { ...previous.names, [group]: name } : previous.names,
      };
    });
  return (
    <Selection.Provider value={{ choices, remember }}>
      <ActiveYear>{children}</ActiveYear>
    </Selection.Provider>
  );
}
function ActiveYear({ children }: { children: ReactNode }) {
  const { active } = useSession();
  const school = active?.schoolId ?? null;
  const requested = useRouterState({
    select: (state) => {
      const search = state.location.search as Record<string, unknown>;
      const branch = String(search["s"] ?? search["b"] ?? "");
      return (!branch || branch === school) && typeof search["y"] === "string"
        ? search["y"]
        : undefined;
    },
  });
  const scope = useSchoolYear(school, requested);
  return <Context.Provider value={scope}>{children}</Context.Provider>;
}
export function useSchoolYear(school: string | null, explicit?: string): YearScope {
  const { active, user } = useSession();
  const selection = useContext(Selection);
  const query = useQuery(schoolYearsQuery(user.id, school));
  const years = query.data ?? [];
  const group = `${user.id}:${active?.orgId ?? ""}`;
  const key = `${group}:${school ?? ""}`;
  const remembered = selection?.choices.ids[key];
  const preferred = selection?.choices.names[group];
  const selected = explicit ?? remembered;
  const year = resolveSchoolYear(years, selected, preferred);
  // Pin the first resolved year; refetching current markers cannot change an open workspace.
  useEffect(() => {
    if (!school || !selection || query.isPending || query.error) return;
    if (explicit !== undefined)
      selection.remember(key, group, explicit, years.find((y) => y.id === explicit)?.name);
    else if (remembered === undefined && year) selection.remember(key, group, year.id, year.name);
  }, [school, key, group, explicit, remembered, year?.id, query.isPending, query.error, selection]);
  return {
    school,
    years,
    selected,
    year,
    loading: !!school && query.isPending,
    error: query.error,
    select: (id) => {
      if (school) selection?.remember(key, group, id, years.find((y) => y.id === id)?.name);
    },
  };
}
export function useWorkspaceYear(school?: string | null) {
  const value = useContext(Context);
  return !school || value?.school === school ? value : null;
}
