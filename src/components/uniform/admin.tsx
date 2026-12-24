import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  ImagePlus,
  MapPin,
  Pencil,
  Plus,
  Shirt,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { ask } from "@/components/confirm";
import { uploadObject } from "@/components/classroom-posts";
import { useYearStructure } from "@/components/year-structure";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { displayAcademicYear } from "@/lib/academic-year";
import { arabicError, type AppContext } from "@/lib/session";
import { useWorkspaceYear } from "@/lib/workspace-year";
import {
  gradesForStage,
  moveImage,
  primaryKey,
  STATUS_LABEL,
  type DraftImage,
  type Uniform,
} from "./model";
import { LocalImageView, UniformImageView } from "./images";

type Draft = {
  id: string | null;
  rev: number | null;
  year_id: string;
  stage_id: string;
  grade_ids: string[];
  name: string;
  description: string;
  supplier_name: string;
  supplier_address: string;
  map_url: string;
};
type Editor = {
  draft: Draft;
  images: DraftImage[];
  primary: string | null;
  originalRemote: string[];
};
const emptyDraft = (year: string): Draft => ({
  id: null,
  rev: null,
  year_id: year,
  stage_id: "",
  grade_ids: [],
  name: "",
  description: "",
  supplier_name: "",
  supplier_address: "",
  map_url: "",
});

export function UniformAdmin({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const scope = useWorkspaceYear(ctx.schoolId);
  const year = scope?.year?.id ?? "";
  const qc = useQueryClient();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const list = useQuery({
    queryKey: ["uniform-admin", ctx.schoolId, year],
    enabled: !!year,
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "uniform_admin_list" as never,
        { _school: ctx.schoolId, _year: year } as never,
      );
      if (error) throw error;
      return data as unknown as Uniform[];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["uniform-admin", ctx.schoolId] });
  const openEdit = (u: Uniform) => {
    const images = [...u.images]
      .sort((a, b) => a.position - b.position)
      .map((image) => ({
        key: image.file_id,
        file_id: image.file_id,
        path: image.path,
        name: image.name,
      }));
    setEditor({
      draft: {
        id: u.id,
        rev: u.rev,
        year_id: u.year_id,
        stage_id: u.stage_id,
        grade_ids: u.grades.map((g) => g.id),
        name: u.name,
        description: u.description ?? "",
        supplier_name: u.supplier_name ?? "",
        supplier_address: u.supplier_address ?? "",
        map_url: u.map_url ?? "",
      },
      images,
      primary:
        images.find((image) => u.images.find((x) => x.file_id === image.key)?.is_primary)?.key ??
        images[0]?.key ??
        null,
      originalRemote: images.map((image) => image.key),
    });
  };
  const setDraft = (patch: Partial<Draft>) =>
    setEditor((old) => (old ? { ...old, draft: { ...old.draft, ...patch } } : old));
  const status = async (u: Uniform, next: "published" | "hidden" | "draft") => {
    if (
      next === "hidden" &&
      !(await ask(`إيقاف عرض «${u.name}» لأولياء الأمور؟`, {
        ok: "إيقاف العرض",
      }))
    )
      return;
    const { error } = await db.rpc(
      "uniform_status" as never,
      { _id: u.id, _rev: u.rev, _status: next } as never,
    );
    if (error) toast.error(arabicError(error));
    else {
      toast.success(
        next === "published"
          ? "أُتيح الزي لأولياء الأمور"
          : next === "hidden"
            ? "توقف عرض الزي"
            : "أُعيد الزي إلى المسودة",
      );
      refresh();
    }
  };
  const save = async () => {
    if (!editor) return;
    const d = editor.draft;
    if (!d.name.trim() || !d.year_id || !d.stage_id || !d.grade_ids.length)
      return void toast.error("أكمل اسم الزي والعام والمرحلة واختر صفًا واحدًا على الأقل");
    if (
      editor.images.some(
        (image) =>
          image.file && !["image/png", "image/jpeg", "image/webp"].includes(image.file.type),
      )
    )
      return void toast.error("الصور المسموحة: PNG وJPEG وWebP");
    setSaving(true);
    try {
      const saved = await db.rpc(
        "uniform_save" as never,
        {
          _id: d.id,
          _rev: d.rev,
          _p: {
            school_id: ctx.schoolId,
            year_id: d.year_id,
            stage_id: d.stage_id,
            grade_ids: d.grade_ids,
            name: d.name,
            description: d.description,
            supplier_name: d.supplier_name,
            supplier_address: d.supplier_address,
            map_url: d.map_url,
          },
        } as never,
      );
      if (saved.error) throw saved.error;
      const uniformId = String(saved.data);
      const retained = new Set(editor.images.map((image) => image.file_id).filter(Boolean));
      for (const fileId of editor.originalRemote.filter((id) => !retained.has(id))) {
        const oldPath = list.data
          ?.find((u) => u.id === uniformId)
          ?.images.find((image) => image.file_id === fileId)?.path;
        if (oldPath) await db.storage.from("rikaz-files").remove([oldPath]);
        const removed = await db.rpc("uniform_file_delete" as never, { _file: fileId } as never);
        if (removed.error) throw removed.error;
      }
      const ids = new Map<string, string>();
      for (const image of editor.images) {
        if (image.file_id) {
          ids.set(image.key, image.file_id);
          continue;
        }
        if (!image.file) continue;
        const prepared = await db.rpc(
          "uniform_file_add" as never,
          {
            _uniform: uniformId,
            _name: image.file.name,
            _mime: image.file.type,
            _size: image.file.size,
          } as never,
        );
        if (prepared.error) throw prepared.error;
        const rec = (prepared.data as unknown as { id: string; storage_path: string }[])[0];
        if (!rec) throw new Error("تعذر تجهيز الصورة");
        const uploaded = await uploadObject(
          rec.storage_path,
          image.file,
          new AbortController().signal,
        );
        if (uploaded !== "ok") {
          await db.rpc("uniform_file_delete" as never, { _file: rec.id } as never);
          throw new Error("تعذر رفع الصورة؛ بيانات الزي الأساسية محفوظة ويمكنك إعادة المحاولة");
        }
        ids.set(image.key, rec.id);
      }
      const order = editor.images
        .map((image) => ids.get(image.key))
        .filter((id): id is string => !!id);
      const chosen = editor.primary ? ids.get(editor.primary) : null;
      const ordered = await db.rpc(
        "uniform_images_set" as never,
        {
          _uniform: uniformId,
          _order: order,
          _primary: chosen ?? order[0] ?? null,
        } as never,
      );
      if (ordered.error) throw ordered.error;
      toast.success(d.id ? "حُفظت بيانات الزي وصوره" : "حُفظ الزي كمسودة");
      setEditor(null);
      scope?.select(d.year_id);
      refresh();
    } catch (error) {
      toast.error(arabicError(error));
      refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="الزي المدرسي"
        desc="عرّف الزي المناسب لكل مرحلة وصفوف، ومكان الشراء والصور، ثم أتحه لأولياء الأمور."
        action={
          <Button
            disabled={!year}
            onClick={() =>
              year &&
              setEditor({
                draft: emptyDraft(year),
                images: [],
                primary: null,
                originalRemote: [],
              })
            }
          >
            <Plus className="size-4" />
            إضافة زي
          </Button>
        }
      />
      {!year ? (
        <EmptyState title="اختر عامًا دراسيًا متاحًا أولًا" />
      ) : list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState
          title="لا توجد أزياء لهذا العام"
          hint="ابدأ بإضافة زي وحدد المرحلة والصفوف ومكان الشراء والصور."
          action={
            <Button
              onClick={() =>
                setEditor({
                  draft: emptyDraft(year),
                  images: [],
                  primary: null,
                  originalRemote: [],
                })
              }
            >
              <Plus className="size-4" />
              إضافة زي
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((u) => {
            const primary =
              [...u.images]
                .sort((a, b) => a.position - b.position)
                .find((image) => image.is_primary) ?? u.images[0];
            return (
              <article key={u.id} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <div className="relative">
                  {primary ? (
                    <UniformImageView image={primary} className="h-48 w-full object-cover" />
                  ) : (
                    <div className="grid h-48 place-items-center bg-muted text-muted-foreground">
                      <Shirt className="size-12" />
                    </div>
                  )}
                  <span
                    className={`absolute right-3 top-3 rounded-full px-3 py-1 text-xs font-bold ${u.status === "published" ? "bg-primary text-primary-foreground" : "bg-background/95 text-foreground"}`}
                  >
                    {STATUS_LABEL[u.status]}
                  </span>
                </div>
                <div className="space-y-3 p-4">
                  <div>
                    <h2 className="text-lg font-bold">{u.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {u.grades.map((g) => g.name).join("، ")}
                    </p>
                  </div>
                  {u.supplier_name && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="size-3.5" />
                      {u.supplier_name}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button size="sm" variant="outline" onClick={() => openEdit(u)}>
                      <Pencil className="size-4" />
                      تعديل
                    </Button>
                    {u.status !== "published" ? (
                      <Button size="sm" onClick={() => void status(u, "published")}>
                        <Eye className="size-4" />
                        إتاحة
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => void status(u, "hidden")}>
                        <EyeOff className="size-4" />
                        إيقاف العرض
                      </Button>
                    )}
                    {u.status === "hidden" && (
                      <Button size="sm" variant="ghost" onClick={() => void status(u, "draft")}>
                        إلى مسودة
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Dialog
        open={!!editor}
        onOpenChange={(open) => {
          if (!open && !saving) setEditor(null);
        }}
      >
        <DialogContent dir="rtl" className="max-h-[94vh] w-[96vw] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editor?.draft.id ? "تعديل الزي المدرسي" : "إضافة زي مدرسي"}</DialogTitle>
            <DialogDescription>
              تُراجع المرحلة والصفوف وصلاحية المدرسة على الخادم عند الحفظ.
            </DialogDescription>
          </DialogHeader>
          {editor && (
            <UniformForm
              editor={editor}
              setEditor={setEditor}
              setDraft={setDraft}
              saving={saving}
              onSave={() => void save()}
              schoolId={ctx.schoolId}
              years={scope?.years ?? []}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UniformForm({
  editor,
  setEditor,
  setDraft,
  saving,
  onSave,
  schoolId,
  years,
}: {
  editor: Editor;
  setEditor: (value: Editor | null) => void;
  setDraft: (patch: Partial<Draft>) => void;
  saving: boolean;
  onSave: () => void;
  schoolId: string;
  years: { id: string; name: string }[];
}) {
  const d = editor.draft;
  const structure = useYearStructure(schoolId, d.year_id);
  const grades = gradesForStage(structure.data?.grades ?? [], d.stage_id);
  const setImages = (images: DraftImage[]) =>
    setEditor({
      ...editor,
      images,
      primary: primaryKey(images, editor.primary),
    });
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="uniform-name">اسم الزي *</Label>
          <Input
            id="uniform-name"
            value={d.name}
            onChange={(e) => setDraft({ name: e.target.value })}
            placeholder="مثال: الزي اليومي للبنين"
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="uniform-description">الوصف (اختياري)</Label>
          <Textarea
            id="uniform-description"
            value={d.description}
            onChange={(e) => setDraft({ description: e.target.value })}
            rows={3}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="uniform-year">العام الدراسي *</Label>
          <select
            id="uniform-year"
            className={selectCls()}
            value={d.year_id}
            onChange={(e) => setDraft({ year_id: e.target.value, stage_id: "", grade_ids: [] })}
          >
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {displayAcademicYear(year.name)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="uniform-stage">المرحلة *</Label>
          <select
            id="uniform-stage"
            className={selectCls()}
            value={d.stage_id}
            onChange={(e) => setDraft({ stage_id: e.target.value, grade_ids: [] })}
          >
            <option value="">اختر المرحلة</option>
            {structure.data?.stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="space-y-3 rounded-xl border p-4">
        <legend className="px-2 text-sm font-bold">الصفوف *</legend>
        {structure.isLoading ? (
          <LoadingState rows={2} />
        ) : !d.stage_id ? (
          <p className="text-sm text-muted-foreground">اختر المرحلة لعرض صفوفها المفعّلة.</p>
        ) : !grades.length ? (
          <p className="text-sm text-muted-foreground">
            لا توجد صفوف مفعّلة لهذه المرحلة في العام المختار.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {grades.map((grade) => (
              <label
                key={grade.id}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm"
              >
                <Checkbox
                  checked={d.grade_ids.includes(grade.id)}
                  onCheckedChange={(checked) =>
                    setDraft({
                      grade_ids: checked
                        ? [...d.grade_ids, grade.id]
                        : d.grade_ids.filter((id) => id !== grade.id),
                    })
                  }
                />
                {grade.name}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <div className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
        <h3 className="font-bold sm:col-span-2">مكان الشراء المعتمد</h3>
        <div className="space-y-2">
          <Label htmlFor="supplier-name">اسم المحل أو المورد</Label>
          <Input
            id="supplier-name"
            value={d.supplier_name}
            onChange={(e) => setDraft({ supplier_name: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="supplier-address">العنوان النصي</Label>
          <Input
            id="supplier-address"
            value={d.supplier_address}
            onChange={(e) => setDraft({ supplier_address: e.target.value })}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="map-url">رابط الموقع على الخريطة</Label>
          <Input
            id="map-url"
            dir="ltr"
            inputMode="url"
            value={d.map_url}
            onChange={(e) => setDraft({ map_url: e.target.value })}
            placeholder="https://maps.google.com/..."
          />
          {d.map_url.startsWith("https://") && (
            <a
              href={d.map_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-primary"
            >
              <MapPin className="size-4" />
              فتح الموقع
            </a>
          )}
        </div>
      </div>
      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold">صور الزي</h3>
            <p className="text-xs text-muted-foreground">
              PNG أو JPEG أو WebP، بحد أقصى 10 ميغابايت للصورة.
            </p>
          </div>
          <Label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium">
            <ImagePlus className="size-4" />
            إضافة صور
            <input
              aria-label="صور الزي"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="sr-only"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                const added = files.map((file, index): DraftImage => ({
                  key: `new-${crypto.randomUUID()}-${index}`,
                  name: file.name,
                  file,
                }));
                setImages([...editor.images, ...added]);
                e.target.value = "";
              }}
            />
          </Label>
        </div>
        {!!editor.images.length && (
          <div className="grid gap-3 sm:grid-cols-2">
            {editor.images.map((image, index) => (
              <div
                key={image.key}
                className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 rounded-xl border p-2"
              >
                <div className="relative">
                  {image.file ? (
                    <LocalImageView file={image.file} className="size-20 rounded-lg object-cover" />
                  ) : image.path ? (
                    <UniformImageView
                      image={{
                        file_id: image.key,
                        path: image.path,
                        name: image.name,
                        mime_type: "",
                        position: 0,
                        is_primary: editor.primary === image.key,
                      }}
                      className="size-20 rounded-lg object-cover"
                    />
                  ) : null}
                  {editor.primary === image.key && (
                    <Star
                      className="absolute right-1 top-1 size-5 fill-primary text-primary"
                      aria-label="الصورة الرئيسية"
                    />
                  )}
                </div>
                <div className="min-w-0 space-y-2">
                  <p className="truncate text-xs" title={image.name}>
                    {image.name}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      title="الصورة الرئيسية"
                      aria-label={`جعل ${image.name} رئيسية`}
                      onClick={() => setEditor({ ...editor, primary: image.key })}
                    >
                      <Star className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      disabled={index === 0}
                      aria-label="تقديم الصورة"
                      onClick={() => setImages(moveImage(editor.images, image.key, -1))}
                    >
                      <ArrowRight className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      disabled={index === editor.images.length - 1}
                      aria-label="تأخير الصورة"
                      onClick={() => setImages(moveImage(editor.images, image.key, 1))}
                    >
                      <ArrowLeft className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8 text-destructive"
                      aria-label={`حذف ${image.name}`}
                      onClick={() =>
                        setImages(editor.images.filter((item) => item.key !== image.key))
                      }
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" disabled={saving} onClick={() => setEditor(null)}>
          إلغاء
        </Button>
        <Button type="button" disabled={saving || structure.isLoading} onClick={onSave}>
          {saving ? "جارٍ الحفظ والرفع…" : d.id ? "حفظ التعديلات" : "حفظ كمسودة"}
        </Button>
      </div>
    </div>
  );
}
