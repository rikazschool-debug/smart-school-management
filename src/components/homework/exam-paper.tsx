import { useRef, useState } from "react";
import { useSchool } from "@/lib/session";
import { ExamSolve } from "./exam-solve";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Camera, Printer } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { brandHeaderHtml } from "@/lib/export-brand";
import {
  BUBBLE_SHEET,
  bubblePoint,
  enhanceSheet,
  findSheetCorners,
  readBubbles,
  type SheetAdjust,
  scoreChoices,
  sheetIdentity,
  type ExamQuestion,
} from "./exam-model";
import { useT, tr } from "@/i18n";
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
type Paper = {
  questions: ExamQuestion[];
  can_edit: boolean;
  can_grade: boolean;
  delivery: string;
  duration_minutes: number | null;
  forms: { id: string; questions: ExamQuestion[] }[];
  hidden?: boolean;
};
type Student = { id: string; name: string; number: string | null };
async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await db.rpc(fn, args);
  if (r.error) throw r.error;
  return r.data as T;
}
export function ExamPaper({ h }: { h: Row }) {
  const t = useT();
  const ctx = useSchool();
  const [formId, setFormId] = useState("A");
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["exam-paper", h["id"]],
    queryFn: () => call<Paper>("exam_get", { _hw: h["id"] }),
  });
  const [scanning, setScanning] = useState(false);
  const roster = useQuery({
    queryKey: ["exam-roster", h["id"]],
    enabled: !!h["isTeacher"],
    queryFn: async () => {
      const r = await db
        .from("homework_targets")
        .select("student_id,students(full_name,csmart_no)")
        .eq("homework_id", h["id"]);
      if (r.error) throw r.error;
      return ((r.data ?? []) as Row[]).map((r) => ({
        id: r["student_id"],
        name: r["students"]?.["full_name"] ?? "",
        number: r["students"]?.["csmart_no"] ?? null,
      }));
    },
  });
  const [student, setStudent] = useState("");
  const [printing, setPrinting] = useState(false);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const raw = q.data;
  if (!raw) return null;
  const selectedForm = raw.forms?.find((f) => f.id === formId);
  const p = { ...raw, questions: selectedForm?.questions ?? raw.questions };
  const omr =
    p.questions.length > 0 &&
    p.questions.every((x) => ["single", "truefalse"].includes(x.type)) &&
    p.questions.length <= 35;
  async function print(bubbles: boolean, asKey = false) {
    const w = window.open("", "_blank");
    if (!w) {
      toast.error(t("ws26.homework_exam_paper.1014"));
      return;
    }
    setPrinting(true);
    try {
      let sheet = "";
      const s = roster.data?.find((r) => r.id === student);
      if (asKey)
        sheet = await bubbleSheet(
          h["id"],
          {
            id: "key",
            name: t("ws26.homework_exam_paper.1015", { formId }),
            number: t("ws26.homework_exam_paper.1016"),
          },
          p?.questions ?? [],
          formId,
          "",
          (p?.questions ?? []).map((q) => q.correct[0] ?? -1),
        );
      else if (bubbles) {
        if (!s) throw new Error(t("ws26.homework_exam_paper.1017"));
        sheet = await bubbleSheet(
          h["id"],
          s,
          p?.questions ?? [],
          formId,
          [
            h["sections"]?.["grades"]?.["stages"]?.["name"],
            h["sections"]?.["grades"]?.["name"],
            h["sections"]?.["name"] &&
              t("ws26.homework_exam_paper.1018", { p0: h["sections"]["name"] }),
          ]
            .filter(Boolean)
            .join(" — "),
        );
      }
      w.document.write(
        t("ws26.homework_exam_paper.1019", {
          p0: esc(h["title"]),
          p1: brandHeaderHtml(),
          p2: esc(h["title"]),
          p3: esc(s?.name ?? ""),
          p4: esc(s ? (s.number ?? t("ws26.homework_id.217")) : ""),
          p5: esc(h["sections"]?.["grades"]?.["stages"]?.["name"] ?? ""),
          p6: esc(h["sections"]?.["grades"]?.["name"] ?? ""),
          p7: esc(h["sections"]?.["name"] ?? ""),
          p8: esc(h["courses"]?.["subjects"]?.["name"] ?? ""),
          p9: esc(formId),
          p10: esc(h["max_score"]),
          p11: esc(h["instructions"]),
          p12: (p?.questions ?? [])
            .map(
              (x, i) =>
                `<section><h3>${i + 1}. ${esc(x.prompt)} (${x.points})</h3>${["single", "multiple", "truefalse"].includes(x.type) ? `<ol type="A">${x.options.map((o) => `<li>${esc(o)}</li>`).join("")}</ol>` : "<p>........................................................................</p><p>........................................................................</p>"}</section>`,
            )
            .join(""),
          p13: sheet ? `<img class="sheet" src="${sheet}"/>` : "",
        }),
      );
      w.document.close();
      await w.document.fonts.ready;
      await Promise.all([...w.document.images].map((i) => i.decode().catch(() => undefined)));
      w.print();
    } catch (e) {
      w.close();
      toast.error(arabicError(e));
    } finally {
      setPrinting(false);
    }
  }
  if (!p.can_grade && raw.hidden)
    return (
      <section className="space-y-2 rounded-2xl border bg-card p-5">
        <h2 className="font-semibold">
          {p.delivery === "bubble"
            ? t("ws26.homework_exam_paper.1020")
            : t("ws26.homework_exam_paper.1021")}{" "}
          {t("ws26.homework_exam_paper.1022")}
        </h2>
        <ol className="list-decimal space-y-1 ps-5 text-sm text-muted-foreground">
          <li>{t("ws26.homework_exam_paper.1023")}</li>
          {p.delivery === "bubble" && <li>{t("ws26.homework_exam_paper.1024")}</li>}
          <li>{t("ws26.homework_exam_paper.1025")}</li>
          <li>{t("ws26.homework_exam_paper.1026")}</li>
        </ol>
        <p className="text-xs text-muted-foreground">{t("ws26.homework_exam_paper.1027")}</p>
      </section>
    );
  const viewer = !p.can_grade && ctx?.role === "student";
  return (
    <section className="space-y-4 border-y py-5">
      {!viewer && (
        <select
          aria-label={t("ws26.homework_exam_paper.1028")}
          className={selectCls("w-auto")}
          value={formId}
          onChange={(e) => {
            setFormId(e.target.value);
            setScanning(false);
          }}
        >
          {(raw.forms?.length ? raw.forms : [{ id: "A" }]).map((f) => (
            <option key={f.id} value={f.id}>
              {t("ws26.homework_exam_paper.1029")} {f.id}
            </option>
          ))}
        </select>
      )}
      {h["isTeacher"] && (
        <div className="space-y-1">
          <label className="text-sm text-muted-foreground">
            {t("ws26.homework_exam_paper.1030")}
          </label>
          <select
            aria-label={t("ws26.homework_exam_paper.1031")}
            className={selectCls("w-full sm:w-80")}
            value={student}
            disabled={roster.isLoading || !!roster.error || !roster.data?.length}
            onChange={(e) => setStudent(e.target.value)}
          >
            <option value="">{t("ws26.homework_exam_paper.1032")}</option>
            {roster.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} — C-Smart: {r.number ?? t("ws26.homework_id.217")}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {viewer ? t("ws26.homework_exam_paper.1033") : t("ws26.homework_exam_paper.1034")}
        </h2>
        <div className="flex flex-wrap gap-2">
          {p.can_edit && (
            <Button variant="outline" size="sm" asChild>
              <Link to="/app/homework/new" search={{ edit: h["id"], kind: "test" }}>
                {t("ws26.homework_exam_paper.1035")}
              </Link>
            </Button>
          )}
          {!!p.questions.length && !viewer && (
            <Button
              variant="outline"
              size="sm"
              disabled={printing}
              onClick={() => void print(false)}
            >
              <Printer className="size-4" />
              {t("ws26.homework_exam_paper.1036")}
            </Button>
          )}
        </div>
      </div>
      {viewer ? null : !p.questions.length ? (
        <EmptyState title={t("ws26.homework_exam_paper.1037")} />
      ) : (
        <ol className="space-y-4">
          {p.questions.map((x, i) => (
            <li key={i} className="border-b pb-3">
              <p className="text-sm font-semibold">
                {i + 1}. {x.prompt} <span className="text-muted-foreground">({x.points})</span>
              </p>
              {x.options.map((o, j) => (
                <p key={j} className="mt-1 text-sm text-muted-foreground">
                  {String.fromCharCode(65 + j)}. {o}
                </p>
              ))}
            </li>
          ))}
        </ol>
      )}
      {!p.can_grade && ctx?.role === "student" && p.delivery === "online" && (
        <ExamSolve h={h} forms={raw.forms ?? []} />
      )}
      {p.can_grade && omr && p.delivery === "bubble" && (
        <div className="space-y-3 border-t pt-4">
          <h3 className="text-sm font-semibold">{t("ws26.homework_exam_paper.1038")}</h3>
          <div className="rounded-xl border bg-muted/40 p-3 text-sm">
            <p className="font-semibold">
              {t("ws26.homework_exam_paper.1039")} {formId}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("ws26.homework_exam_paper.1040")}{" "}
              {h["status"] === "draft"
                ? t("ws26.homework_exam_paper.1041")
                : t("ws26.homework_exam_paper.1042")}
            </p>
            <p className="mt-2 font-mono" dir="ltr">
              {p.questions
                .map(
                  (q, i) =>
                    `${i + 1}:${q.correct.length ? q.correct.map((c) => String.fromCharCode(65 + c)).join("/") : "—"}`,
                )
                .join("   ")}
            </p>
            <Button
              className="mt-2"
              size="sm"
              variant="outline"
              disabled={printing}
              onClick={() => void print(true, true)}
            >
              <Printer className="size-4" />
              {t("ws26.homework_exam_paper.1043")}
            </Button>
          </div>
          {roster.isLoading ? (
            <LoadingState />
          ) : roster.error ? (
            <ErrorState message={arabicError(roster.error)} onRetry={() => roster.refetch()} />
          ) : !roster.data?.length ? (
            <EmptyState
              title={
                h["status"] === "draft"
                  ? t("ws26.homework_exam_paper.1044")
                  : t("ws26.homework_exam_paper.1045")
              }
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!student || printing}
              onClick={() => void print(true)}
            >
              <Printer className="size-4" />
              {t("ws26.homework_exam_paper.1046")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={roster.isLoading || !!roster.error || !roster.data?.length}
              onClick={() => setScanning(!scanning)}
            >
              <Camera className="size-4" />
              {t("ws26.homework_exam_paper.1047")}
            </Button>
          </div>
          {scanning && (
            <PhotoReview
              key={formId}
              formId={formId}
              h={h}
              questions={p.questions}
              roster={roster.data ?? []}
              onSaved={() => {
                void qc.invalidateQueries({ queryKey: ["hw-subs", h["id"]] });
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}
async function bubbleSheet(
  hw: string,
  student: Student,
  questions: ExamQuestion[],
  form: string,
  place: string,
  key?: number[],
) {
  const { default: QR } = await import("qrcode");
  const t = BUBBLE_SHEET;
  const c = document.createElement("canvas");
  c.width = t.width;
  c.height = t.height;
  const x = c.getContext("2d");
  if (!x) throw new Error(tr("ws26.homework_exam_paper.1048"));
  x.fillStyle = "white";
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "black";
  x.font = "26px Cairo";
  x.textAlign = "right";
  x.fillText(student.name, 900, 70);
  x.font = "22px Cairo";
  x.direction = "rtl";
  const lbl = tr("ws26.homework_exam_paper.1049");
  x.fillText(lbl, 900, 110);
  x.direction = "ltr";
  x.textAlign = "right";
  x.fillText(student.number ?? tr("ws26.homework_id.217"), 890 - x.measureText(lbl).width, 110);
  x.direction = "rtl";
  if (place) x.fillText(place, 900, 142);
  x.fillText(tr("ws26.homework_exam_paper.1050"), 900, 175);
  const qr = await QR.toDataURL(JSON.stringify({ v: 1, hw, student: student.id, form }), {
    width: 200,
    margin: 2,
  });
  const im = new Image();
  im.src = qr;
  await im.decode();
  x.drawImage(im, 70, 30, 200, 200);
  for (const px of [t.left, t.right])
    for (const py of [t.top, t.bottom]) x.fillRect(px - 15, py - 15, 30, 30);
  x.textAlign = "center";
  x.font = "16px sans-serif";
  questions.forEach((q, i) => {
    const y = t.firstY + i * t.stepY;
    x.fillText(String(i + 1), 170, y + 5);
    q.options.forEach((_, j) => {
      const px = t.firstX + j * t.stepX;
      x.beginPath();
      x.arc(px, y, t.radius, 0, Math.PI * 2);
      if (key?.[i] === j) x.fill();
      else x.stroke();
      x.fillText(String.fromCharCode(65 + j), px + 22, y + 5);
    });
  });
  return c.toDataURL("image/png");
}
function PhotoReview({
  h,
  questions,
  roster,
  onSaved,
  formId,
}: {
  formId: string;
  h: Row;
  questions: ExamQuestion[];
  roster: Student[];
  onSaved: () => void;
}) {
  const t = useT();
  const [student, setStudent] = useState<string | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [client, setClient] = useState(() => crypto.randomUUID());
  const src = useRef<HTMLCanvasElement | null>(null);
  const [adj, setAdj] = useState<SheetAdjust & { rot: number }>({
    auto: true,
    brightness: 0,
    contrast: 20,
    rot: 0,
  });
  const [problem, setProblem] = useState("");
  async function load(file: File) {
    setClient(crypto.randomUUID());
    const bitmap = await createImageBitmap(file);
    const c = document.createElement("canvas");
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    c.width = Math.round(bitmap.width * scale);
    c.height = Math.round(bitmap.height * scale);
    c.getContext("2d")?.drawImage(bitmap, 0, 0, c.width, c.height);
    bitmap.close();
    src.current = c;
    await read(adj);
  }
  async function read(a: SheetAdjust & { rot: number }) {
    const o = src.current;
    if (!o) return;
    setBusy(true);
    setConfirmed(false);
    setStudent(null);
    setAnswers([]);
    setProblem("");
    // Try the chosen rotation first, then the other three, so a sideways or upside-down photo still reads.
    let last: unknown = null;
    for (const k of [0, 90, 180, 270]) {
      const rot = (a.rot + k) % 360;
      try {
        await readAt({ ...a, rot });
        if (k) setAdj((v) => ({ ...v, rot }));
        last = null;
        break;
      } catch (e) {
        last = last ?? e;
      }
    }
    if (last) {
      const m = arabicError(last);
      setProblem(m);
      toast.error(m);
    }
    setBusy(false);
  }
  async function readAt(a: SheetAdjust & { rot: number }) {
    const o = src.current;
    if (!o) return;
    {
      const turn = a.rot % 180 !== 0;
      const canvas = document.createElement("canvas");
      canvas.width = turn ? o.height : o.width;
      canvas.height = turn ? o.width : o.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error(t("ws26.homework_exam_paper.1051"));
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((a.rot * Math.PI) / 180);
      ctx.drawImage(o, -o.width / 2, -o.height / 2);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      let text = "";
      try {
        text = reader.decodeFromCanvas(canvas).getText();
      } catch {
        /* retry on the cleaned image */
      }
      const data = enhanceSheet(ctx.getImageData(0, 0, canvas.width, canvas.height), a);
      ctx.putImageData(data, 0, 0);
      if (!text) {
        try {
          text = reader.decodeFromCanvas(canvas).getText();
        } catch {
          setImage(canvas.toDataURL("image/jpeg", 0.85));
          throw new Error(t("ws26.homework_exam_paper.1052"));
        }
      }
      const id = sheetIdentity(text, h["id"], roster, formId);
      if (!id) {
        setImage(canvas.toDataURL("image/jpeg", 0.85));
        throw new Error(t("ws26.homework_exam_paper.1053"));
      }
      let corners;
      try {
        corners = findSheetCorners(data);
      } catch (e) {
        setImage(canvas.toDataURL("image/jpeg", 0.85));
        throw e;
      }
      const read = readBubbles(data, corners, questions);
      // Mark what was read on the preview: green = one clear mark, red = unclear/double/blank.
      const r = Math.max(
        6,
        ((corners[1]!.x - corners[0]!.x) / (BUBBLE_SHEET.right - BUBBLE_SHEET.left)) * 12,
      );
      ctx.lineWidth = Math.max(2, r / 3);
      for (const c of corners) {
        ctx.strokeStyle = "#2563eb";
        ctx.strokeRect(c.x - r * 1.5, c.y - r * 1.5, r * 3, r * 3);
      }
      questions.forEach((q, qi) => {
        const v = read[qi];
        if (v != null) {
          const pt = bubblePoint(corners, qi, v);
          ctx.strokeStyle = "#16a34a";
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = "#dc2626";
          const a0 = bubblePoint(corners, qi, 0),
            a1 = bubblePoint(corners, qi, Math.max(0, q.options.length - 1));
          ctx.strokeRect(a0.x - r * 1.4, a0.y - r * 1.2, a1.x - a0.x + r * 2.8, r * 2.4);
        }
      });
      setImage(canvas.toDataURL("image/jpeg", 0.85));
      setAnswers(read);
      setStudent(id);
    }
  }
  function apply(n: Partial<SheetAdjust & { rot: number }>) {
    const a = { ...adj, ...n };
    setAdj(a);
    void read(a);
  }
  const score = scoreChoices(
    questions,
    answers.map((a) => (a === -1 ? null : a)),
  );
  const unresolved = answers.filter((a) => a === null).length;
  const person = roster.find((r) => r.id === student);
  return (
    <div className="space-y-4 border-t pt-4">
      <Label htmlFor="exam-photo">{t("ws26.homework_exam_paper.1054")}</Label>
      <p className="text-xs text-muted-foreground">{t("ws26.homework_exam_paper.1055")}</p>
      <Input
        id="exam-photo"
        type="file"
        accept="image/*"
        capture="environment"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f).catch((er) => toast.error(arabicError(er)));
        }}
      />
      {src.current && (
        <div className="space-y-3 rounded-xl border p-3">
          <p className="text-sm font-semibold">{t("ws26.homework_exam_paper.1056")}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => apply({ rot: (adj.rot + 270) % 360 })}
            >
              {t("ws26.homework_exam_paper.1057")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => apply({ rot: (adj.rot + 90) % 360 })}
            >
              {t("ws26.homework_exam_paper.1058")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => apply({ rot: (adj.rot + 180) % 360 })}
            >
              {t("ws26.homework_exam_paper.1059")}
            </Button>
            <Button
              size="sm"
              variant={adj.auto ? "default" : "outline"}
              disabled={busy}
              onClick={() => apply({ auto: !adj.auto })}
            >
              {t("ws26.homework_exam_paper.1060")}{" "}
              {adj.auto ? t("ws26.homework_exam_paper.1061") : t("ws26.homework_exam_paper.1062")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => apply({ auto: true, brightness: 0, contrast: 20, rot: 0 })}
            >
              {t("ws26.homework_exam_paper.1063")}
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              {t("ws26.homework_exam_paper.1064")}
              {adj.brightness})
              <input
                aria-label={t("ws26.homework_exam_paper.1065")}
                type="range"
                min={-60}
                max={60}
                step={5}
                value={adj.brightness}
                disabled={busy}
                className="w-full"
                onChange={(e) => setAdj({ ...adj, brightness: Number(e.target.value) })}
                onPointerUp={() => void read(adj)}
                onKeyUp={() => void read(adj)}
              />
            </label>
            <label className="text-sm">
              {t("ws26.homework_exam_paper.1066")}
              {adj.contrast})
              <input
                aria-label={t("ws26.homework_exam_paper.1067")}
                type="range"
                min={-40}
                max={90}
                step={5}
                value={adj.contrast}
                disabled={busy}
                className="w-full"
                onChange={(e) => setAdj({ ...adj, contrast: Number(e.target.value) })}
                onPointerUp={() => void read(adj)}
                onKeyUp={() => void read(adj)}
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">{t("ws26.homework_exam_paper.1068")}</p>
        </div>
      )}
      {busy && <LoadingState />}
      {problem && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {problem}
        </p>
      )}
      {image && (
        <img
          src={image}
          alt={t("ws26.homework_exam_paper.1069")}
          className="max-h-[32rem] w-full rounded-lg border object-contain"
        />
      )}
      {person && (
        <>
          <p className="font-semibold">
            {person.name} — {person.number ?? t("ws26.homework_exam_paper.1070")}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {questions.map((q, i) => (
              <label key={i} className="flex items-center gap-2 text-sm">
                <span className="w-16 shrink-0">
                  {t("ws26.homework_exam_paper.1071")} {i + 1}
                  <small className="block text-primary">
                    {t("ws26.homework_exam_paper.1072")}{" "}
                    {String.fromCharCode(65 + (q.correct[0] ?? 0))}
                  </small>
                </span>
                <select
                  aria-label={t("ws26.homework_exam_paper.1073", { p0: i + 1 })}
                  className={selectCls("w-full")}
                  value={answers[i] ?? ""}
                  onChange={(e) => {
                    setConfirmed(false);
                    setAnswers(
                      answers.map((a, j) =>
                        j === i ? (e.target.value === "" ? null : Number(e.target.value)) : a,
                      ),
                    );
                  }}
                >
                  <option value="">{t("ws26.homework_exam_paper.1074")}</option>
                  <option value="-1">{t("ws26.homework_exam_paper.1075")}</option>
                  {q.options.map((o, j) => (
                    <option key={j} value={j}>
                      {String.fromCharCode(65 + j)} — {o}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="font-semibold">
            {t("ws26.homework_exam_paper.1076")} {score} / {h["max_score"]}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            {t("ws26.homework_exam_paper.1077")}
          </label>
          {unresolved > 0 && (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {unresolved} {t("ws26.homework_exam_paper.1078")}
            </p>
          )}
          <Button
            disabled={
              !confirmed ||
              busy ||
              unresolved > 0 ||
              !["published", "closed"].includes(h["status"]) ||
              !h["submission_types"]?.includes("paper")
            }
            onClick={async () => {
              if (!student) return;
              setBusy(true);
              try {
                await call<string>("exam_paper_grade", {
                  _hw: h["id"],
                  _student: student,
                  _form: formId,
                  _answers: answers.map((a) => (a === null ? null : a === -1 ? [] : [a])),
                  _client: client,
                });
                toast.success(t("ws26.homework_exam_paper.1079"));
                setConfirmed(false);
                onSaved();
              } catch (e) {
                toast.error(arabicError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("ws26.homework_exam_paper.1080")}
          </Button>
        </>
      )}
    </div>
  );
}
