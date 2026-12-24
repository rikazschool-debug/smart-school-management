import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { blankQuestion, type ExamQuestion } from "./exam-model";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/ws26";

const types = lz(() => ({
  single: tr("ws26.homework_question_fields.1192"),
  truefalse: tr("ws26.homework_question_fields.1193"),
  short: tr("ws26.homework_question_fields.1194"),
  essay: tr("ws26.homework_question_fields.1195"),
}));
export function QuestionFields({
  questions,
  onChange,
  bubble = false,
}: {
  questions: ExamQuestion[];
  onChange: (q: ExamQuestion[]) => void;
  bubble?: boolean;
}) {
  const t = useT();
  const update = (i: number, patch: Partial<ExamQuestion>) =>
    onChange(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i: number, delta: number) => {
    const copy = [...questions];
    const a = copy[i],
      b = copy[i + delta];
    if (!a || !b) return;
    copy[i] = b;
    copy[i + delta] = a;
    onChange(copy);
  };
  return (
    <div className="space-y-5">
      {questions.map((q, i) => (
        <section key={i} className="space-y-3 border-b pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="me-auto font-semibold">
              {t("ws26.homework_exam_paper.1071")} {i + 1}
            </h3>
            <select
              aria-label={t("ws26.homework_question_fields.1196", {
                p0: i + 1,
              })}
              className={selectCls("w-auto")}
              value={q.type}
              onChange={(e) =>
                update(i, {
                  type: e.target.value,
                  options:
                    e.target.value === "truefalse"
                      ? [
                          t("ws26.homework_question_fields.1197"),
                          t("ws26.homework_question_fields.1198"),
                        ]
                      : ["", "", "", ""],
                  correct: [0],
                  answer: "",
                })
              }
            >
              {Object.entries(types)
                .filter(([k]) => !bubble || ["single", "truefalse"].includes(k))
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
            </select>
            <Input
              className="w-24"
              aria-label={t("ws26.homework_question_fields.1199", {
                p0: i + 1,
              })}
              type="number"
              min={0.5}
              step={0.5}
              value={q.points}
              onChange={(e) => update(i, { points: Number(e.target.value) })}
            />
            <Button
              size="icon"
              variant="ghost"
              title={t("ws26.homework_question_fields.1200")}
              aria-label={t("ws26.homework_question_fields.1201", {
                p0: i + 1,
              })}
              disabled={i === 0}
              onClick={() => move(i, -1)}
            >
              <ArrowUp />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              title={t("ws26.homework_question_fields.1202")}
              aria-label={t("ws26.homework_question_fields.1203", {
                p0: i + 1,
              })}
              disabled={i === questions.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              title={t("ws26.homework_question_fields.1204")}
              aria-label={t("ws26.homework_question_fields.1205", {
                p0: i + 1,
              })}
              onClick={() => onChange(questions.filter((_, j) => i !== j))}
            >
              <Trash2 />
            </Button>
          </div>
          <Textarea
            aria-label={t("ws26.homework_question_fields.1206", { p0: i + 1 })}
            placeholder={t("ws26.homework_question_fields.1207")}
            value={q.prompt}
            onChange={(e) => update(i, { prompt: e.target.value })}
          />
          {["single", "truefalse", "multiple"].includes(q.type) ? (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-xs text-muted-foreground">
                {t("ws26.homework_question_fields.1208")}
                {q.type === "multiple" ? t("ws26.homework_question_fields.1209") : ""}
              </legend>
              {!q.correct.length && (
                <p role="alert" className="text-xs font-semibold text-destructive">
                  {t("ws26.homework_question_fields.1210")}
                </p>
              )}
              {q.options.map((o, j) => (
                <div
                  key={j}
                  className={`flex items-center gap-2 rounded-lg p-1 ${q.correct.includes(j) ? "bg-primary/10 ring-1 ring-primary" : ""}`}
                >
                  <span className="w-6 shrink-0 text-center text-sm font-semibold">
                    {String.fromCharCode(65 + j)}
                  </span>
                  <label
                    className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs ${q.correct.includes(j) ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    <input
                      type={q.type === "multiple" ? "checkbox" : "radio"}
                      className="size-4"
                      name={`key-${i}`}
                      aria-label={t("ws26.homework_question_fields.1211", {
                        p0: i + 1,
                        p1: j + 1,
                      })}
                      checked={q.correct.includes(j)}
                      onChange={() =>
                        update(i, {
                          correct:
                            q.type === "multiple"
                              ? q.correct.includes(j)
                                ? q.correct.filter((k) => k !== j)
                                : [...q.correct, j].sort((x, y) => x - y)
                              : [j],
                        })
                      }
                    />
                    {t("ws26.homework_question_fields.1212")}
                  </label>
                  <Input
                    aria-label={t("ws26.homework_question_fields.1213", {
                      p0: j + 1,
                      p1: i + 1,
                    })}
                    value={o}
                    disabled={q.type === "truefalse"}
                    onChange={(e) =>
                      update(i, {
                        options: q.options.map((x, k) => (k === j ? e.target.value : x)),
                      })
                    }
                  />
                  {q.type !== "truefalse" && q.options.length > 2 && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t("ws26.homework_question_fields.1214", {
                        p0: j + 1,
                        p1: i + 1,
                      })}
                      onClick={() =>
                        update(i, {
                          options: q.options.filter((_, k) => k !== j),
                          correct: q.correct.filter((k) => k !== j).map((k) => (k > j ? k - 1 : k)),
                        })
                      }
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              ))}
              {q.type !== "truefalse" && q.options.length < 6 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => update(i, { options: [...q.options, ""] })}
                >
                  <Plus />
                  {t("ws26.homework_question_fields.1215")}
                </Button>
              )}
            </fieldset>
          ) : (
            <Textarea
              aria-label={t("ws26.homework_question_fields.1216", {
                p0: i + 1,
              })}
              placeholder={t("ws26.homework_question_fields.1217")}
              value={q.answer}
              onChange={(e) => update(i, { answer: e.target.value, options: [], correct: [] })}
            />
          )}
        </section>
      ))}
      <Button variant="outline" onClick={() => onChange([...questions, blankQuestion()])}>
        <Plus />
        {t("ws26.homework_question_fields.1218")}
      </Button>
    </div>
  );
}
