import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Layers, MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import {
  orderedStructure,
  type StructureItem,
  type StructureStage,
  type YearStructure,
} from "./year-structure-model";

/** ⋮ menu for one stage or grade; the server re-checks owner rights and links on every action. */
function ItemMenu({
  item,
  onEdit,
  onRemove,
}: {
  item: StructureItem;
  onEdit: (item: StructureItem) => void;
  onRemove: (item: StructureItem) => void;
}) {
  return (
    <DropdownMenu dir="rtl">
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          aria-label={`إجراءات ${item.name}`}
        >
          <MoreVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onEdit(item)}>
          <Pencil className="size-4" />
          تعديل الاسم
        </DropdownMenuItem>
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onSelect={() => onRemove(item)}
        >
          <Trash2 className="size-4" />
          إزالة من هذه المدرسة وهذا العام
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function useYearStructure(school: string, year: string) {
  return useQuery({
    queryKey: ["year-structure", school, year],
    enabled: !!school && !!year,
    queryFn: async () => {
      const { data, error } = await db.rpc("school_year_structure", {
        _school: school,
        _year: year,
      });
      if (error) throw error;
      return orderedStructure(data as YearStructure);
    },
  });
}

export function YearStructureList({
  school,
  year,
  onAddGrade,
  onEdit,
  onRemove,
}: {
  school: string;
  year: string;
  onAddGrade?: (stage: StructureStage) => void;
  onEdit?: (item: StructureItem) => void;
  onRemove?: (item: StructureItem) => void;
}) {
  const manage = onEdit && onRemove ? { onEdit, onRemove } : null;
  const q = useYearStructure(school, year);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  if (q.isLoading) return <LoadingState rows={3} />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  if (!q.data?.stages.length)
    return (
      <div className="border-y py-12 text-center">
        <Layers className="mx-auto mb-3 size-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          لم تُهيّأ المراحل والصفوف لهذه المدرسة في هذا العام
        </p>
      </div>
    );
  return (
    <div className="grid gap-4" dir="rtl">
      {q.data.stages.map((stage) => {
        const grades = q.data.grades.filter((grade) => grade.stage_id === stage.id);
        const expanded = !closed.has(stage.id);
        return (
          <article key={stage.id} className="overflow-hidden rounded-lg border bg-card">
            <div className="flex items-center gap-1 pe-2">
              <Button
                variant="ghost"
                className="h-auto min-w-0 flex-1 justify-between gap-3 rounded-none px-5 py-4 text-start"
                aria-expanded={expanded}
                aria-controls={`stage-${stage.id}`}
                onClick={() =>
                  setClosed((previous) => {
                    const next = new Set(previous);
                    if (next.has(stage.id)) next.delete(stage.id);
                    else next.add(stage.id);
                    return next;
                  })
                }
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Layers className="size-5" />
                  </span>
                  <span className="min-w-0 whitespace-normal">
                    <span className="block font-bold">{stage.name}</span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {grades.length === 1
                        ? "صف واحد"
                        : grades.length === 2
                          ? "صفّان"
                          : `${grades.length} صفوف`}
                    </span>
                  </span>
                </span>
                <ChevronDown
                  className={`size-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
                />
              </Button>
              {manage && (
                <ItemMenu item={{ kind: "stage", id: stage.id, name: stage.name }} {...manage} />
              )}
            </div>
            {expanded && (
              <div id={`stage-${stage.id}`} className="border-t px-5 py-3">
                <ol className="divide-y">
                  {grades.map((grade, index) => (
                    <li key={grade.id} className="flex items-center gap-3 py-3 text-sm">
                      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-xs text-muted-foreground">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 font-medium">{grade.name}</span>
                      {manage && (
                        <ItemMenu
                          item={{
                            kind: "grade",
                            id: grade.id,
                            name: grade.name,
                          }}
                          {...manage}
                        />
                      )}
                    </li>
                  ))}
                </ol>
                {!grades.length && (
                  <p className="py-3 text-sm text-muted-foreground">
                    لا توجد صفوف مهيّأة لهذه المرحلة في هذا العام
                  </p>
                )}
                {onAddGrade && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="my-2"
                    onClick={() => onAddGrade(stage)}
                  >
                    <Plus className="size-4" />
                    إضافة صف
                  </Button>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
