import { ROLE_LABELS, type Role } from "@/lib/roles";
// HR shared hooks/types. All reads/writes go through hr_* RPCs; the server decides scope and which fields are sent.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { tr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";

export type HrCaps = {
  view: boolean;
  sensitive: boolean;
  create: boolean;
  edit: boolean;
  export: boolean;
  print?: boolean;
};
export type HrMe = {
  enabled: boolean;
  owner: boolean;
  caps: HrCaps;
  org_wide: boolean;
  schools: { id: string; name: string; create: boolean }[];
  me: string | null;
  team: boolean;
};
export type HrAssign = {
  id: string;
  school_id: string;
  school: string;
  job_title: string | null;
  department: string | null;
  manager_id: string | null;
  manager: string | null;
  teacher_id: string | null;
  teacher: string | null;
  category_id?: string | null;
  category?: string | null;
  start_date: string;
  end_date: string | null;
  is_primary: boolean;
  active: boolean;
};
export type HrEmp = {
  id: string;
  employee_no: string;
  full_name: string;
  display_name?: string | null;
  display_name_manual?: boolean;
  job_title: string | null;
  phone?: string | null;
  email?: string | null;
  gender?: string | null;
  hire_date?: string | null;
  status: string;
  end_date?: string | null;
  notes?: string | null;
  has_login?: boolean;
  self_access?: boolean;
  self_linked_at?: string | null;
  self_access_at?: string | null;
  self_access_by?: string | null;
  national_id?: string | null;
  nationality?: string | null;
  birth_date?: string | null;
  sensitive?: boolean;
  assignments?: HrAssign[];
};

/** Login role label: base roles, or «tpl:<template>» = operations staff with that permission template. */
export const TPL_LABELS: Record<string, string> = lz({
  "مسؤول صيانة مدارس": "sh.1",
  "مسؤول صيانة باصات": "sh.2",
  "مسؤول متابعة صيانة المدارس": "sh.3",
  "مسؤول مشتريات": "sh.4",
  "مسؤول متابعة صيانة الباصات": "sh.5",
  "مسؤول حركة النقل بالمدرسة": "sh.6",
  "مسؤول القبول والتسجيل": "sh.7",
  "مساعد إداري": "sh.8",
  "مدير إدارة الموارد البشرية": "sh.9",
  "مسؤول خدمة العملاء": "sh.10",
});
/** HR director may be placed in the central administration (no school); select value for that choice. */
export const CENTRAL = "@central";
export const HR_DIRECTOR = "tpl:مدير إدارة الموارد البشرية";
export const roleLabel = (r: string) =>
  r.startsWith("tpl:") ? (TPL_LABELS[r.slice(4)] ?? r.slice(4)) : (ROLE_LABELS[r as Role] ?? r);
export const STATUS: Record<string, string> = lz({
  active: "sh.12",
  suspended: "sh.13",
  ended: "sh.14",
  archived: "sh.15",
});
export const GENDER: Record<string, string> = lz({
  male: "sh.16",
  female: "sh.17",
});

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await supabase.rpc(fn as never, args as never);
  if (r.error) throw r.error;
  return r.data as T;
}

export function useHrMe(org: string | null | undefined) {
  return useQuery({
    queryKey: ["hr-me", org],
    enabled: !!org,
    queryFn: () => rpc<HrMe>("hr_me", { _org: org }),
  });
}

export type HrCat = {
  id: string;
  name: string;
  is_active: boolean;
  used: number;
};
export function useHrCats(org: string | null | undefined) {
  return useQuery({
    queryKey: ["hr-cats", org],
    enabled: !!org,
    queryFn: () => rpc<HrCat[]>("hr_cat_list", { _org: org }),
  });
}
