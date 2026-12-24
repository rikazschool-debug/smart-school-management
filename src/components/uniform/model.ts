export type UniformStatus = "draft" | "published" | "hidden";
export type UniformImage = {
  file_id: string;
  path: string;
  name: string;
  mime_type: string;
  position: number;
  is_primary: boolean;
};
export type UniformGrade = { id: string; name: string };
export type Uniform = {
  id: string;
  school_id: string;
  year_id: string;
  stage_id: string;
  name: string;
  description: string | null;
  supplier_name: string | null;
  supplier_address: string | null;
  map_url: string | null;
  status: UniformStatus;
  rev: number;
  grades: UniformGrade[];
  images: UniformImage[];
};
export type FamilyUniform = Omit<
  Uniform,
  "school_id" | "year_id" | "stage_id" | "status" | "rev" | "grades"
>;
export type FamilyUniformData = {
  student: {
    id: string;
    name: string;
    school_id: string;
    school: string;
    year_id: string | null;
    stage_id: string | null;
    grade_id: string | null;
    grade: string | null;
    section: string | null;
  };
  uniforms: FamilyUniform[];
};
export type DraftImage = {
  key: string;
  file_id?: string;
  path?: string;
  name: string;
  file?: File;
};

export const STATUS_LABEL: Record<UniformStatus, string> = {
  draft: "مسودة",
  published: "متاح لأولياء الأمور",
  hidden: "متوقف العرض",
};
export function gradesForStage<T extends { stage_id: string }>(grades: T[], stageId: string) {
  return grades.filter((grade) => grade.stage_id === stageId);
}
export function moveImage(items: DraftImage[], key: string, delta: number) {
  const index = items.findIndex((item) => item.key === key);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(index, 1);
  if (!item) return items;
  next.splice(target, 0, item);
  return next;
}
export function primaryKey(items: DraftImage[], current: string | null) {
  return items.some((item) => item.key === current) ? current : (items[0]?.key ?? null);
}
