import { useQuery } from "@tanstack/react-query";
import { MapPin, Shirt, UserRound } from "lucide-react";
import { db } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { arabicError } from "@/lib/session";
import type { FamilyUniformData } from "./model";
import { UniformGallery } from "./images";

type Child = {
  student_id: string;
  student: string | null;
  school_id: string;
  school: string;
  grade: string | null;
  section: string | null;
  verified: boolean;
  can_follow: boolean;
};

export function FamilyUniforms({
  child,
  uniform,
  onChild,
  onClearUniform,
}: {
  child: string | null;
  uniform: string | null;
  onChild: (id: string) => void;
  onClearUniform: () => void;
}) {
  const children = useQuery({
    queryKey: ["uniform-family-children"],
    queryFn: async () => {
      const { data, error } = await db.rpc("family_children");
      if (error) throw error;
      return (data as unknown as Child[]).filter((item) => item.verified && item.can_follow);
    },
  });
  const selected = children.data?.find((item) => item.student_id === child) ?? children.data?.[0];
  const detail = useQuery({
    queryKey: ["uniform-family", selected?.student_id, uniform],
    enabled: !!selected,
    retry: false,
    queryFn: async () => {
      const fn = uniform ? "uniform_family_get" : "uniform_family";
      const args = uniform
        ? { _student: selected!.student_id, _uniform: uniform }
        : { _student: selected!.student_id };
      const { data, error } = await db.rpc(fn as never, args as never);
      if (error) throw error;
      if (uniform)
        return {
          student: {
            id: selected!.student_id,
            name: selected!.student ?? "",
            school_id: selected!.school_id,
            school: selected!.school,
            year_id: null,
            stage_id: null,
            grade_id: null,
            grade: selected!.grade,
            section: selected!.section,
          },
          uniforms: [data],
        } as unknown as FamilyUniformData;
      return data as unknown as FamilyUniformData;
    },
  });
  if (children.isLoading) return <LoadingState />;
  if (children.error)
    return (
      <ErrorState message={arabicError(children.error)} onRetry={() => void children.refetch()} />
    );
  if (!children.data?.length) return <EmptyState title="لا يوجد أبناء مرتبطون بحسابك" />;
  if (!selected) return <EmptyState title="اختر ابنًا لعرض الزي المناسب له" />;
  return (
    <div className="space-y-5">
      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="اختيار الابن">
        {children.data.map((item) => (
          <Button
            key={item.student_id}
            type="button"
            variant={selected.student_id === item.student_id ? "default" : "outline"}
            className="h-auto min-w-max gap-2 px-4 py-2.5"
            onClick={() => onChild(item.student_id)}
          >
            <UserRound className="size-4" />
            <span>{item.student}</span>
            <span className="text-xs opacity-75">
              {item.school}
              {item.grade ? ` · ${item.grade}` : ""}
            </span>
          </Button>
        ))}
      </div>
      {detail.isLoading ? (
        <LoadingState />
      ) : detail.error ? (
        <EmptyState
          title={uniform ? "هذا الزي غير متاح لهذا الابن" : "تعذر تحميل الزي"}
          hint={
            uniform
              ? "قد يكون مسودة أو متوقفًا أو غير مطابق للصف الحالي."
              : arabicError(detail.error)
          }
          action={
            uniform ? (
              <Button variant="outline" onClick={onClearUniform}>
                عرض الزي المتاح
              </Button>
            ) : undefined
          }
        />
      ) : !detail.data?.uniforms.length ? (
        <EmptyState
          title="لم تُتح المدرسة زيًا لهذا الصف بعد"
          hint={`${selected.student ?? detail.data?.student.name} · ${selected.school}`}
        />
      ) : (
        <div className="space-y-5">
          {uniform && (
            <Button variant="outline" onClick={onClearUniform}>
              عرض كل الأزياء المطابقة
            </Button>
          )}
          {detail.data.uniforms.map((item) => (
            <article
              key={item.id}
              className="grid overflow-hidden rounded-2xl border bg-card shadow-sm lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]"
            >
              <div className="p-3 sm:p-4">
                <UniformGallery uniform={item} />
              </div>
              <div className="space-y-4 border-t p-5 lg:border-r lg:border-t-0">
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Shirt className="size-5" />
                  </span>
                  <div>
                    <h2 className="text-xl font-bold">{item.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selected.grade ?? detail.data.student.grade} · {selected.school}
                    </p>
                  </div>
                </div>
                {item.description && (
                  <p className="whitespace-pre-wrap text-sm leading-7">{item.description}</p>
                )}
                <div className="space-y-2 rounded-xl bg-muted/50 p-4">
                  <h3 className="text-sm font-bold">مكان الشراء المعتمد</h3>
                  <p className="text-sm">{item.supplier_name ?? "—"}</p>
                  {item.supplier_address && (
                    <p className="text-sm leading-6 text-muted-foreground">
                      {item.supplier_address}
                    </p>
                  )}
                  {item.map_url && (
                    <a
                      href={item.map_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-2 rounded-md border bg-card px-3 text-sm font-semibold text-primary"
                    >
                      <MapPin className="size-4" />
                      فتح الموقع
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
