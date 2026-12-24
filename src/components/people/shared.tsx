import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useT, t as tt } from "@/i18n";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type PersonKind = "teacher" | "employee" | "student" | "guardian";
export const KIND_LABEL: Record<PersonKind, string> = {
  get teacher() {
    return tt("w28.1228");
  },
  get employee() {
    return tt("w28.1229");
  },
  get student() {
    return tt("w28.563");
  },
  get guardian() {
    return tt("w28.1230");
  },
};
export const KIND_ONE: Record<PersonKind, string> = {
  get teacher() {
    return tt("w28.516");
  },
  get employee() {
    return tt("w28.1231");
  },
  get student() {
    return tt("w28.515");
  },
  get guardian() {
    return tt("w28.1089");
  },
};
export const TAG_COLORS: { key: string; label: string }[] = [
  {
    key: "slate",
    get label() {
      return tt("w28.1232");
    },
  },
  {
    key: "red",
    get label() {
      return tt("w28.1233");
    },
  },
  {
    key: "amber",
    get label() {
      return tt("w28.1234");
    },
  },
  {
    key: "green",
    get label() {
      return tt("w28.1235");
    },
  },
  {
    key: "teal",
    get label() {
      return tt("w28.1236");
    },
  },
  {
    key: "blue",
    get label() {
      return tt("w28.1237");
    },
  },
  {
    key: "violet",
    get label() {
      return tt("w28.1238");
    },
  },
  {
    key: "pink",
    get label() {
      return tt("w28.1239");
    },
  },
];
export type Tag = {
  id: string;
  name: string;
  color: string;
  kinds: PersonKind[];
  active: boolean;
  uses?: number;
};
export type PpCaps = {
  view: boolean;
  bulk: boolean;
  export: boolean;
  tags_assign: boolean;
  accounts: boolean;
  tags_manage: boolean;
};

export function TagChip({
  t,
  onRemove,
}: {
  t: Pick<Tag, "name" | "color">;
  onRemove?: (() => void) | undefined;
}) {
  const tt = useT();
  return (
    <span
      className={`tag-chip tag-${t.color} inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs`}
    >
      <span className="tag-dot size-2 rounded-full" aria-hidden />
      {t.name}
      {onRemove && (
        <button
          type="button"
          className="ms-0.5 opacity-70 hover:opacity-100"
          aria-label={tt("w28.1240", { name: t.name })}
          onClick={onRemove}
        >
          ×
        </button>
      )}
    </span>
  );
}

async function rpcOk<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as T;
}
export const pp = rpcOk;

export function useSchoolOrg(schoolId: string | null) {
  return useQuery({
    enabled: !!schoolId,
    queryKey: ["school-org", schoolId],
    staleTime: 300_000,
    queryFn: async () =>
      ((await db.from("schools").select("org_id").eq("id", schoolId).maybeSingle()).data?.org_id ??
        null) as string | null,
  });
}
export function usePpCaps(schoolId: string | null) {
  return useQuery({
    enabled: !!schoolId,
    queryKey: ["pp-caps", schoolId],
    queryFn: () => rpcOk<PpCaps>("pp_caps", { _school: schoolId }),
  });
}
export function useTags(org: string | null | undefined, enabled = true) {
  return useQuery({
    enabled: !!org && enabled,
    queryKey: ["pp-tags", org],
    queryFn: () => rpcOk<Tag[]>("pp_tag_list", { _org: org }),
  });
}
