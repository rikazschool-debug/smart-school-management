import { useNavigate } from "@tanstack/react-router";
import { useWorkspaceYear } from "@/lib/workspace-year";
import { YEAR_PAGES } from "@/lib/workspace-year-model";
import { YearBadge } from "@/components/school-years";
import { selectCls } from "@/components/ui/native-select";
import { displayAcademicYear } from "@/lib/academic-year";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import type { ReactNode } from "react";

export function workspaceYearPage(path: string) {
  return YEAR_PAGES.has(path.split("/")[2] ?? "");
}

export function WorkspaceYearSelect() {
  const navigate = useNavigate();
  const scope = useWorkspaceYear();
  if (!scope?.school || scope.loading || scope.error) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 border-b pb-3">
      <label htmlFor="workspace-year" className="text-sm font-semibold">
        العام الدراسي
      </label>
      <select
        id="workspace-year"
        className={selectCls("min-w-44")}
        value={scope.year?.id ?? ""}
        onChange={(event) => {
          scope.select(event.target.value);
          void navigate({
            search: ((previous: Record<string, unknown>) => ({
              ...previous,
              y: event.target.value,
            })) as never,
            replace: true,
          });
        }}
      >
        {!scope.year && (
          <option value="">{scope.selected ? "العام غير متاح" : "لا يوجد عام حالي معتمد"}</option>
        )}
        {scope.years.map((year) => (
          <option key={year.id} value={year.id}>
            {displayAcademicYear(year.name)}
          </option>
        ))}
      </select>
      {scope.year && <YearBadge status={scope.year.status} />}
    </div>
  );
}

export function WorkspaceYearContent({ children }: { children: ReactNode }) {
  const scope = useWorkspaceYear();
  if (!scope?.school) return children;
  if (scope.loading) return <LoadingState />;
  if (scope.error) return <ErrorState message={arabicError(scope.error)} />;
  if (scope.selected !== undefined && !scope.year) return <ForbiddenState />;
  return <div key={`${scope.school}:${scope.year?.id ?? "no-year"}`}>{children}</div>;
}
