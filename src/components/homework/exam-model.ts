import { tr } from "@/i18n";
import { lz } from "@/i18n/ws26";
export const QUESTION_TYPES: Record<string, string> = lz(() => ({
  single: tr("ws26.homework_question_fields.1192"),
  multiple: tr("ws26.homework_exam_model.1219"),
  truefalse: tr("ws26.homework_exam_model.1220"),
  short: tr("ws26.homework_question_fields.1194"),
  essay: tr("ws26.homework_question_fields.1195"),
  fill: tr("ws26.homework_exam_model.1221"),
  match: tr("ws26.homework_exam_model.1222"),
  numeric: tr("ws26.homework_exam_model.1223"),
  order: tr("ws26.homework_exam_model.1224"),
}));
export type ExamQuestion = {
  type: string;
  prompt: string;
  points: number;
  options: string[];
  correct: number[];
  answer: string;
};
export const blankQuestion = (): ExamQuestion => ({
  type: "single",
  prompt: "",
  points: 1,
  options: ["", "", "", ""],
  correct: [0],
  answer: "",
});
export const EXAM_DELIVERY = lz(() => ({
  online: tr("ws26.homework_exam_model.1225"),
  paper: tr("ws26.homework_exam_paper.1021"),
  bubble: tr("ws26.homework_exam_paper.1020"),
}));
export type ExamDelivery = keyof typeof EXAM_DELIVERY;
export type ExamForm = { id: string; questions: ExamQuestion[] };
export function validateQuestions(
  questions: ExamQuestion[],
  delivery: ExamDelivery,
): string | null {
  if (!questions.length) return tr("ws26.homework_exam_model.1226");
  if (delivery === "bubble" && questions.length > 35) return tr("ws26.homework_exam_model.1227");
  for (const [i, q] of questions.entries()) {
    if (!q.prompt.trim() || !Number.isFinite(q.points) || q.points <= 0)
      return tr("ws26.homework_exam_model.1228", { p0: i + 1 });
    if (delivery === "bubble" && !["single", "truefalse"].includes(q.type))
      return tr("ws26.homework_exam_model.1229");
    if (["single", "multiple", "truefalse"].includes(q.type)) {
      if (q.options.length < 2 || q.options.length > 6 || q.options.some((o) => !o.trim()))
        return tr("ws26.homework_exam_model.1230", { p0: i + 1 });
      if (
        !q.correct.length ||
        new Set(q.correct).size !== q.correct.length ||
        q.correct.some((n) => !Number.isInteger(n) || n < 0 || n >= q.options.length) ||
        (q.type !== "multiple" && q.correct.length !== 1)
      )
        return tr("ws26.homework_exam_model.1231", { p0: i + 1 });
    } else if (!q.answer.trim()) return tr("ws26.homework_exam_model.1232", { p0: i + 1 });
  }
  return null;
}
export function rotateForm(questions: ExamQuestion[], shift: number): ExamQuestion[] {
  return questions.map((_, i) => {
    const q = questions[(i + shift) % questions.length];
    if (!q) return blankQuestion();
    if (!["single", "multiple"].includes(q.type))
      return { ...q, options: [...q.options], correct: [...q.correct] };
    return {
      ...q,
      options: q.options.map((_, j) => q.options[(j + shift) % q.options.length] ?? ""),
      correct: q.correct.map(
        (j) => (j - (shift % q.options.length) + q.options.length) % q.options.length,
      ),
    };
  });
}
export function scoreChoices(questions: ExamQuestion[], answers: (number | null)[]) {
  return questions.reduce(
    (total, q, i) =>
      total +
      (answers[i] !== null &&
      answers[i] !== undefined &&
      q.correct.length === 1 &&
      q.correct[0] === answers[i]
        ? q.points
        : 0),
    0,
  );
}
export function sheetIdentity(text: string, hw: string, roster: { id: string }[], form?: string) {
  try {
    const p = JSON.parse(text);
    return p.v === 1 &&
      p.hw === hw &&
      (!form || p.form === form) &&
      typeof p.student === "string" &&
      roster.some((r) => r.id === p.student)
      ? (p.student as string)
      : null;
  } catch {
    return null;
  }
}
export const BUBBLE_SHEET = {
  width: 1000,
  height: 1400,
  left: 70,
  right: 930,
  top: 320,
  bottom: 1300,
  firstX: 270,
  stepX: 110,
  firstY: 380,
  stepY: 25,
  radius: 8,
};
export type Point = { x: number; y: number };
/** Dark, disconnected square fiducials surrounding the answer area; QR/header are outside it. */
export function findSheetCorners(image: ImageData): Point[] {
  const { width: w, height: h, data } = image;
  const mask = new Uint8Array(w * h);
  const seen = new Uint8Array(w * h);
  const squares: Point[] = [];
  for (let i = 0; i < mask.length; i++)
    mask[i] =
      (data[i * 4] ?? 255) + (data[i * 4 + 1] ?? 255) + (data[i * 4 + 2] ?? 255) < 270 ? 1 : 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    const stack = [i];
    seen[i] = 1;
    let count = 0,
      minX = w,
      maxX = 0,
      minY = h,
      maxY = 0;
    while (stack.length) {
      const p = stack.pop();
      if (p === undefined) break;
      const x = p % w,
        y = Math.floor(p / w);
      count++;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (const n of [
        x > 0 ? p - 1 : -1,
        x < w - 1 ? p + 1 : -1,
        y > 0 ? p - w : -1,
        y < h - 1 ? p + w : -1,
      ])
        if (n >= 0 && mask[n] && !seen[n]) {
          seen[n] = 1;
          stack.push(n);
        }
    }
    const bw = maxX - minX + 1,
      bh = maxY - minY + 1;
    if (
      bw >= w * 0.014 &&
      bh >= h * 0.009 &&
      bw < w * 0.09 &&
      bh < h * 0.09 &&
      bw / bh > 0.65 &&
      bw / bh < 1.5 &&
      count / (bw * bh) > 0.8
    )
      squares.push({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 });
  }
  // Only fiducials in the lower answer area (the topmost quarter holds identity/QR).
  const candidates = squares.filter((p) => p.y > h * 0.2);
  if (candidates.length !== 4) throw new Error(tr("ws26.homework_exam_model.1233"));
  const sorted = candidates.sort((a, b) => a.y - b.y);
  const top = sorted.slice(0, 2).sort((a, b) => a.x - b.x);
  const bottom = sorted.slice(2).sort((a, b) => a.x - b.x);
  return [...top, ...bottom];
}
/** Image position of bubble j of question i, interpolated from the four sheet markers. */
export function bubblePoint(corners: Point[], i: number, j: number): Point {
  const [tl, trc, bl, br] = corners;
  if (!tl || !trc || !bl || !br) throw new Error(tr("ws26.homework_exam_model.1234"));
  const t = BUBBLE_SHEET;
  const u = (t.firstX + j * t.stepX - t.left) / (t.right - t.left),
    v = (t.firstY + i * t.stepY - t.top) / (t.bottom - t.top);
  return {
    x: tl.x * (1 - u) * (1 - v) + trc.x * u * (1 - v) + bl.x * (1 - u) * v + br.x * u * v,
    y: tl.y * (1 - u) * (1 - v) + trc.y * u * (1 - v) + bl.y * (1 - u) * v + br.y * u * v,
  };
}
export type SheetAdjust = {
  auto: boolean;
  brightness: number;
  contrast: number;
};
/** In-place clean-up of a photographed sheet: grayscale, optional auto-levels (0.2nd–98th percentile; ink covers little of a sheet), then brightness (-100..100) and contrast (-100..100). */
export function enhanceSheet(image: ImageData, a: SheetAdjust): ImageData {
  const d = image.data,
    n = d.length / 4,
    gray = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++)
    gray[i] = 0.299 * (d[i * 4] ?? 0) + 0.587 * (d[i * 4 + 1] ?? 0) + 0.114 * (d[i * 4 + 2] ?? 0);
  let lo = 0,
    hi = 255;
  if (a.auto) {
    const hist = new Array<number>(256).fill(0);
    for (let i = 0; i < n; i++) hist[gray[i] ?? 0]!++;
    let c = 0;
    lo = -1;
    hi = 255;
    for (let v = 0; v < 256; v++) {
      c += hist[v]!;
      if (lo < 0 && c >= n * 0.002) lo = v;
      if (c >= n * 0.98) {
        hi = v;
        break;
      }
    }
    if (lo < 0) lo = 0;
    if (hi - lo < 30) {
      lo = 0;
      hi = 255;
    }
  }
  const k = (259 * (a.contrast + 255)) / (255 * (259 - a.contrast));
  for (let i = 0; i < n; i++) {
    let v = (((gray[i] ?? 0) - lo) * 255) / (hi - lo);
    v = k * (v - 128) + 128 + a.brightness * 1.28;
    const o = Math.max(0, Math.min(255, Math.round(v)));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = o;
  }
  return image;
}
export function readBubbles(
  image: ImageData,
  corners: Point[],
  questions: ExamQuestion[],
): (number | null)[] {
  const [tl, trc, bl, br] = corners;
  if (!tl || !trc || !bl || !br) throw new Error(tr("ws26.homework_exam_model.1234"));
  const t = BUBBLE_SHEET;
  return questions.map((q, i) => {
    const densities = q.options.map((_, j) => {
      const { x, y } = bubblePoint(corners, i, j);
      const radius = Math.max(2, ((trc.x - tl.x) / (t.right - t.left)) * 5);
      let dark = 0,
        pixels = 0;
      for (let dy = -radius; dy <= radius; dy++)
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue;
          const px = Math.round(x + dx),
            py = Math.round(y + dy);
          if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
          const n = (py * image.width + px) * 4;
          pixels++;
          if (
            (image.data[n] ?? 255) + (image.data[n + 1] ?? 255) + (image.data[n + 2] ?? 255) <
            450
          )
            dark++;
        }
      return pixels ? dark / pixels : 0;
    });
    const marked = densities.map((d, j) => (d > 0.55 ? j : -1)).filter((j) => j >= 0);
    return marked.length === 1 ? (marked[0] ?? null) : null;
  });
}
/** Readable text for a stored test attempt ({form, answers}); other bodies are returned unchanged. */
export function examAnswersText(body: string): string {
  try {
    const v = JSON.parse(body) as { form?: unknown; answers?: unknown };
    if (typeof v?.form !== "string" || !Array.isArray(v.answers)) return body;
    const one = (a: unknown) =>
      Array.isArray(a)
        ? a.length
          ? a
              .map((j) => String.fromCharCode(65 + Number(j)))
              .join(tr("ws26.classrooms_section_id.62"))
          : tr("ws26.homework_exam_model.1235")
        : a === null
          ? tr("ws26.homework_exam_model.1236")
          : String(a);
    return (
      tr("ws26.homework_exam_model.1237", { p0: v.form }) +
      v.answers.map((a, i) => `${i + 1}: ${one(a)}`).join("\n")
    );
  } catch {
    return body;
  }
}
