import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { SF_KEY } from "@/lib/student-finance/labels";
import { money } from "./sf-i18n";
import { stageBoxAdjustment } from "./posting.functions";

/** «الصناديق وأجهزة نقاط البيع»: open/close cash boxes with custody hand-over, and POS daily settlements.
 * Custody approval is separate from payment approval; POS commission never changes what the student paid. */
const call = async (fn: string, args: Row) => {
  const { data, error } = await db.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown as Row;
};
const STATUS: Record<string, string> = {
  closed: "بانتظار اعتماد التسليم",
  approved: "تسليم معتمد",
  rejected: "تسليم مرفوض",
};
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });

export function CashBoxes({
  schoolId,
  canConfigure = false,
}: {
  schoolId: string;
  canConfigure?: boolean;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...SF_KEY, "boxes", schoolId],
    queryFn: () => call("sf_box_list", { _school: schoolId }),
  });
  const m = useMutation({
    mutationFn: ({ fn, args }: { fn: string; args: Row }) => call(fn, args),
    onSuccess: () => void qc.invalidateQueries({ queryKey: SF_KEY }),
    onError: (e) => toast.error(arabicError(e)),
  });
  const [closing, setClosing] = useState<Row | null>(null);
  const [depositing, setDepositing] = useState<Row | null>(null);
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  const d = q.data!;
  const outlets = (d["outlets"] as Row[]) ?? [];
  const boxes = outlets.filter((o) => o["kind"] === "cash_box");
  const pos = outlets.filter((o) => o["kind"] === "pos");
  return (
    <div className="space-y-6">
      {canConfigure && (
        <p className="rounded-xl border bg-card p-4 text-sm">
          هذه الشاشة لجلسات الصناديق وتسويات الأجهزة. إعداد الوسائل والمنافذ والعمولات في{" "}
          <Link
            className="inline-flex min-h-11 items-center px-2 font-semibold text-primary underline"
            to="/app/finance"
            search={
              ((prev: Record<string, unknown>) => ({
                ...prev,
                v: "channels",
                ch_school: schoolId,
                ch_tab: "channels",
              })) as never
            }
          >
            وسائل ومنافذ القبض
          </Link>
          .
        </p>
      )}
      <section className="space-y-2" aria-labelledby="bx">
        <h3 id="bx" className="font-bold">
          الصناديق النقدية
        </h3>
        {!boxes.length && (
          <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            لا توجد صناديق مهيأة لهذا الفرع.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {boxes.map((b) => {
            const open = b["open"] as Row | null;
            return (
              <div key={b["id"]} className="rounded-2xl border bg-card p-4">
                <p className="font-bold">{b["name"]}</p>
                {open ? (
                  <>
                    <p className="mt-1 text-sm">
                      مفتوح منذ{" "}
                      <bdi dir="ltr">
                        {new Date(open["opened_at"]).toLocaleString("ar-SA-u-nu-latn")}
                      </bdi>
                    </p>
                    <p className="text-sm">
                      النقد المتوقع: <b>{money(open["expected"])}</b>
                    </p>
                    {b["mine"] && (
                      <Button
                        className="mt-3"
                        size="sm"
                        onClick={() => setClosing({ ...open, outlet: b["name"] })}
                      >
                        إغلاق وتسليم العهدة
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <p className="mt-1 text-sm text-muted-foreground">
                      مغلق — لا يُقبل التحصيل منه حتى يُفتح.
                    </p>
                    {b["mine"] && (
                      <Button
                        className="mt-3"
                        size="sm"
                        variant="outline"
                        disabled={m.isPending}
                        onClick={() =>
                          m.mutate(
                            { fn: "sf_box_open", args: { _outlet: b["id"] } },
                            { onSuccess: () => toast.success("فُتح الصندوق") },
                          )
                        }
                      >
                        فتح الصندوق
                      </Button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>
      {closing && (
        <CloseForm
          s={closing}
          staff={(d["staff"] as Row[]) ?? []}
          busy={m.isPending}
          onCancel={() => setClosing(null)}
          onSave={(counted, to, notes) =>
            m.mutate(
              {
                fn: "sf_box_close",
                args: {
                  _session: closing["id"],
                  _counted: counted,
                  _handed_to: to,
                  _notes: notes || null,
                },
              },
              {
                onSuccess: (r) => {
                  toast.success(`أُغلق الصندوق — الفرق ${money(r["difference"])}`);
                  setClosing(null);
                },
              },
            )
          }
        />
      )}
      {depositing && (
        <DepositForm
          s={depositing}
          banks={(d["banks"] as Row[]) ?? []}
          busy={m.isPending}
          onCancel={() => setDepositing(null)}
          onSave={(bank, amount, ref, on) =>
            m.mutate(
              {
                fn: "sf_box_deposit",
                args: {
                  _session: depositing["id"],
                  _bank: bank,
                  _amount: amount,
                  _ref: ref,
                  _on: on,
                },
              },
              {
                onSuccess: () => {
                  toast.success("سُجّل الإيداع");
                  setDepositing(null);
                },
              },
            )
          }
        />
      )}
      <section className="space-y-2" aria-labelledby="bxs">
        <h3 id="bxs" className="font-bold">
          جلسات الصناديق وتسليم العهدة
        </h3>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs">
              <tr>
                {["الصندوق", "أغلقه", "المستلم", "المتوقع", "المعدود", "الفرق", "الحالة", ""].map(
                  (h, i) => (
                    <th key={i} className="p-2 text-start">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {((d["sessions"] as Row[]) ?? []).map((s) => (
                <tr key={s["id"]} className="border-t">
                  <td className="p-2">{s["outlet"]}</td>
                  <td className="p-2 text-xs">{s["closer"] ?? "—"}</td>
                  <td className="p-2 text-xs">{s["receiver"] ?? "—"}</td>
                  <td className="p-2 tabular-nums">{money(s["expected"])}</td>
                  <td className="p-2 tabular-nums">{money(s["counted"])}</td>
                  <td
                    className={`p-2 tabular-nums ${Number(s["difference"]) < 0 ? "text-destructive" : Number(s["difference"]) > 0 ? "text-amber-700" : ""}`}
                  >
                    {money(s["difference"])}
                    {s["close_notes"] ? (
                      <span className="block text-xs text-muted-foreground">
                        {s["close_notes"]}
                      </span>
                    ) : null}
                  </td>
                  <td className="p-2 text-xs">
                    {STATUS[s["status"]]}
                    {s["decide_reason"] ? (
                      <span className="block text-muted-foreground">{s["decide_reason"]}</span>
                    ) : null}
                  </td>
                  <td className="p-2">
                    {s["can_deposit"] && Number(s["counted"]) > Number(s["deposited"]) && (
                      <Button size="sm" variant="outline" onClick={() => setDepositing(s)}>
                        إيداع بنكي ({money(Number(s["counted"]) - Number(s["deposited"]))})
                      </Button>
                    )}
                    {s["can_recount"] && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const c = await askText("المبلغ المعدود بعد التصحيح", { ok: "متابعة" });
                          if (!c) return;
                          const reason = await askText("سبب التصحيح", {
                            ok: "تصحيح",
                          });
                          if (reason)
                            m.mutate({
                              fn: "sf_box_recount",
                              args: {
                                _session: s["id"],
                                _counted: Number(c),
                                _reason: reason,
                              },
                            });
                        }}
                      >
                        تصحيح العدّ
                      </Button>
                    )}
                    {s["can_adjust"] && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const amount = await askText(
                            "مبلغ التصحيح المحاسبي (الزيادة موجبة والعجز سالب)",
                            { ok: "متابعة" },
                          );
                          if (!amount || !Number(amount)) return;
                          const reason = await askText("سبب التصحيح المحاسبي", {
                            ok: "حفظ التصحيح",
                          });
                          if (reason)
                            m.mutate(
                              {
                                fn: "sf_box_adjust",
                                args: {
                                  _session: s["id"],
                                  _amount: Number(amount),
                                  _reason: reason,
                                },
                              },
                              {
                                onSuccess: () =>
                                  toast.success("حُفظ التصحيح كسجل إضافي دون تعديل الجلسة الأصلية"),
                              },
                            );
                        }}
                      >
                        تصحيح محاسبي
                      </Button>
                    )}
                    {s["can_decide"] && (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          onClick={async () => {
                            if (await ask("اعتماد استلام العهدة؟"))
                              m.mutate({
                                fn: "sf_box_decide",
                                args: { _session: s["id"], _approve: true },
                              });
                          }}
                        >
                          اعتماد
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const reason = await askText("سبب رفض التسليم", {
                              ok: "رفض",
                            });
                            if (reason)
                              m.mutate({
                                fn: "sf_box_decide",
                                args: {
                                  _session: s["id"],
                                  _approve: false,
                                  _reason: reason,
                                },
                              });
                          }}
                        >
                          رفض
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!((d["sessions"] as Row[]) ?? []).length && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              لا توجد جلسات مغلقة بعد.
            </p>
          )}
        </div>
      </section>
      <BoxTransfers schoolId={schoolId} boxes={boxes} />
      {!!d["can_approve"] && <DepositMatching schoolId={schoolId} />}
      {pos.length > 0 && (
        <PosSettle
          pos={pos}
          settlements={(d["settlements"] as Row[]) ?? []}
          canApprove={!!d["can_approve"]}
        />
      )}
    </div>
  );
}

function CloseForm({
  s,
  staff,
  busy,
  onSave,
  onCancel,
}: {
  s: Row;
  staff: Row[];
  busy: boolean;
  onSave: (c: number, to: string, n: string) => void;
  onCancel: () => void;
}) {
  const [counted, setCounted] = useState("");
  const [to, setTo] = useState("");
  const [notes, setNotes] = useState("");
  const diff =
    counted === "" ? null : Math.round((Number(counted) - Number(s["expected"])) * 100) / 100;
  return (
    <section
      className="space-y-3 rounded-2xl border-2 border-primary/30 bg-card p-4"
      aria-labelledby="bxc"
    >
      <h3 id="bxc" className="font-bold">
        إغلاق {s["outlet"]}
      </h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>النقد المتوقع</Label>
          <p className="h-10 rounded-lg border bg-muted px-3 py-2 tabular-nums">
            {money(s["expected"])}
          </p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bx-c">المبلغ المعدود</Label>
          <Input
            id="bx-c"
            type="number"
            min="0"
            step="0.01"
            value={counted}
            onChange={(e) => setCounted(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bx-t">مستلم العهدة</Label>
          <select
            id="bx-t"
            className={selectCls("w-full")}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          >
            <option value="">اختر</option>
            {staff.map((x) => (
              <option key={x["id"]} value={x["id"]}>
                {x["name"]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {diff !== null && diff !== 0 && (
        <div className="space-y-1">
          <Label htmlFor="bx-n">
            {diff < 0 ? `عجز ${money(-diff)}` : `زيادة ${money(diff)}`} — السبب
          </Label>
          <Input id="bx-n" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      )}
      <div className="flex gap-2">
        <Button
          disabled={busy || counted === "" || !to || (diff !== 0 && notes.trim().length < 5)}
          onClick={() => onSave(Number(counted), to, notes)}
        >
          إغلاق وتسليم
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          إلغاء
        </Button>
      </div>
    </section>
  );
}

function PosSettle({
  pos,
  settlements,
  canApprove,
}: {
  pos: Row[];
  settlements: Row[];
  canApprove: boolean;
}) {
  const qc = useQueryClient();
  const [outlet, setOutlet] = useState(String(pos[0]?.["id"] ?? ""));
  const [day, setDay] = useState(today());
  const [ref, setRef] = useState("");
  const [doc, setDoc] = useState("");
  const [af, setAf] = useState("");
  const [av, setAv] = useState("");
  const [why, setWhy] = useState("");
  const [rec, setRec] = useState(false);
  const pv = useQuery({
    enabled: canApprove && !!outlet && !!day,
    queryKey: [...SF_KEY, "pos-preview", outlet, day, af, av],
    queryFn: () =>
      call("sf_pos_settle", {
        _outlet: outlet,
        _day: day,
        _save: false,
        _actual_fee: af ? Number(af) : null,
        _actual_vat: av ? Number(av) : null,
      }),
  });
  const save = useMutation({
    mutationFn: () =>
      call("sf_pos_settle", {
        _outlet: outlet,
        _day: day,
        _bank_ref: ref || null,
        _fee_doc: doc || null,
        _save: true,
        _actual_fee: af ? Number(af) : null,
        _actual_vat: av ? Number(av) : null,
        _diff_reason: why || null,
        _vat_recoverable: rec,
      }),
    onSuccess: () => {
      toast.success("حُفظت تسوية الجهاز");
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const p = pv.data;
  return (
    <section className="space-y-3" aria-labelledby="pos">
      <h3 id="pos" className="font-bold">
        تسويات أجهزة نقاط البيع
      </h3>
      <p className="text-xs text-muted-foreground">
        العمولة لا تُنقص المبلغ المسدد من ولي الأمر؛ تُفصل فقط بين إجمالي التحصيل وصافي الإيداع
        البنكي. ضريبة العمولة لا تُعد ضريبة مدخلات قابلة للاسترداد إلا مع رقم مستند ضريبي موثق.
      </p>
      {canApprove && (
        <div className="space-y-3 rounded-2xl border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="pos-o">الجهاز</Label>
              <select
                id="pos-o"
                className={selectCls("w-full")}
                value={outlet}
                onChange={(e) => setOutlet(e.target.value)}
              >
                {pos.map((o) => (
                  <option key={o["id"]} value={o["id"]}>
                    {o["name"]} ({o["fee_pct"]}%
                    {Number(o["fee_fixed"]) ? ` + ${o["fee_fixed"]}` : ""})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="pos-d">اليوم</Label>
              <Input id="pos-d" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pos-r">مرجع الإيداع البنكي</Label>
              <Input id="pos-r" value={ref} onChange={(e) => setRef(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pos-f">رقم مستند العمولة الضريبي</Label>
              <Input id="pos-f" value={doc} onChange={(e) => setDoc(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pos-af">العمولة الفعلية من البنك</Label>
              <Input
                id="pos-af"
                type="number"
                step="0.01"
                value={af}
                onChange={(e) => setAf(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pos-av">ضريبة العمولة الفعلية</Label>
              <Input
                id="pos-av"
                type="number"
                step="0.01"
                value={av}
                onChange={(e) => setAv(e.target.value)}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="pos-why">سبب الفرق (إن وجد)</Label>
              <Input id="pos-why" value={why} onChange={(e) => setWhy(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-4">
              <input type="checkbox" checked={rec} onChange={(e) => setRec(e.target.checked)} />{" "}
              ضريبة العمولة قابلة للاسترداد (يتطلب مستندًا ضريبيًا مؤيدًا ومعاملة ضريبية معتمدة)
            </label>
          </div>
          {pv.isLoading ? (
            <LoadingState rows={1} />
          ) : pv.error ? (
            <ErrorState message={arabicError(pv.error)} />
          ) : (
            p && (
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
                {[
                  ["العمليات", String(p["txn_count"])],
                  ["إجمالي التحصيل", money(p["gross"])],
                  ["العمولة", money(p["fee"])],
                  ["ضريبة العمولة", money(p["fee_vat"])],
                  ["صافي الإيداع", money(p["net"])],
                  ...(p["fee_diff"] != null ? [["الفرق عن المتوقع", money(p["fee_diff"])]] : []),
                ].map(([a, b]) => (
                  <div key={a} className="rounded-lg bg-muted p-2">
                    <dt className="text-xs text-muted-foreground">{a}</dt>
                    <dd className="font-bold tabular-nums">{b}</dd>
                  </div>
                ))}
              </dl>
            )
          )}
          {p?.["existing"] ? (
            <p className="text-sm text-muted-foreground">هذا اليوم مسوّى مسبقًا.</p>
          ) : (
            <Button
              disabled={save.isPending || !p || !Number(p["txn_count"])}
              onClick={() => save.mutate()}
            >
              حفظ التسوية
            </Button>
          )}
        </div>
      )}
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs">
            <tr>
              {[
                "الجهاز",
                "اليوم",
                "العمليات",
                "الإجمالي",
                "العمولة",
                "الضريبة",
                "الصافي",
                "المرجع",
              ].map((h) => (
                <th key={h} className="p-2 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {settlements.map((x) => (
              <tr key={x["id"]} className="border-t">
                <td className="p-2">{x["outlet"]}</td>
                <td className="p-2 tabular-nums" dir="ltr">
                  {x["day"]}
                </td>
                <td className="p-2">{x["txn_count"]}</td>
                <td className="p-2 tabular-nums">{money(x["gross"])}</td>
                <td className="p-2 tabular-nums">{money(x["fee"])}</td>
                <td className="p-2 tabular-nums">
                  {money(x["fee_vat"])}
                  {x["fee_vat_recoverable"] ? (
                    ""
                  ) : (
                    <span className="block text-xs text-muted-foreground">غير قابلة للاسترداد</span>
                  )}
                </td>
                <td className="p-2 font-bold tabular-nums">{money(x["net"])}</td>
                <td className="p-2 text-xs">
                  {x["bank_ref"] ?? "—"}
                  {x["diff_status"] === "pending" ? (
                    <div className="mt-1">
                      فرق {money(x["fee_diff"])} — {x["diff_reason"]}{" "}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          call("sf_pos_diff_approve", {
                            _settlement: x["id"],
                          }).then(
                            () => {
                              toast.success("اعتُمد الفرق");
                              void qc.invalidateQueries({ queryKey: SF_KEY });
                            },
                            (e) => toast.error(arabicError(e)),
                          )
                        }
                      >
                        اعتماد الفرق
                      </Button>
                    </div>
                  ) : x["diff_status"] === "approved" ? (
                    <div className="mt-1 text-emerald-700">فرق معتمد {money(x["fee_diff"])}</div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!settlements.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">لا توجد تسويات بعد.</p>
        )}
      </div>
    </section>
  );
}

function DepositForm({
  s,
  banks,
  busy,
  onSave,
  onCancel,
}: {
  s: Row;
  banks: Row[];
  busy: boolean;
  onSave: (bank: string, amount: number, ref: string, on: string) => void;
  onCancel: () => void;
}) {
  const left = Number(s["counted"]) - Number(s["deposited"]);
  const [bank, setBank] = useState(String(banks[0]?.["id"] ?? ""));
  const [amount, setAmount] = useState(String(left));
  const [ref, setRef] = useState("");
  const [on, setOn] = useState(today());
  return (
    <section
      className="space-y-3 rounded-2xl border-2 border-primary/30 bg-card p-4"
      aria-labelledby="bxd"
    >
      <h3 id="bxd" className="font-bold">
        إيداع نقد {s["outlet"]} في البنك
      </h3>
      {!banks.length ? (
        <p className="text-sm text-destructive">
          لا يوجد حساب بنكي مهيأ لهذا الفرع في وسائل ومنافذ القبض.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="dp-b">الحساب البنكي</Label>
            <select
              id="dp-b"
              className={selectCls("w-full")}
              value={bank}
              onChange={(e) => setBank(e.target.value)}
            >
              {banks.map((b) => (
                <option key={b["id"]} value={b["id"]}>
                  {b["name"]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp-a">المبلغ (المتبقي {money(left)})</Label>
            <Input
              id="dp-a"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp-r">مرجع الإيداع</Label>
            <Input id="dp-r" value={ref} onChange={(e) => setRef(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp-d">تاريخ الإيداع</Label>
            <Input id="dp-d" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          disabled={
            busy || !bank || !(Number(amount) > 0) || Number(amount) > left || ref.trim().length < 2
          }
          onClick={() => onSave(bank, Number(amount), ref.trim(), on)}
        >
          تسجيل الإيداع
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          إلغاء
        </Button>
      </div>
    </section>
  );
}

function DepositMatching({ schoolId }: { schoolId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...SF_KEY, "deposit-match", schoolId],
    queryFn: async () => (await call("sf_deposit_reconcile", { _school: schoolId })) as Row,
  });
  const m = useMutation({
    mutationFn: ({ fn, args }: { fn: string; args: Row }) => call(fn, args),
    onSuccess: () => {
      toast.success("تم");
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const rows = (q.data?.["rows"] as Row[]) ?? [];
  const win = Number(q.data?.["window"] ?? 3);
  const match = async (r: Row, c: Row) => {
    const left = Math.min(Number(r["amount"]) - Number(r["matched"]), Number(c["left"]));
    const txt = await askText(`المبلغ المطابق من هذه الحركة (الحد الأقصى ${left})`, {
      ok: "مطابقة",
      initial: String(left),
    });
    if (!txt) return;
    m.mutate({
      fn: "sf_deposit_match",
      args: {
        _school: schoolId,
        _kind: r["kind"],
        _source: r["id"],
        _txn: c["id"],
        _amount: Number(txt),
      },
    });
  };
  return (
    <section className="space-y-2" aria-labelledby="dmt">
      <h3 id="dmt" className="font-bold">
        مطابقة الإيداعات مع كشف البنك
      </h3>
      <p className="text-xs text-muted-foreground">
        تُطابق صافي تسويات الأجهزة وإيداعات الصناديق مع العمليات الواردة في الحساب البنكي المرتبط
        خلال {win} يوم. تدعم المطابقة الجزئية وتوزيع التسوية على عدة حركات وعدة تسويات على حركة
        واحدة، دون تجاوز أي مبلغ. المطابقة لا تنشئ أي سداد جديد.
      </p>
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs">
              <tr>
                {[
                  "النوع",
                  "المنفذ",
                  "التاريخ",
                  "المبلغ الأصلي",
                  "المطابق",
                  "المتبقي",
                  "المطابقات / المرشحة",
                ].map((h) => (
                  <th key={h} className="p-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const ms = (r["matches"] as Row[]) ?? [];
                const cands = (r["candidates"] as Row[]) ?? [];
                const left = Number(r["amount"]) - Number(r["matched"]);
                return (
                  <tr key={`${r["kind"]}-${r["id"]}`} className="border-t align-top">
                    <td className="p-2 text-xs">
                      {r["kind"] === "pos" ? "تسوية جهاز" : "إيداع صندوق"}
                    </td>
                    <td className="p-2">{r["outlet"]}</td>
                    <td className="p-2 tabular-nums" dir="ltr">
                      {r["day"]}
                    </td>
                    <td className="p-2 tabular-nums">{money(r["amount"])}</td>
                    <td className="p-2 tabular-nums">{money(r["matched"])}</td>
                    <td className="p-2 tabular-nums">
                      {left === 0 ? "مطابقة كاملة" : money(left)}
                    </td>
                    <td className="space-y-1 p-2 text-xs">
                      {ms.map((mt) => (
                        <div key={mt["id"]} className="flex flex-wrap items-center gap-2">
                          <span className="text-emerald-700">
                            {money(mt["amount"])} — {mt["date"]} {mt["bank_ref"] ?? ""}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              const reason = await askText("سبب فك المطابقة", {
                                ok: "فك",
                              });
                              if (reason)
                                m.mutate({
                                  fn: "sf_deposit_unmatch",
                                  args: {
                                    _school: schoolId,
                                    _match: mt["id"],
                                    _reason: reason,
                                  },
                                });
                            }}
                          >
                            فك
                          </Button>
                        </div>
                      ))}
                      {left > 0 &&
                        (!r["account_id"] ? (
                          <span className="text-muted-foreground">المنفذ غير مرتبط بحساب بنكي</span>
                        ) : !cands.length ? (
                          <span className="text-muted-foreground">لا توجد حركة بنكية متاحة</span>
                        ) : (
                          cands.map((c) => (
                            <div key={c["id"]} className="flex flex-wrap items-center gap-2">
                              <span>
                                {c["date"]} · {money(c["amount"])} (المتاح {money(c["left"])}) ·{" "}
                                {c["bank_ref"] ?? c["description"] ?? ""}
                              </span>
                              <Button size="sm" onClick={() => void match(r, c)}>
                                مطابقة
                              </Button>
                            </div>
                          ))
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              لا توجد إيداعات أو تسويات بعد.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

const TS: Record<string, string> = {
  pending: "بانتظار الاستلام",
  received: "مستلم",
  rejected: "مرفوض",
};
/** Box-to-box transfers (sf_box_transfer / sf_box_transfer_decide): money movement only, never student revenue; receiver approves. */
function BoxTransfers({ schoolId, boxes }: { schoolId: string; boxes: Row[] }) {
  const qc = useQueryClient();
  const stageAdjustment = useServerFn(stageBoxAdjustment);
  const q = useQuery({
    queryKey: [...SF_KEY, "box-transfers", schoolId],
    queryFn: () => call("sf_box_transfers_list", { _school: schoolId }),
  });
  const m = useMutation({
    mutationFn: ({ fn, args }: { fn: string; args: Row }) => call(fn, args),
    onSuccess: () => {
      toast.success("تم الحفظ");
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const connections = (q.data?.["connections"] as Row[]) ?? [];
  const [conn, setConn] = useState("");
  const stage = useMutation({
    mutationFn: (adjustment: string) =>
      stageAdjustment({
        data: {
          school: schoolId,
          adjustment,
          connection: conn || String(connections[0]?.["id"] ?? ""),
        },
      }),
    onSuccess: () => {
      toast.success("جُهّز القيد كمعاينة محجوبة؛ لم يُرسل إلى وافق");
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const open = boxes.filter((b) => b["open"]);
  const [v, setV] = useState({ from: "", to: "", amount: "", ref: "" });
  const list = (q.data?.["transfers"] as Row[]) ?? [];
  const adjustments = (q.data?.["adjustments"] as Row[]) ?? [];
  return (
    <section aria-labelledby="bxt" className="space-y-3 rounded-2xl border bg-card p-4">
      <h3 id="bxt" className="font-bold">
        التحويل بين الصناديق
      </h3>
      <p className="text-xs text-muted-foreground">
        حركة أموال بين صندوقين مفتوحين؛ لا تُعد إيرادًا أو سدادًا للطالب. يعتمد الاستلام موظف
        الصندوق المستلم، لا المرسل.
      </p>
      {open.length >= 2 ? (
        <div className="grid gap-2 sm:grid-cols-5">
          <div className="space-y-1">
            <Label htmlFor="bt-from">من صندوق</Label>
            <select
              id="bt-from"
              className={selectCls("w-full")}
              value={v.from}
              onChange={(e) => setV({ ...v, from: e.target.value })}
            >
              <option value="">اختر</option>
              {open.map((b) => (
                <option key={b["id"]} value={(b["open"] as Row)["id"]}>
                  {b["name"]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="bt-to">إلى صندوق</Label>
            <select
              id="bt-to"
              className={selectCls("w-full")}
              value={v.to}
              onChange={(e) => setV({ ...v, to: e.target.value })}
            >
              <option value="">اختر</option>
              {open
                .filter((b) => (b["open"] as Row)["id"] !== v.from)
                .map((b) => (
                  <option key={b["id"]} value={b["id"]}>
                    {b["name"]}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="bt-amt">المبلغ</Label>
            <Input
              id="bt-amt"
              type="number"
              min="0"
              step="0.01"
              value={v.amount}
              onChange={(e) => setV({ ...v, amount: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="bt-ref">المرجع</Label>
            <Input
              id="bt-ref"
              value={v.ref}
              onChange={(e) => setV({ ...v, ref: e.target.value })}
            />
          </div>
          <div className="flex items-end">
            <Button
              disabled={m.isPending || !v.from || !v.to || !v.amount || !v.ref}
              onClick={() =>
                m.mutate(
                  {
                    fn: "sf_box_transfer",
                    args: {
                      _from: v.from,
                      _to_outlet: v.to,
                      _amount: Number(v.amount),
                      _ref: v.ref,
                    },
                  },
                  {
                    onSuccess: () => setV({ from: "", to: "", amount: "", ref: "" }),
                  },
                )
              }
            >
              تحويل
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">يلزم صندوقان مفتوحان على الأقل للتحويل.</p>
      )}
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : list.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                {["التاريخ", "من", "إلى", "المبلغ", "المرجع", "المرسل", "الحالة", "إجراء"].map(
                  (h) => (
                    <th key={h} className="p-2 text-start">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t["id"]} className="border-t text-xs">
                  <td className="p-2">{String(t["sent_at"]).slice(0, 16).replace("T", " ")}</td>
                  <td className="p-2">{t["from"]}</td>
                  <td className="p-2">{t["to"]}</td>
                  <td className="p-2">{money(t["amount"])}</td>
                  <td className="p-2">{t["ref"]}</td>
                  <td className="p-2">{t["sender"] ?? "—"}</td>
                  <td className="p-2">
                    {TS[t["status"]] ?? t["status"]}
                    {t["reason"] ? ` — ${t["reason"]}` : ""}
                  </td>
                  <td className="p-2">
                    {t["can_decide"] ? (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          onClick={() =>
                            m.mutate({
                              fn: "sf_box_transfer_decide",
                              args: { _id: t["id"], _accept: true },
                            })
                          }
                        >
                          اعتماد الاستلام
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void (async () => {
                              const r = await askText("سبب رفض الاستلام", {
                                ok: "رفض",
                              });
                              if (r)
                                m.mutate({
                                  fn: "sf_box_transfer_decide",
                                  args: {
                                    _id: t["id"],
                                    _accept: false,
                                    _reason: r,
                                  },
                                });
                            })()
                          }
                        >
                          رفض
                        </Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">لا توجد تحويلات.</p>
      )}
      <div className="space-y-2 border-t pt-3">
        <h4 className="font-bold">تصحيحات الجلسات المعتمدة</h4>
        <p className="text-xs text-muted-foreground">
          كل تصحيح سجل إضافي مستقل؛ قيم الجلسة الأصلية وسجل التدقيق محفوظان. تجهيز القيد يعني معاينة
          محجوبة فقط، وليس إرسالًا إلى وافق.
        </p>
        {connections.length > 1 && (
          <div className="max-w-sm space-y-1">
            <Label htmlFor="ba-conn">اتصال المعاينة</Label>
            <select
              id="ba-conn"
              className={selectCls("w-full")}
              value={conn || String(connections[0]?.["id"] ?? "")}
              onChange={(e) => setConn(e.target.value)}
            >
              {connections.map((c) => (
                <option key={c["id"]} value={c["id"]}>
                  {c["name"]}
                </option>
              ))}
            </select>
          </div>
        )}
        {adjustments.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  {[
                    "الصندوق",
                    "المتوقع الأصلي",
                    "المعدود الأصلي",
                    "الفرق الأصلي",
                    "التصحيح",
                    "السبب",
                    "القيد",
                  ].map((h) => (
                    <th key={h} className="p-2 text-start">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {adjustments.map((a) => (
                  <tr key={a["id"]} className="border-t text-xs">
                    <td className="p-2">{a["outlet"]}</td>
                    <td className="p-2">{money(a["original_expected"])}</td>
                    <td className="p-2">{money(a["original_counted"])}</td>
                    <td className="p-2">{money(a["original_difference"])}</td>
                    <td className="p-2 font-bold">{money(a["amount"])}</td>
                    <td className="p-2">{a["reason"]}</td>
                    <td className="p-2">
                      {a["operation"] ? (
                        <span>
                          {a["operation_state"] === "blocked"
                            ? "معاينة محجوبة — لم تُرسل"
                            : a["operation_state"]}
                          {a["external_send"] ? " — أُرسل" : ""}
                        </span>
                      ) : a["can_stage"] ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={stage.isPending || !connections.length}
                          onClick={() => stage.mutate(String(a["id"]))}
                        >
                          تجهيز قيد التصحيح
                        </Button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">لا توجد تصحيحات محاسبية.</p>
        )}
      </div>
    </section>
  );
}
