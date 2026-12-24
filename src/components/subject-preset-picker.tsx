import { useEffect, useState } from "react";
import { SUBJECT_PRESETS, subjectPresets, subjectPresetsFor } from "@/lib/subject-presets";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { Label } from "@/components/ui/label";

/** Course name choices for the chosen stage/grade. `stageName`/`gradeName` are the school's own names when the
 * stage/grade values are IDs from the school-year structure; without them the values are preset keys. */
export function SubjectNameSelect({
  value,
  values,
  set,
  stageName,
  gradeName,
}: {
  value: unknown;
  values: Record<string, unknown>;
  set: (patch: Record<string, unknown>) => void;
  stageName?: string | undefined;
  gradeName?: string | undefined;
}) {
  const stage = String(values["_subjectStage"] ?? "");
  const grade = String(values["_subjectGrade"] ?? "");
  const names =
    stageName !== undefined
      ? subjectPresetsFor(stageName, gradeName ?? "")
      : subjectPresets(stage, grade);
  const current = String(value ?? "");
  if (stage && grade && !names.length)
    return (
      <Input
        id="name"
        value={current}
        maxLength={150}
        onChange={(e) => set({ name: e.target.value })}
      />
    );
  return (
    <select
      id="name"
      className={selectCls("w-full")}
      value={current}
      disabled={!stage || !grade}
      onChange={(e) => set({ name: e.target.value })}
    >
      <option value="">
        {!stage ? "اختر المرحلة أولًا" : !grade ? "اختر الصف أولًا" : "اختر المقرر"}
      </option>
      {current && !names.includes(current) && <option value={current}>{current}</option>}
      {names.map((name) => (
        <option key={name} value={name}>
          {name}
        </option>
      ))}
    </select>
  );
}

export function SubjectPresetPicker({ onSelect }: { onSelect: (name: string) => void }) {
  const [stage, setStage] = useState("");
  const [grade, setGrade] = useState("");
  const [subject, setSubject] = useState("");
  const grades = Object.keys(SUBJECT_PRESETS[stage] ?? {});
  return (
    <section className="space-y-3 border-b pb-4">
      <h3 className="font-semibold">المقررات حسب المرحلة والصف</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="preset-stage">المرحلة</Label>
          <select
            id="preset-stage"
            className={selectCls("w-full")}
            value={stage}
            onChange={(e) => {
              setStage(e.target.value);
              setGrade("");
              setSubject("");
              onSelect("");
            }}
          >
            <option value="">اختر المرحلة</option>
            {Object.keys(SUBJECT_PRESETS).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="preset-grade">الصف / المستوى</Label>
          <select
            id="preset-grade"
            className={selectCls("w-full")}
            value={grade}
            disabled={!stage}
            onChange={(e) => {
              setGrade(e.target.value);
              setSubject("");
              onSelect("");
            }}
          >
            <option value="">اختر الصف / المستوى</option>
            {grades.map((g) => (
              <option key={g} value={g}>
                {stage === "رياض الأطفال"
                  ? ({ KG1: "مستوى أول", KG2: "مستوى ثاني", KG3: "مستوى ثالث" }[g] ?? g)
                  : g}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="preset-subject">المقرر الجاهز</Label>
          <select
            id="preset-subject"
            className={selectCls("w-full")}
            value={subject}
            disabled={!grade}
            onChange={(e) => {
              setSubject(e.target.value);
              if (e.target.value) onSelect(e.target.value);
            }}
          >
            <option value="">اختر المقرر</option>
            {subjectPresets(stage, grade).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
}
type Opt = { id: string; name: string };
/** Stage/grade select fed by the open school-year structure: one stage is chosen automatically, and a value that is no
 * longer offered (school, year or stage switched) is cleared together with the choices that depend on it. */
export function StructureSelect({
  id,
  options,
  value,
  set,
  field,
  clears,
  auto = false,
  placeholder,
}: {
  id: string;
  options: Opt[];
  value: unknown;
  set: (patch: Record<string, unknown>) => void;
  field: string;
  clears: string[];
  auto?: boolean;
  placeholder: string;
}) {
  const current = String(value ?? "");
  const valid = options.some((o) => o.id === current);
  const only = auto && options.length === 1 ? options[0]!.id : "";
  const reset = Object.fromEntries(clears.map((k) => [k, ""]));
  useEffect(() => {
    if (current && !valid) set({ [field]: "", ...reset });
    else if (!current && only) set({ [field]: only });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, valid, only]);
  return (
    <select
      id={id}
      className={selectCls("w-full")}
      value={valid ? current : ""}
      disabled={!options.length}
      onChange={(e) => set({ [field]: e.target.value, ...reset })}
    >
      <option value="">{options.length ? placeholder : "لا توجد خيارات مهيّأة لهذا العام"}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}
