import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, FileUp, Send, X } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, LoadingState } from "@/components/states";
import { completeBankTransferClaim, submitBankTransferClaim } from "@/lib/banking/claims.functions";
import {
  ALLOCATION_KINDS,
  allocationSummary,
  claimDecimal,
  claimMinor,
  validateClaimPayload,
  type ClaimAllocation,
  type ClaimPayload,
} from "@/lib/banking/claims-model";
import { money } from "@/components/student-finance/sf-i18n";

export interface FamilyAccount {
  account_id: string | null;
  org_id: string;
  school_id: string;
  school_name: string;
  bank_id: string | null;
  bank_name: string;
  logo_path: string | null;
  beneficiary: string;
  iban: string;
  currency: string;
  structured: boolean;
  proof_enabled: boolean;
  legacy_index: number | null;
  review_required: boolean;
}
interface OptionLine {
  id: string;
  kind: string;
  term: number | null;
  year_id: string | null;
  year: string | null;
  balance: {
    net: string | number;
    recorded: string | number;
    remaining: string | number;
    credit: string | number;
  };
}
export interface OptionChild {
  id: string;
  name: string;
  grade: string | null;
  stage: string | null;
  section: string | null;
  year_id: string | null;
  year: string | null;
  totals: {
    gross: string;
    paid: string;
    remaining: string;
    previous: string;
    credit: string;
    suggested: string;
  };
  obligations: OptionLine[];
  previous: OptionLine[];
}
interface Options {
  account: FamilyAccount;
  children: OptionChild[];
}
type Line = ClaimAllocation & { key: string };
const newLine = (child?: OptionChild, amount = "0.00"): Line => ({
  key: crypto.randomUUID(),
  student_id: child?.id ?? "",
  kind: "tuition",
  year_id: child?.year_id ?? undefined,
  amount,
});
const payloadFrom = (
  account: string,
  requestKey: string,
  lines: Line[],
  remainderStudent: string | undefined,
): ClaimPayload => ({
  account_id: account,
  request_key: requestKey,
  amount: "0.00",
  transfer_date: "",
  remainder_kind: "unassigned",
  remainder_student_id: remainderStudent,
  allocations: lines.map(({ student_id, kind, year_id, obligation_id, amount }) => ({
    student_id,
    kind,
    ...(year_id ? { year_id } : {}),
    ...(obligation_id ? { obligation_id } : {}),
    amount,
  })),
});
export interface ClaimCompletion {
  id: string;
  revision: number;
  account_id: string;
  amount: string;
  transfer_date: string;
  transfer_time: string | null;
  sender_bank: string | null;
  payer_name: string | null;
  claimed_ref: string | null;
  guardian_note: string | null;
  remainder_kind: "unassigned" | "credit_proposed";
  remainder_student_id: string | null;
  allocations: ClaimAllocation[];
}
export function ClaimWizard({
  accounts,
  initialAccount,
  completion,
  onClose,
  onDone,
}: {
  accounts: FamilyAccount[];
  initialAccount?: string | undefined;
  completion?: ClaimCompletion;
  onClose: () => void;
  onDone: () => void;
}) {
  const submit = useServerFn(submitBankTransferClaim),
    complete = useServerFn(completeBankTransferClaim);
  const sending = useRef(false);
  const [step, setStep] = useState(1),
    [account, setAccount] = useState(initialAccount ?? completion?.account_id ?? ""),
    [requestKey] = useState(crypto.randomUUID());
  const [amount, setAmount] = useState(completion?.amount ?? ""),
    [date, setDate] = useState(completion?.transfer_date ?? ""),
    [time, setTime] = useState(completion?.transfer_time ?? "");
  const [senderBank, setSenderBank] = useState(completion?.sender_bank ?? ""),
    [payer, setPayer] = useState(completion?.payer_name ?? ""),
    [ref, setRef] = useState(completion?.claimed_ref ?? "");
  const [payerAccount, setPayerAccount] = useState(""),
    [note, setNote] = useState(completion?.guardian_note ?? ""),
    [remainder, setRemainder] = useState<"unassigned" | "credit_proposed">(
      completion?.remainder_kind ?? "unassigned",
    );
  const [remainderStudent, setRemainderStudent] = useState(completion?.remainder_student_id ?? ""),
    [files, setFiles] = useState<File[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<{ claim_no?: string } | null>(null);
  const [lines, setLines] = useState<Line[]>(
    () =>
      completion?.allocations.map((a) => ({
        ...a,
        key: crypto.randomUUID(),
      })) ?? [],
  );
  const options = useQuery({
    queryKey: ["bank-family-options", account],
    enabled: !!account,
    queryFn: async () => {
      const { data, error } = await db.rpc("bank_family_claim_options", {
        _account: account,
      });
      if (error) throw error;
      return data as Options;
    },
  });
  const children = options.data?.children ?? [];
  const summary = useMemo(() => {
    try {
      return allocationSummary(amount || "0", lines);
    } catch {
      return null;
    }
  }, [amount, lines]);
  const selectedAccount = accounts.find((a) => a.account_id === account) ?? options.data?.account;
  const today = new Date().toISOString().slice(0, 10);
  useEffect(
    () => () => {
      files.forEach((f) => URL.revokeObjectURL(f.name));
    },
    [files],
  );
  function chooseFiles(list: FileList | null) {
    const next = Array.from(list ?? []);
    setError(next.length > 3 ? "الحد الأقصى ثلاثة مرفقات" : "");
    setFiles(next.slice(0, 3));
  }
  function update(key: string, patch: Partial<Line>) {
    setLines((old) => old.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }
  function suggest() {
    let left: bigint;
    try {
      left = claimMinorForSuggest(amount);
    } catch {
      setError("أدخل مبلغ الحوالة أولًا");
      return;
    }
    const next: Line[] = [];
    for (const child of children) {
      const due = claimMinorForSuggest(child.totals.suggested);
      const value = due < left ? due : left;
      if (value > 0n) {
        next.push(newLine(child, decimalForSuggest(value)));
        left -= value;
      }
    }
    setLines(next);
    setError("");
  }
  function validate(target: number): string {
    try {
      if (target >= 1 && !account) throw new Error("اختر الحساب المستفيد");
      if (target >= 2) {
        if (!amount || !date) throw new Error("أدخل مبلغ وتاريخ الحوالة");
        if (date > today) throw new Error("تاريخ الحوالة لا يمكن أن يكون في المستقبل");
      }
      if (target >= 3) {
        const s = allocationSummary(amount, lines);
        if (s.remaining > 0n && remainder === "credit_proposed" && !remainderStudent)
          throw new Error("حدد الطالب للرصيد الدائن المقترح");
      }
      if (target >= 4 && !files.length) throw new Error("أرفق إثبات التحويل");
      return "";
    } catch (e) {
      return (e as Error).message;
    }
  }
  function next() {
    const message = validate(step);
    if (message) {
      setError(message);
      return;
    }
    setError("");
    setStep((s) => Math.min(5, s + 1));
  }
  async function send() {
    if (sending.current) return;
    const base = payloadFrom(account, requestKey, lines, remainderStudent || undefined);
    const payload: ClaimPayload & {
      claim_id?: string;
      base_revision?: number;
    } = {
      ...base,
      amount,
      transfer_date: date,
      ...(time ? { transfer_time: time } : {}),
      ...(senderBank.trim() ? { sender_bank: senderBank.trim() } : {}),
      ...(payer.trim() ? { payer_name: payer.trim() } : {}),
      ...(ref.trim() ? { claimed_ref: ref.trim() } : {}),
      ...(payerAccount.trim() ? { payer_account: payerAccount.trim() } : {}),
      ...(note.trim() ? { guardian_note: note.trim() } : {}),
      remainder_kind: remainder,
      ...(remainderStudent ? { remainder_student_id: remainderStudent } : {}),
      ...(completion ? { claim_id: completion.id, base_revision: completion.revision } : {}),
    };
    try {
      validateClaimPayload(payload, today);
    } catch (e) {
      setError((e as Error).message);
      setStep(2);
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("payload", JSON.stringify(payload));
      files.forEach((f) => form.append("files", f));
      const fn = completion ? complete : submit;
      const value = (await fn({ data: form })) as { claim_no?: string };
      setResult(value);
      setStep(6);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const steps = [
    "المدرسة والحساب",
    "بيانات الحوالة",
    "الأبناء والتوزيع",
    "إثبات التحويل",
    "المراجعة",
    "النتيجة",
  ];
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir="rtl" className="max-h-[94vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {completion ? "استكمال بيانات إثبات الحوالة" : "إرسال إثبات حوالة بنكية"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
          {steps.map((label, i) => (
            <div
              key={label}
              className={`rounded-md border p-2 text-center text-xs ${step === i + 1 ? "border-primary bg-primary/5 font-bold" : "text-muted-foreground"}`}
            >
              {i + 1}. {label}
            </div>
          ))}
        </div>
        {step === 1 && (
          <section className="space-y-3">
            <h3 className="font-bold">اختر المدرسة والحساب الذي تم التحويل إليه</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {accounts
                .filter((a) => a.proof_enabled)
                .map((a) => (
                  <button
                    type="button"
                    disabled={!!completion}
                    key={a.account_id}
                    onClick={() => {
                      setAccount(a.account_id!);
                      setLines([]);
                    }}
                    className={`rounded-xl border p-4 text-start ${account === a.account_id ? "border-primary bg-primary/5" : ""}`}
                  >
                    <span className="font-semibold">{a.school_name}</span>
                    <span className="block text-sm">
                      {a.bank_name} — {a.beneficiary}
                    </span>
                    <span className="mt-2 block break-all font-mono text-xs" dir="ltr">
                      {a.iban}
                    </span>
                  </button>
                ))}
            </div>
          </section>
        )}
        {step === 2 && (
          <section className="grid gap-3 sm:grid-cols-2">
            <Field label="مبلغ الحوالة (ر.س)">
              <Input
                aria-label="مبلغ الحوالة"
                inputMode="decimal"
                dir="ltr"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
              />
            </Field>
            <Field label="تاريخ الحوالة">
              <Input
                aria-label="تاريخ الحوالة"
                type="date"
                max={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label="وقت الحوالة (اختياري)">
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
            <Field label="البنك المحول منه (اختياري)">
              <Input value={senderBank} onChange={(e) => setSenderBank(e.target.value)} />
            </Field>
            <Field label="اسم المحول (اختياري)">
              <Input value={payer} onChange={(e) => setPayer(e.target.value)} />
            </Field>
            <Field label="المرجع البنكي (اختياري)">
              <Input dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} />
            </Field>
            <Field label="حساب المحول أو الآيبان (اختياري)">
              <Input
                dir="ltr"
                value={payerAccount}
                onChange={(e) => setPayerAccount(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                يُحفظ مشفرًا، ولا تُطلب بيانات حسابك كاملة.
              </p>
            </Field>
            <Field label="ملاحظات (اختياري)">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <p className="text-sm text-muted-foreground sm:col-span-2">
              البيانات المدخلة إقرار من ولي الأمر وليست إثباتًا على وصول الأموال.
            </p>
          </section>
        )}
        {step === 3 && (
          <section className="space-y-4">
            {options.isPending ? (
              <LoadingState />
            ) : !children.length ? (
              <EmptyState title="لا يوجد أبناء مصرح لهم في مدرسة هذا الحساب" />
            ) : (
              <>
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="text-sm">التوزيع طلب مقترح فقط، ولا يغيّر المستحقات أو الأرصدة.</p>
                  <Button type="button" variant="outline" onClick={suggest}>
                    اقتراح توزيع المبلغ
                  </Button>
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {children.map((c) => (
                    <div key={c.id} className="rounded-lg border p-3 text-sm">
                      <p className="font-semibold">{c.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {[c.stage, c.grade, c.section, c.year].filter(Boolean).join(" · ")}
                      </p>
                      <div className="mt-2 grid grid-cols-3 gap-1 text-xs">
                        <span>
                          المستحقات: <b>{money(Number(c.totals.gross))}</b>
                        </span>
                        <span>
                          المسدد: <b>{money(Number(c.totals.paid))}</b>
                        </span>
                        <span>
                          المتبقي: <b>{money(Number(c.totals.remaining))}</b>
                        </span>
                        <span>
                          الرصيد السابق: <b>{money(Number(c.totals.previous))}</b>
                        </span>
                        <span>
                          المقترح: <b>{money(Number(c.totals.suggested))}</b>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  {lines.map((line) => {
                    const child = children.find((c) => c.id === line.student_id);
                    const years = [
                      ...(child?.obligations ?? []),
                      ...(child?.previous ?? []),
                    ].filter(
                      (v, i, a) => v.year_id && a.findIndex((x) => x.year_id === v.year_id) === i,
                    );
                    return (
                      <div
                        key={line.key}
                        className="grid items-end gap-2 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-5"
                      >
                        <Field label="الطالب">
                          <select
                            className={selectCls()}
                            value={line.student_id}
                            onChange={(e) => update(line.key, { student_id: e.target.value })}
                          >
                            <option value="">اختر</option>
                            {children.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="نوع التخصيص">
                          <select
                            className={selectCls()}
                            value={line.kind}
                            onChange={(e) =>
                              update(line.key, {
                                kind: e.target.value as Line["kind"],
                                obligation_id: undefined,
                              })
                            }
                          >
                            {Object.entries(ALLOCATION_KINDS).map(([k, l]) => (
                              <option key={k} value={k}>
                                {l}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="العام الدراسي">
                          <select
                            className={selectCls()}
                            value={line.year_id ?? ""}
                            onChange={(e) =>
                              update(line.key, {
                                year_id: e.target.value || undefined,
                              })
                            }
                          >
                            <option value="">غير محدد</option>
                            {years.map((y) => (
                              <option key={y.year_id} value={y.year_id ?? ""}>
                                {y.year ?? y.year_id}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="المبلغ المقترح">
                          <Input
                            inputMode="decimal"
                            dir="ltr"
                            value={line.amount}
                            onChange={(e) => update(line.key, { amount: e.target.value })}
                          />
                        </Field>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setLines((old) => old.filter((l) => l.key !== line.key))}
                        >
                          <X className="size-4" />
                          إزالة
                        </Button>
                      </div>
                    );
                  })}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!children.length}
                  onClick={() => setLines((old) => [...old, newLine(children[0])])}
                >
                  إضافة توزيع
                </Button>
                <div className="rounded-lg bg-muted/40 p-3 text-sm">
                  الموزع: <b>{summary ? money(Number(claimDecimal(summary.allocated))) : "—"}</b> ·
                  غير الموزع:{" "}
                  <b>{summary ? money(Number(claimDecimal(summary.remaining))) : "—"}</b>
                </div>
                {summary && summary.remaining > 0n && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Field label="رغبتك في المبلغ غير الموزع">
                      <select
                        className={selectCls()}
                        value={remainder}
                        onChange={(e) => setRemainder(e.target.value as typeof remainder)}
                      >
                        <option value="unassigned">يبقى غير موزع للمراجعة</option>
                        <option value="credit_proposed">رصيد دائن مقترح فقط</option>
                      </select>
                    </Field>
                    {remainder === "credit_proposed" && (
                      <Field label="الطالب للرصيد المقترح">
                        <select
                          className={selectCls()}
                          value={remainderStudent}
                          onChange={(e) => setRemainderStudent(e.target.value)}
                        >
                          <option value="">اختر الطالب</option>
                          {children
                            .filter((c) => lines.some((l) => l.student_id === c.id))
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      </Field>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        )}
        {step === 4 && (
          <section className="space-y-3">
            <Label htmlFor="claim-files">مرفقات إثبات التحويل</Label>
            <Input
              id="claim-files"
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => chooseFiles(e.target.files)}
            />
            <p className="text-xs text-muted-foreground">
              PDF أو JPG أو PNG أو WebP، حتى 3 ملفات، 5MB لكل ملف و15MB إجمالًا. اختيار ملفات جديدة
              يستبدل الاختيار الحالي قبل الإرسال.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {files.map((f) => (
                <AttachmentPreview key={`${f.name}-${f.lastModified}`} file={fileWithUrl(f)} />
              ))}
            </div>
            <p className="text-sm">لا يُستخدم OCR ولا تُستخرج بيانات من المرفق.</p>
          </section>
        )}
        {step === 5 && (
          <section className="space-y-3">
            <h3 className="font-bold">راجع الطلب قبل الإرسال</h3>
            <dl className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
              <Fact k="المدرسة" v={selectedAccount?.school_name} />
              <Fact
                k="الحساب المستفيد"
                v={`${selectedAccount?.bank_name ?? ""} — ${selectedAccount?.beneficiary ?? ""}`}
              />
              <Fact k="الآيبان" v={selectedAccount?.iban} ltr />
              <Fact k="المبلغ" v={`${amount} ر.س`} />
              <Fact k="التاريخ" v={`${date} ${time}`} />
              <Fact k="المرجع" v={ref || "—"} ltr />
              <Fact
                k="الأبناء والتوزيع"
                v={lines
                  .map(
                    (l) =>
                      `${children.find((c) => c.id === l.student_id)?.name ?? l.student_id}: ${l.amount} (${ALLOCATION_KINDS[l.kind]})`,
                  )
                  .join("، ")}
              />
              <Fact k="المرفقات الجديدة" v={files.map((f) => f.name).join("، ") || "لا توجد"} />
            </dl>
            <p className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm font-semibold">
              إرسال إثبات الحوالة لا يعني اعتماد السداد. سيتم التحقق من وصول المبلغ إلى الحساب
              البنكي ومراجعته من الإدارة المالية قبل تحديث حسابات الطلاب وإصدار سندات القبض.
            </p>
          </section>
        )}
        {step === 6 && result && (
          <section className="space-y-4 rounded-xl border p-6 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
              <Check />
            </span>
            <h3 className="text-xl font-bold">
              تم {completion ? "استكمال البيانات" : "إرسال طلب إثبات الحوالة"}
            </h3>
            <p>
              رقم الطلب:{" "}
              <b className="font-mono" dir="ltr">
                {result.claim_no ?? "—"}
              </b>
            </p>
            <p className="text-sm text-muted-foreground">
              يمكنك متابعة حالته من تبويب متابعة الحوالات. لم يُسجل أي سداد أو سند قبض.
            </p>
          </section>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <DialogFooter>
          {step < 6 && (
            <Button variant="outline" disabled={busy} onClick={onClose}>
              إلغاء
            </Button>
          )}
          {step > 1 && step < 6 && (
            <Button variant="outline" disabled={busy} onClick={() => setStep((s) => s - 1)}>
              <ArrowRight className="size-4" />
              السابق
            </Button>
          )}
          {step < 5 && (
            <Button onClick={next}>
              التالي
              <ArrowLeft className="size-4" />
            </Button>
          )}
          {step === 5 && (
            <Button disabled={busy} onClick={() => void send()}>
              <Send className="size-4" />
              {busy
                ? "جارٍ الإرسال…"
                : completion
                  ? "تأكيد استكمال البيانات"
                  : "تأكيد وإرسال الطلب"}
            </Button>
          )}
          {step === 6 && <Button onClick={onClose}>إغلاق</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
function Fact({ k, v, ltr = false }: { k: string; v?: string | null | undefined; ltr?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{k}</dt>
      <dd className="break-words" dir={ltr ? "ltr" : undefined}>
        {v || "—"}
      </dd>
    </div>
  );
}
function fileWithUrl(file: File) {
  return { file, url: URL.createObjectURL(file) };
}
function AttachmentPreview({ file }: { file: { file: File; url: string } }) {
  const isPdf = file.file.type === "application/pdf";
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <FileUp className="size-5" />
      {isPdf ? (
        <a
          className="text-sm text-primary underline"
          href={file.url}
          target="_blank"
          rel="noreferrer"
        >
          معاينة PDF
        </a>
      ) : (
        <img
          src={file.url}
          alt={`معاينة ${file.file.name}`}
          className="h-32 w-full rounded-md object-contain"
        />
      )}
      <p className="break-words text-xs">{file.file.name}</p>
      <p className="text-xs text-muted-foreground">{Math.ceil(file.file.size / 1024)} KB</p>
    </div>
  );
}
function claimMinorForSuggest(value: string | number): bigint {
  return claimMinor(String(value));
}
function decimalForSuggest(value: bigint) {
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}
