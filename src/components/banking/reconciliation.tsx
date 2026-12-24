import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Landmark } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageSections } from "@/components/ui/page-sections";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Panel, Toolbar, TableCard, Field, TH, TD, TR } from "@/components/procurement/ui";
import { bankLogoUrl } from "@/lib/banking/statement.functions";
import { ImportWizard } from "./import-wizard";
import { ClaimsReview } from "./claims-review";
import { MatchingCenter, PayerAccounts, MatchingSettings } from "./matching";
import {
  FinancialApproval,
  BankSettlement,
  OperationTracker,
  useFinancialCapabilities,
} from "./financial-workspace";
import {
  collectPages,
  serializeFilters,
  TRANSACTION_COLUMNS,
  SORTS,
  TABS,
  DIRECTION_LABELS,
  STATUS_LABELS,
  type Tab,
  type Filters,
  type Account,
  type Page,
  type Transaction,
  type Overview,
  type ImportBatch,
  type TransactionDetail,
} from "./reconciliation-model";

export async function reconciliationRpc<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw error;
  return data as T;
}
const money = (value: string | number) =>
  new Intl.NumberFormat("ar-SA-u-nu-latn", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value));
const day = (value: string | null) => (value ? value.replace("T", " ").slice(0, 16) : "—");
function BankLogo({
  orgId,
  bankId,
  path,
  name,
}: {
  orgId: string;
  bankId: string;
  path: string | null;
  name: string;
}) {
  const fn = useServerFn(bankLogoUrl);
  const q = useQuery({
    queryKey: ["bank-logo", orgId, bankId, path],
    enabled: !!path,
    staleTime: 45_000,
    queryFn: () => fn({ data: { org_id: orgId, bank_id: bankId } }),
  });
  return q.data?.url ? (
    <img
      src={q.data.url}
      alt={`شعار ${name}`}
      className="size-8 rounded-md border bg-card object-contain"
    />
  ) : (
    <span className="grid size-8 place-items-center rounded-md border bg-muted">
      <Landmark className="size-4" />
    </span>
  );
}
export function Reconciliation({
  orgId,
  schoolId,
  tab,
  onTab,
  canImport,
  owner = false,
}: {
  orgId: string;
  schoolId: string;
  tab: Tab;
  onTab: (t: Tab) => void;
  canImport: boolean;
  owner?: boolean;
}) {
  const qc = useQueryClient();
  const [filters, setFilters] = useState<Filters>({});
  const [selected, setSelected] = useState<{
    kind: "transaction" | "import";
    id: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState("");
  const financial = useFinancialCapabilities(schoolId);
  let serialized: Record<string, string | number> = {},
    filterError = "";
  try {
    serialized = serializeFilters(filters);
  } catch (e) {
    filterError = (e as Error).message;
  }
  const accounts = useQuery({
    queryKey: ["bank-recon", schoolId, "accounts"],
    enabled: ![
      "claims",
      "matching",
      "payers",
      "settings",
      "financial",
      "settlement",
      "operations",
    ].includes(tab),
    queryFn: () =>
      reconciliationRpc<Account[]>("bank_recon_accounts", {
        _school: schoolId,
      }),
  });
  const overview = useQuery({
    queryKey: ["bank-recon", schoolId, "overview", serialized],
    enabled: tab === "overview" && !filterError,
    queryFn: () =>
      reconciliationRpc<Overview>("bank_recon_overview", {
        _school: schoolId,
        _f: serialized,
      }),
  });
  const rows = useQuery({
    queryKey: ["bank-recon", schoolId, "transactions", serialized],
    enabled: tab === "transactions" && !filterError,
    queryFn: () =>
      reconciliationRpc<Page<Transaction>>("bank_recon_transactions", {
        _school: schoolId,
        _f: serialized,
      }),
  });
  const imports = useQuery({
    queryKey: ["bank-recon", schoolId, "imports", serialized],
    enabled: tab === "imports" && !filterError,
    queryFn: () =>
      reconciliationRpc<ImportBatch[]>("bank_recon_imports", {
        _school: schoolId,
        _f: serialized,
      }),
  });
  const detail = useQuery<TransactionDetail | { rows: Record<string, unknown>[] }>({
    queryKey: ["bank-recon", schoolId, "detail", selected],
    enabled: !!selected,
    queryFn: async () => {
      const current = selected;
      if (!current) throw new Error("لا يوجد سجل محدد");
      return current.kind === "transaction"
        ? reconciliationRpc<TransactionDetail>("bank_recon_transaction", {
            _school: schoolId,
            _id: current.id,
          })
        : reconciliationRpc<{ rows: Record<string, unknown>[] }>("bank_recon_import_detail", {
            _school: schoolId,
            _id: current.id,
          });
    },
  });
  function update(key: keyof Filters, value: string | number) {
    setFilters((f) => ({
      ...f,
      [key]: value,
      page: 1,
      ...(key === "bank" ? { account: "" } : {}),
    }));
    setSelected(null);
  }
  async function exportAll() {
    setActionError("");
    setExporting(true);
    try {
      const data = await collectPages<Transaction>(
        (f) =>
          reconciliationRpc("bank_recon_transactions", {
            _school: schoolId,
            _f: f,
          }),
        filters,
      );
      const xlsx = await import("xlsx"),
        sheet = xlsx.utils.aoa_to_sheet([
          TRANSACTION_COLUMNS.map(([, title]) => title),
          ...data.map((r) => TRANSACTION_COLUMNS.map(([key]) => r[key] ?? "")),
        ]);
      const book = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(book, sheet, "الحركات البنكية");
      xlsx.writeFile(book, "bank-transactions.xlsx");
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  const items = [
    { value: "overview" as const, label: "نظرة عامة" },
    { value: "transactions" as const, label: "الحركات البنكية" },
    { value: "import" as const, label: "استيراد كشوف الحسابات" },
    { value: "imports" as const, label: "سجل الاستيراد" },
    { value: "claims" as const, label: "طلبات إثبات الحوالات" },
    { value: "matching" as const, label: "المطابقة والتعارضات" },
    { value: "payers" as const, label: "حسابات المحولين الموثقة" },
    ...(owner ? [{ value: "settings" as const, label: "إعدادات المطابقة" }] : []),
    ...(financial.data?.enabled
      ? [
          ...(financial.data.view
            ? [
                { value: "financial" as const, label: "الاعتماد المالي" },
                { value: "operations" as const, label: "تتبع العمليات" },
              ]
            : []),
          ...(financial.data.settlement
            ? [{ value: "settlement" as const, label: "التسوية البنكية" }]
            : []),
        ]
      : []),
  ];
  return (
    <div dir="rtl" className="space-y-4">
      <PageSections
        label="أقسام المطابقة البنكية"
        value={tab}
        items={items}
        onValueChange={(t) => {
          setSelected(null);
          onTab(t);
        }}
      />
      <p className="rounded-xl border bg-muted/40 p-3 text-sm">
        الحركة البنكية ليست تحصيلًا للطلاب؛ تُسجل السدادات وسندات القبض بعد الاعتماد المالي فقط.
      </p>
      {![
        "import",
        "claims",
        "matching",
        "payers",
        "settings",
        "financial",
        "settlement",
        "operations",
      ].includes(tab) && (
        <Toolbar
          actions={
            tab === "transactions" ? (
              <Button disabled={exporting || !!filterError} onClick={() => void exportAll()}>
                {exporting ? "جارٍ تجهيز الملف…" : "تصدير Excel"}
              </Button>
            ) : undefined
          }
        >
          <Field label="البنك">
            <select
              aria-label="تصفية حسب البنك"
              className={selectCls()}
              value={filters.bank ?? ""}
              onChange={(e) => update("bank", e.target.value)}
            >
              <option value="">الكل</option>
              {Array.from(new Map((accounts.data ?? []).map((a) => [a.bank_id, a.bank_name]))).map(
                ([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ),
              )}
            </select>
          </Field>
          <Field label="الحساب">
            <select
              aria-label="تصفية حسب الحساب"
              className={selectCls()}
              value={filters.account ?? ""}
              onChange={(e) => update("account", e.target.value)}
            >
              <option value="">الكل</option>
              {accounts.data
                ?.filter((a) => !filters.bank || a.bank_id === filters.bank)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.beneficiary} — {a.iban}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="من تاريخ">
            <Input
              aria-label="من تاريخ"
              type="date"
              value={filters.from ?? ""}
              onChange={(e) => update("from", e.target.value)}
            />
          </Field>
          <Field label="إلى تاريخ">
            <Input
              aria-label="إلى تاريخ"
              type="date"
              value={filters.to ?? ""}
              onChange={(e) => update("to", e.target.value)}
            />
          </Field>
          <Field label="نوع الحركة">
            <select
              aria-label="نوع الحركة"
              className={selectCls()}
              value={filters.direction ?? ""}
              onChange={(e) => update("direction", e.target.value)}
            >
              <option value="">الكل</option>
              {Object.entries(DIRECTION_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="المصدر">
            <select
              aria-label="مصدر الحركة"
              className={selectCls()}
              value={filters.source ?? ""}
              onChange={(e) => update("source", e.target.value)}
            >
              <option value="">الكل</option>
              <option value="xlsx">Excel</option>
              <option value="csv">CSV</option>
              <option value="statement">كشف حساب</option>
              <option value="api">API مستقبلًا</option>
              <option value="mock">محاكي الاختبار</option>
            </select>
          </Field>
          <Field label="الحالة">
            <select
              aria-label="حالة الحركة"
              className={selectCls()}
              value={filters.status ?? ""}
              onChange={(e) => update("status", e.target.value)}
            >
              <option value="">الكل</option>
              {["received", "verifying", "confirmed", "reversed", "returned"].map((k) => (
                <option key={k} value={k}>
                  {STATUS_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          {tab === "transactions" && (
            <Field label="بحث">
              <Input
                aria-label="بحث بالمرجع أو اسم المحول أو المبلغ"
                placeholder="مرجع، اسم محول أو مبلغ"
                value={filters.q ?? ""}
                onChange={(e) => update("q", e.target.value)}
              />
            </Field>
          )}
          {tab === "transactions" && (
            <>
              <Field label="ترتيب العمود">
                <select
                  aria-label="ترتيب العمود"
                  className={selectCls()}
                  value={filters.sort ?? "received_at"}
                  onChange={(e) => update("sort", e.target.value)}
                >
                  {SORTS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="الاتجاه">
                <select
                  aria-label="اتجاه الترتيب"
                  className={selectCls()}
                  value={filters.order ?? "desc"}
                  onChange={(e) => update("order", e.target.value)}
                >
                  <option value="desc">تنازلي</option>
                  <option value="asc">تصاعدي</option>
                </select>
              </Field>
            </>
          )}
        </Toolbar>
      )}
      {(actionError || filterError) && (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
        >
          {actionError || filterError}
        </p>
      )}
      {tab === "overview" &&
        (overview.isPending ? (
          <LoadingState />
        ) : overview.error ? (
          <ErrorState message="تعذر تحميل المؤشرات" onRetry={() => overview.refetch()} />
        ) : (
          overview.data && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ["إجمالي الحوالات الواردة", money(overview.data.incoming)],
                  ["إجمالي الحركات الصادرة", money(overview.data.outgoing)],
                  ["المعكوسة والمرتجعة", money(overview.data.reversed_returned)],
                  ["عدد الحركات", overview.data.transactions],
                  ["غير المطابقة", overview.data.unmatched],
                  ["قيد التحقق", overview.data.review],
                  ["عمليات الاستيراد", overview.data.imports],
                  ["آخر استيراد", day(overview.data.last_import)],
                  ["الحسابات المسجلة", overview.data.accounts],
                ].map(([label, value]) => (
                  <Panel key={String(label)} title={String(label)}>
                    <p className="text-2xl font-bold tabular-nums">{String(value)}</p>
                  </Panel>
                ))}
              </div>
            </div>
          )
        ))}
      {tab === "transactions" &&
        (rows.isPending ? (
          <LoadingState />
        ) : rows.error ? (
          <ErrorState message="تعذر تحميل الحركات" onRetry={() => rows.refetch()} />
        ) : (
          <>
            <TableCard caption={`النتائج المصرح بها: ${rows.data?.total ?? 0}`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] text-sm">
                  <thead>
                    <tr>
                      {[...TRANSACTION_COLUMNS.map(([, l]) => l), "تفاصيل"].map((l) => (
                        <th className={TH} key={l}>
                          {l}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.data?.rows.map((r) => (
                      <tr key={r.id} className={TR}>
                        <td className={TD}>
                          <div className="flex items-center gap-2">
                            <BankLogo
                              orgId={orgId}
                              bankId={
                                accounts.data?.find((a) => a.id === r.account_id)?.bank_id ?? ""
                              }
                              path={r.logo_path}
                              name={r.bank_name}
                            />
                            {r.bank_name}
                          </div>
                        </td>
                        {TRANSACTION_COLUMNS.slice(1).map(([key]) => (
                          <td className={TD} key={key}>
                            {key === "amount"
                              ? money(r.amount)
                              : key === "direction"
                                ? DIRECTION_LABELS[r.direction]
                                : key === "status" || key === "match_status"
                                  ? (STATUS_LABELS[r[key]] ?? r[key])
                                  : key === "received_at"
                                    ? day(r[key])
                                    : (r[key] ?? "—")}
                          </td>
                        ))}
                        <td className={TD}>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelected({ kind: "transaction", id: r.id })}
                          >
                            عرض
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!rows.data?.rows.length && <EmptyState title="لا توجد حركات مطابقة" />}
            </TableCard>
            <div className="flex items-center justify-center gap-3">
              <Button
                variant="outline"
                disabled={(filters.page ?? 1) <= 1}
                onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))}
              >
                السابق
              </Button>
              <span>صفحة {filters.page ?? 1}</span>
              <Button
                variant="outline"
                disabled={
                  !rows.data || (filters.page ?? 1) * (filters.page_size ?? 25) >= rows.data.total
                }
                onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))}
              >
                التالي
              </Button>
            </div>
          </>
        ))}
      {tab === "import" &&
        (canImport ? (
          accounts.isPending ? (
            <LoadingState />
          ) : (
            <ImportWizard
              orgId={orgId}
              accounts={accounts.data ?? []}
              onSuccess={() =>
                void qc.invalidateQueries({
                  queryKey: ["bank-recon", schoolId],
                })
              }
            />
          )
        ) : (
          <EmptyState title="لا تملك صلاحية استيراد كشوف الحسابات" />
        ))}
      {tab === "claims" && <ClaimsReview schoolId={schoolId} />}
      {tab === "matching" && <MatchingCenter schoolId={schoolId} />}
      {["financial", "settlement", "operations"].includes(tab) &&
        (!financial.data?.enabled ? (
          <EmptyState title="العمليات المالية البنكية غير مفعلة" />
        ) : tab === "financial" ? (
          <FinancialApproval schoolId={schoolId} />
        ) : tab === "settlement" ? (
          <BankSettlement schoolId={schoolId} />
        ) : (
          <OperationTracker orgId={orgId} schoolId={schoolId} />
        ))}
      {tab === "payers" && <PayerAccounts schoolId={schoolId} />}
      {tab === "settings" &&
        (owner ? (
          <MatchingSettings orgId={orgId} />
        ) : (
          <EmptyState title="إعدادات المطابقة لمدير النظام فقط" />
        ))}
      {tab === "imports" &&
        (imports.isPending ? (
          <LoadingState />
        ) : imports.error ? (
          <ErrorState message="تعذر تحميل سجل الاستيراد" onRetry={() => imports.refetch()} />
        ) : !imports.data?.length ? (
          <EmptyState title="لا توجد عمليات استيراد" />
        ) : (
          <TableCard>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-sm">
                <thead>
                  <tr>
                    {[
                      "العملية",
                      "الملف",
                      "البنك والحساب",
                      "المستخدم",
                      "الوقت",
                      "الصفوف",
                      "جديدة",
                      "مكررة",
                      "مرفوضة",
                      "الحالة",
                      "القالب",
                      "",
                    ].map((l) => (
                      <th className={TH} key={l}>
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {imports.data.map((i) => (
                    <tr key={i.id} className={TR}>
                      <td className={TD} dir="ltr">
                        {i.id.slice(0, 8)}
                      </td>
                      <td className={TD}>{i.file_name}</td>
                      <td className={TD}>
                        {i.bank}
                        <br />
                        <span dir="ltr">{i.account}</span>
                      </td>
                      <td className={TD}>{i.user ?? "—"}</td>
                      <td className={TD}>{day(i.at)}</td>
                      <td className={TD}>{i.rows_total}</td>
                      <td className={TD}>{i.rows_new}</td>
                      <td className={TD}>{i.rows_duplicate}</td>
                      <td className={TD}>{i.rows_rejected}</td>
                      <td className={TD}>
                        <Badge variant={i.status === "completed" ? "default" : "outline"}>
                          {STATUS_LABELS[i.status] ?? i.status}
                        </Badge>
                      </td>
                      <td className={TD}>
                        {i.template ? `${i.template} — إصدار ${i.template_version}` : "—"}
                      </td>
                      <td className={TD}>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelected({ kind: "import", id: i.id })}
                        >
                          التفاصيل
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TableCard>
        ))}
      {selected && (
        <Panel
          title="تفاصيل للقراءة فقط"
          actions={
            <Button variant="ghost" onClick={() => setSelected(null)}>
              إغلاق
            </Button>
          }
        >
          {detail.isPending ? (
            <LoadingState />
          ) : detail.error ? (
            <ErrorState message="تعذر تحميل التفاصيل" />
          ) : (
            detail.data &&
            (selected.kind === "transaction" ? (
              <TransactionFacts data={detail.data as TransactionDetail} />
            ) : (
              <div className="space-y-2">
                {(detail.data as { rows: Record<string, unknown>[] }).rows.map((r, i) => (
                  <Facts key={i} value={r} />
                ))}
              </div>
            ))
          )}
        </Panel>
      )}
    </div>
  );
}
function TransactionFacts({ data }: { data: TransactionDetail }) {
  return (
    <div className="space-y-4">
      <Facts value={data.transaction as unknown as Record<string, unknown>} />
      <Panel title="جميع مصادر الاستلام">
        {data.sources.length ? (
          data.sources.map((s, i) => <Facts key={i} value={s} />)
        ) : (
          <p>لا توجد مصادر إضافية.</p>
        )}
      </Panel>
      <Panel title="سجل التغييرات">
        {data.events.length ? (
          data.events.map((e, i) => <Facts key={i} value={e} />)
        ) : (
          <p>لا توجد تغييرات.</p>
        )}
      </Panel>
      {data.original && (
        <Panel title="الحركة الأصلية المرتبطة">
          <Facts value={data.original} />
        </Panel>
      )}
    </div>
  );
}
function Facts({ value }: { value: Record<string, unknown> }) {
  return (
    <dl className="grid gap-3 border-b p-3 last:border-0 sm:grid-cols-2">
      {Object.entries(value)
        .filter(([k]) => k !== "logo_path")
        .map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd
              className="whitespace-pre-wrap break-words text-sm"
              dir={typeof v === "string" && /^[A-Z0-9*-]+$/i.test(v) ? "ltr" : undefined}
            >
              {typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "—")}
            </dd>
          </div>
        ))}
    </dl>
  );
}
