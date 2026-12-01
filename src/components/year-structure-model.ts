export type StructureStage = { id: string; name: string; sort_order: number };
export type StructureGrade = { id: string; name: string; stage_id: string; sort_order: number };
export type YearStructure = { stages: StructureStage[]; grades: StructureGrade[] };
export function orderedStructure(data: YearStructure): YearStructure {
  const stages = [...data.stages].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "ar"));
  const rank = new Map(stages.map((stage, index) => [stage.id, index]));
  const grades = data.grades.filter((grade) => rank.has(grade.stage_id)).sort((a, b) => (rank.get(a.stage_id) ?? 0) - (rank.get(b.stage_id) ?? 0) || a.sort_order - b.sort_order || a.name.localeCompare(b.name, "ar"));
  return { stages, grades };
}