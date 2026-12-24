import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Landmark, Paperclip, Send } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, LoadingState, Section } from "@/components/states";
import { PageSections } from "@/components/ui/page-sections";
import { ask } from "@/components/confirm";
import { bankClaimAttachmentUrl } from "@/lib/banking/claims.functions";
import { CLAIM_STATUSES, ALLOCATION_KINDS, type ClaimStatus } from "@/lib/banking/claims-model";
import { BankLogo } from "./bank-logo";
import { ClaimWizard, type ClaimCompletion, type FamilyAccount } from "./claim-wizard";
import { FamilyCollectionSummary } from "./financial-workspace";

const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as T;
};
const fmt = (v: unknown) => (v ? String(v).replace("T", " ").slice(0, 16) : "—");
type ClaimRow = {
  id: string;
  claim_no: string;
  school_id: string;
  school_name: string;
  bank_name: string;
  amount: string;
  transfer_date: string;
  created_at: string;
  children_count: number;
  status: ClaimStatus;
  updated_at: string;
  revision: number;
  duplicate_suspected: boolean;
};
export function FamilyBanking() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"accounts" | "claims">("accounts"),
    [account, setAccount] = useState<string | undefined>(),
    [wizard, setWizard] = useState(false),
    [selected, setSelected] = useState<string | null>(null),
    [completion, setCompletion] = useState<ClaimCompletion | null>(null);
  const [school, setSchool] = useState(""),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState("");
  const accounts = useQuery({
    queryKey: ["bank-family-accounts"],
    queryFn: () => rpc<FamilyAccount[]>("bank_family_accounts", {}),
  });
  const claims = useQuery({
    queryKey: ["bank-family-claims", school, status, search],
    enabled: tab === "claims",
    queryFn: () =>
      rpc<ClaimRow[]>("bank_family_claims", {
        _f: { school, status, q: search },
      }),
  });
  const detail = useQuery({
    queryKey: ["bank-family-claim", selected],
    enabled: !!selected,
    queryFn: () => rpc<ClaimDetail>("bank_family_claim", { _id: selected! }),
  });
  function done() {
    void qc.invalidateQueries({ queryKey: ["bank-family-claims"] });
    void qc.invalidateQueries({ queryKey: ["bank-family-claim"] });
  }
  const grouped = (accounts.data ?? []).reduce<Record<string, FamilyAccount[]>>((groups, item) => {
    (groups[item.school_name] ??= []).push(item);
    return groups;
  }, {});
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4" data-testid="family-banking">
      <div>
        <h2 className="text-lg font-bold">الحسابات البنكية والحوالات</h2>
        <p className="text-xs text-muted-foreground">
          إثبات الحوالة طلب مراجعة، وليس سدادًا معتمدًا ولا سند قبض.
        </p>
      </div>
      <PageSections
        label="الحسابات البنكية والحوالات"
        value={tab}
        items={[
          { value: "accounts", label: "حسابات المدرسة البنكية" },
          { value: "claims", label: "متابعة الحوالات البنكية" },
        ]}
        onValueChange={setTab}
      />
      {tab === "accounts" && (
        <Section
          title="الحسابات البنكية للمدرسة"
          action={
            <Button
              disabled={!accounts.data?.some((a) => a.proof_enabled)}
              onClick={() => {
                setAccount(undefined);
                setWizard(true);
              }}
            >
              <Send className="size-4" />
              إرسال إثبات حوالة بنكية
            </Button>
          }
        >
          {accounts.isPending ? (
            <LoadingState />
          ) : accounts.error ? (
            <p role="alert" className="text-sm text-destructive">
              تعذر تحميل الحسابات البنكية.
            </p>
          ) : !accounts.data?.length ? (
            <EmptyState title="لا توجد حسابات بنكية مصرح بعرضها" />
          ) : (
            <div className="space-y-5">
              {Object.entries(grouped).map(([schoolName, rows]) => (
                <div key={schoolName} className="space-y-2">
                  <h3 className="font-semibold">{schoolName}</h3>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {rows?.map((a) => (
                      <article
                        key={`${a.account_id}-${a.legacy_index}`}
                        className="space-y-3 rounded-xl border p-4"
                      >
                        <div className="flex items-start gap-3">
                          {a.structured && a.bank_id ? (
                            <BankLogo
                              orgId={a.org_id}
                              bankId={a.bank_id}
                              path={a.logo_path}
                              name={a.bank_name}
                            />
                          ) : (
                            <span className="grid size-10 place-items-center rounded-lg border bg-muted">
                              <Landmark />
                            </span>
                          )}
                          <div>
                            <h4 className="font-semibold">{a.bank_name}</h4>
                            <p className="text-sm text-muted-foreground">{a.school_name}</p>
                          </div>
                          <Badge variant={a.proof_enabled ? "default" : "outline"}>
                            {a.proof_enabled ? "جاهز لإثبات الحوالة" : "بيانات قديمة للمراجعة"}
                          </Badge>
                        </div>
                        <dl className="space-y-1 text-sm">
                          <dt className="text-xs text-muted-foreground">اسم المستفيد</dt>
                          <dd>{a.beneficiary}</dd>
                          <dt className="text-xs text-muted-foreground">الآيبان</dt>
                          <dd className="break-all font-mono" dir="ltr">
                            {a.iban}
                          </dd>
                        </dl>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copy(a.iban, "تم نسخ الآيبان")}
                          >
                            <Copy className="size-4" />
                            نسخ الآيبان
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              copy(
                                `المدرسة: ${a.school_name}\nالبنك: ${a.bank_name}\nالمستفيد: ${a.beneficiary}\nالآيبان: ${a.iban}`,
                                "تم نسخ بيانات التحويل",
                              )
                            }
                          >
                            <Copy className="size-4" />
                            نسخ بيانات التحويل
                          </Button>
                          {a.proof_enabled && (
                            <Button
                              size="sm"
                              onClick={() => {
                                setAccount(a.account_id!);
                                setWizard(true);
                              }}
                            >
                              إرسال إثبات حوالة لهذا الحساب
                            </Button>
                          )}
                        </div>
                        {!a.structured && (
                          <p className="text-xs text-muted-foreground">
                            هذا حساب نصي غير منظم؛ لا يمكن تقديم إثبات حوالة له حتى تراجعه الإدارة.
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}
      {tab === "claims" && (
        <section className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              aria-label="بحث في الحوالات"
              placeholder="رقم الطلب أو المرجع"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="مدرسة الحوالة"
              className={selectCls()}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            >
              <option value="">كل المدارس</option>
              {Array.from(
                new Map((accounts.data ?? []).map((a) => [a.school_id, a.school_name])),
              ).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select
              aria-label="حالة الحوالة"
              className={selectCls()}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">كل الحالات</option>
              {Object.entries(CLAIM_STATUSES)
                .filter(([k]) => !["matched", "pending_financial", "approved"].includes(k))
                .map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
            </select>
          </div>
          {claims.isPending ? (
            <LoadingState />
          ) : !claims.data?.length ? (
            <EmptyState title="لا توجد طلبات إثبات حوالات" />
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    {[
                      "رقم الطلب",
                      "المدرسة",
                      "البنك",
                      "المبلغ",
                      "تاريخ التحويل",
                      "التقديم",
                      "الأبناء",
                      "الحالة",
                      "آخر تحديث",
                      "",
                    ].map((h) => (
                      <th className="p-2 text-start" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {claims.data.map((c) => (
                    <tr key={c.id} className="border-t">
                      <td className="p-2 font-mono">
                        {c.claim_no}
                        {c.duplicate_suspected && (
                          <span className="block text-xs text-warning">قيد فحص التشابه</span>
                        )}
                      </td>
                      <td className="p-2">{c.school_name}</td>
                      <td className="p-2">{c.bank_name}</td>
                      <td className="p-2">{c.amount} ر.س</td>
                      <td className="p-2">{c.transfer_date}</td>
                      <td className="p-2">{fmt(c.created_at)}</td>
                      <td className="p-2">{c.children_count}</td>
                      <td className="p-2">
                        <Badge variant="outline">{CLAIM_STATUSES[c.status]}</Badge>
                      </td>
                      <td className="p-2">{fmt(c.updated_at)}</td>
                      <td className="p-2">
                        <Button size="sm" variant="ghost" onClick={() => setSelected(c.id)}>
                          التفاصيل
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {wizard && (
        <ClaimWizard
          accounts={accounts.data ?? []}
          initialAccount={account}
          onClose={() => setWizard(false)}
          onDone={() => {
            done();
            setTab("claims");
          }}
        />
      )}
      {selected && (
        <Dialog open onOpenChange={(o) => !o && setSelected(null)}>
          <DialogContent dir="rtl" className="max-h-[92vh] max-w-4xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>تفاصيل طلب إثبات الحوالة</DialogTitle>
            </DialogHeader>
            {detail.isPending ? (
              <LoadingState />
            ) : detail.data ? (
              <ClaimDetailView
                data={detail.data}
                onCancel={async () => {
                  if (await ask("إلغاء طلب إثبات الحوالة؟")) {
                    await rpc("bank_family_claim_cancel", {
                      _id: selected,
                      _revision: detail.data.claim.revision,
                    });
                    toast.success("تم إلغاء الطلب");
                    done();
                  }
                }}
                onComplete={(data) => {
                  setCompletion(data);
                  setSelected(null);
                }}
              />
            ) : (
              <p>تعذر تحميل الطلب.</p>
            )}
          </DialogContent>
        </Dialog>
      )}
      {completion && (
        <ClaimWizard
          accounts={accounts.data ?? []}
          completion={completion}
          onClose={() => {
            setCompletion(null);
            setSelected(null);
          }}
          onDone={done}
        />
      )}
    </section>
  );
}
interface ClaimDetail {
  claim: ClaimRow & {
    account_id: string;
    transfer_time: string | null;
    sender_bank: string | null;
    payer_name: string | null;
    claimed_ref: string | null;
    guardian_note: string | null;
    remainder_kind: "unassigned" | "credit_proposed";
    remainder_student_id: string | null;
    beneficiary: string;
    iban: string;
  };
  allocations: {
    student_id: string;
    student_name: string;
    kind: keyof typeof ALLOCATION_KINDS;
    year: string | null;
    year_id: string | null;
    obligation_id: string | null;
    amount: string;
  }[];
  attachments: {
    id: string;
    file_name: string;
    mime: string;
    size: number;
    version: number;
  }[];
  events: {
    id: string;
    action: string;
    note: string | null;
    at: string;
    status: string;
  }[];
}
function ClaimDetailView({
  data,
  onCancel,
  onComplete,
}: {
  data: ClaimDetail;
  onCancel: () => void;
  onComplete: (v: ClaimCompletion) => void;
}) {
  const c = data.claim;
  const summary = useQuery({
    queryKey: ["bank-family-financial", c.id],
    retry: false,
    queryFn: () =>
      rpc<{ groups?: unknown[] }>("bank_family_collection_summary", {
        _claim: c.id,
      }),
  });
  const hasCollections = !!summary.data?.groups?.length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <b className="font-mono">{c.claim_no}</b>
        <Badge variant="outline">{CLAIM_STATUSES[c.status]}</Badge>
      </div>
      <dl className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
        <Fact k="المدرسة" v={c.school_name} />
        <Fact k="المستفيد" v={`${c.bank_name} — ${c.beneficiary}`} />
        <Fact k="الآيبان" v={c.iban} ltr />
        <Fact k="المبلغ" v={`${c.amount} ر.س`} />
        <Fact k="التاريخ والوقت" v={`${c.transfer_date} ${c.transfer_time ?? ""}`} />
        <Fact k="المرجع" v={c.claimed_ref} ltr />
        <Fact k="البنك المحول منه" v={c.sender_bank} />
        <Fact k="اسم المحول" v={c.payer_name} />
        <Fact k="ملاحظاتك" v={c.guardian_note} />
      </dl>
      <section>
        <h3 className="mb-2 font-semibold">الأبناء والتوزيع المقترح</h3>
        {data.allocations.map((a, i) => (
          <p key={i} className="border-b py-2 text-sm">
            {a.student_name} — {a.amount} ر.س — {ALLOCATION_KINDS[a.kind]}{" "}
            {a.year ? `— ${a.year}` : ""}
          </p>
        ))}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">المرفقات</h3>
        <div className="flex flex-wrap gap-2">
          {data.attachments.map((a) => (
            <AttachmentButton key={a.id} claim={c.id} attachment={a} />
          ))}
        </div>
      </section>
      <section>
        <h3 className="mb-2 font-semibold">التسلسل الزمني وملاحظات الإدارة</h3>
        {data.events.map((e) => (
          <div key={e.id} className="border-b py-2 text-sm">
            <p>{e.note ?? CLAIM_STATUSES[e.status as ClaimStatus] ?? e.action}</p>
            <p className="text-xs text-muted-foreground">{fmt(e.at)}</p>
          </div>
        ))}
      </section>
      {(["approved", "pending_financial"].includes(c.status) || hasCollections) && (
        <FamilyCollectionSummary claimId={c.id} />
      )}
      {c.status !== "approved" && !hasCollections && (
        <p className="rounded-lg bg-muted/40 p-3 text-sm">
          المطابقة وحدها لا تثبت السداد؛ يظهر التحصيل بعد اعتماد المحاسب.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {c.status === "needs_info" && (
          <Button
            onClick={() =>
              onComplete({
                id: c.id,
                revision: c.revision,
                account_id: c.account_id,
                amount: c.amount,
                transfer_date: c.transfer_date,
                transfer_time: c.transfer_time,
                sender_bank: c.sender_bank,
                payer_name: c.payer_name,
                claimed_ref: c.claimed_ref,
                guardian_note: c.guardian_note,
                remainder_kind: c.remainder_kind,
                remainder_student_id: c.remainder_student_id,
                allocations: data.allocations.map((a) => ({
                  student_id: a.student_id,
                  kind: a.kind,
                  amount: a.amount,
                  ...(a.year_id ? { year_id: a.year_id } : {}),
                  ...(a.obligation_id ? { obligation_id: a.obligation_id } : {}),
                })),
              })
            }
          >
            استكمال البيانات
          </Button>
        )}
        {c.status === "submitted" && (
          <Button variant="outline" onClick={onCancel}>
            إلغاء الطلب
          </Button>
        )}
      </div>
    </div>
  );
}
function AttachmentButton({
  claim,
  attachment,
}: {
  claim: string;
  attachment: { id: string; file_name: string; size: number };
}) {
  const fn = useServerFn(bankClaimAttachmentUrl);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await fn({
            data: { claim_id: claim, attachment_id: attachment.id },
          });
          window.open(r.url, "_blank", "noopener,noreferrer");
        } catch {
          toast.error("تعذر فتح المرفق");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Paperclip className="size-4" />
      {attachment.file_name}
    </Button>
  );
}
function Fact({ k, v, ltr = false }: { k: string; v?: string | null; ltr?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{k}</dt>
      <dd className="break-words" dir={ltr ? "ltr" : undefined}>
        {v || "—"}
      </dd>
    </div>
  );
}
async function copy(value: string, message: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  } catch {
    toast.error("تعذر النسخ؛ حدد النص وانسخه يدويًا");
  }
}
