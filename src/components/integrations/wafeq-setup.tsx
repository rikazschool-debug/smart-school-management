import { wafeqRecord, wafeqText } from "@/lib/wafeq-display";
import { WafeqSection as Card, WafeqEditor, WafeqActions } from "./wafeq-ui";
import { useEffect, useRef, useState } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { wafeqSearch } from "@/lib/wafeq-model";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "./shared";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ask, askText } from "@/components/confirm";
import { SELECT } from "@/components/ui/native-select";
import {
  MAPPING_LABELS,
  type MappingField,
  type MappingKind,
  type WafeqResource,
} from "@/lib/wafeq-model";
import {
  compatibleMappingOptions,
  mappingCategory,
  mappingFields,
  mappingValues,
  mappingKindOf,
  mappingSourceLabel,
  mappingState,
  paymentAccountOptions,
  referenceEmptyReason,
  referenceOption,
  type WafeqSetupItem,
} from "@/lib/wafeq-setup";
import { PRIVATE_EDUCATION_CITIZEN_REASON, TAX_SCHEMA_VERSION } from "@/lib/wafeq/tax";
import {
  cancelWafeqSchoolLink,
  getWafeqSetupSources,
  setWafeqMappingState,
} from "@/lib/wafeq.functions";
import { WafeqSearchPick, type SearchOption } from "./wafeq-search-pick";
import { repairKind, resolveMappingRepair } from "./wafeq-repair-target";

type Row = Record<string, unknown>;
const list = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];
const idOf = (row: Row) => String(row?.["wafeq_id"] ?? row?.["external_id"] ?? row?.["id"] ?? "");
type Run = (work: () => Promise<unknown>, message?: string) => Promise<void>;
type Refs = (resource: WafeqResource) => Row[];

function stateBadge(row: Row) {
  const state = mappingState(row);
  return (
    <Badge
      cls={
        state["key"] === "approved"
          ? "bg-success/15 text-success"
          : state["key"] === "cancelled" || state["key"] === "disabled"
            ? "bg-destructive/15 text-destructive"
            : undefined
      }
    >
      {state["label"]}
    </Badge>
  );
}
function optionsFor(field: MappingField, kind: MappingKind, refs: Refs): SearchOption[] {
  const source =
    kind === "payment" && field["key"] === "account_id"
      ? paymentAccountOptions([...refs("paymentAccounts"), ...refs("accounts")])
      : compatibleMappingOptions(field, refs(field.resource));
  return source.map(referenceOption).filter((option) => option["id"]);
}
function targetSummary(mapping: Row, refs: Refs): string {
  const kind = mappingKindOf(mapping);
  const values = wafeqRecord(mapping["value"]);
  return (
    mappingFields(kind, String(mapping["key"]))
      .flatMap((field) => {
        const value = String(values[field["key"]] ?? "");
        if (!value) return [];
        const option = optionsFor(field, kind, refs).find((item) => item["id"] === value);
        return [`${field["label"]}: ${option?.["label"] ?? "مرجع سابق محفوظ"}`];
      })
      .join(" · ") || "لا توجد مراجع إضافية"
  );
}

export function WafeqSetupProgress({ readiness }: { readiness: Row }) {
  const percent = Math.max(0, Math.min(100, Number(readiness?.["setup_percent"] ?? 0)));
  const missing = list(readiness?.["missing_setup"]);
  return (
    <Card title="اكتمال الإعداد المحاسبي">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          {Number(readiness?.["setup_done"] ?? 0)} من {Number(readiness?.["setup_required"] ?? 0)}{" "}
          عناصر مكتملة
        </span>
        <strong aria-label={`نسبة اكتمال الإعداد ${percent}%`}>{percent}%</strong>
      </div>
      <div
        role="progressbar"
        aria-label="نسبة اكتمال الإعداد"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
      </div>
      {readiness?.["setup_complete"] === true ? (
        <p className="mt-3 text-sm text-success">
          الإعداد مكتمل. حالة الإرسال مستقلة وتظهر في موجز الاتصال من المصدر الحالي.
        </p>
      ) : (
        <div className="mt-3">
          <p className="mb-2 text-sm font-semibold">العناصر الناقصة</p>
          {missing.length ? (
            <ul className="grid max-h-56 gap-1 overflow-auto text-sm text-muted-foreground">
              {missing.map((item, index) => (
                <li key={`${item["code"]}:${item["school_id"] ?? ""}:${index}`}>
                  • {String(item["label"] ?? "عنصر يحتاج مراجعة")}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">راجع السياسات المحاسبية غير المعتمدة.</p>
          )}
        </div>
      )}
    </Card>
  );
}

export function WafeqMappingManager({
  orgId,
  connectionId,
  kinds,
  mappings,
  schools,
  refs,
  disabled,
  onSave,
  run,
}: {
  orgId: string;
  connectionId: string;
  kinds: MappingKind[];
  mappings: Row[];
  schools: Row[];
  refs: Refs;
  disabled: boolean;
  onSave: (payload: Row) => Promise<void>;
  run: Run;
}) {
  const filters = wafeqSearch(useSearch({ strict: false }) as Record<string, unknown>);
  const requestedSchool = schools.some((s) => s["id"] === filters.wf_school)
    ? filters.wf_school
    : "";
  const requestedKey = filters.wf_filter?.startsWith("missing:")
    ? filters.wf_filter.slice(8).replace(/^mapping:/, "")
    : "";
  const getSources = useServerFn(getWafeqSetupSources);
  const changeState = useServerFn(setWafeqMappingState);
  const [kind, setKind] = useState<MappingKind>(repairKind(requestedKey, kinds) ?? kinds[0]!);
  const [schoolId, setSchoolId] = useState(String(requestedSchool || schools[0]?.["id"] || ""));
  const [yearId, setYearId] = useState("");
  const [source, setSource] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [approved, setApproved] = useState(false);
  const [editing, setEditing] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [repairMessage, setRepairMessage] = useState("");
  const openedRepair = useRef("");
  const catalog = useQuery({
    queryKey: ["wafeq-setup", orgId, connectionId, kind, schoolId, yearId],
    enabled: !!schoolId,
    queryFn: () =>
      getSources({
        data: { orgId, connectionId, kind, schoolId, yearId: yearId || null },
      }),
  });
  const sources: WafeqSetupItem[] = list(catalog.data?.items).map((item) => ({
    ...item,
    id: String(item["key"] ?? item["id"]),
    label: String(item["label"]),
  }));
  const years = list(catalog.data?.years);
  const filtered = mappings.filter(
    (mapping) =>
      kinds.includes(mappingKindOf(mapping)) &&
      (!requestedSchool || mapping["school_id"] === requestedSchool) &&
      (!requestedKey || String(mapping["key"]) === requestedKey),
  );
  const schoolName = (id: string) =>
    String(schools.find((school) => school["id"] === id)?.["name"] ?? "كل المدارس / ربط سابق");
  const sourceOptions: SearchOption[] = sources.map((item) => ({
    id: String(item["key"]),
    label: item["label"],
    secondary: item.secondary,
    keywords: `${wafeqText(item["label"])} ${item.secondary ?? ""}`,
  }));

  function reset(nextKind = kind) {
    setEditorOpen(true);
    setEditing("");
    setKind(nextKind);
    setSource("");
    setValues({});
    setApproved(false);
    setYearId("");
  }
  function load(mapping: Row) {
    setEditorOpen(true);
    const nextKind = mappingKindOf(mapping);
    setEditing(String(mapping["id"]));
    setKind(nextKind);
    setSchoolId(String(mapping["school_id"] ?? schools[0]?.["id"] ?? ""));
    setYearId("");
    setSource(String(mapping["key"]));
    setValues({ ...(mapping["value"] ?? {}) });
    setApproved(mapping["approved"] === true);
  }
  useEffect(() => {
    if (!requestedKey || !requestedSchool) return;
    const targetKind = repairKind(requestedKey, kinds);
    if (!targetKind) {
      setRepairMessage("البند لا يخص هذا المحرر؛ لم يُفتح تعيين آخر.");
      return;
    }
    if (kind !== targetKind) {
      setKind(targetKind);
      setSchoolId(requestedSchool);
      return;
    }
    if (schoolId !== requestedSchool) {
      setSchoolId(requestedSchool);
      return;
    }
    if (catalog.isPending) return;
    const signature = `${connectionId}:${requestedSchool}:${requestedKey}`;
    if (openedRepair.current === signature) return;
    if (catalog.isError) {
      setRepairMessage("تعذر قراءة البند المطلوب؛ لم يُفتح تعيين آخر.");
      return;
    }
    const target = resolveMappingRepair(requestedKey, requestedSchool, kinds, mappings, sources);
    if (target.state === "unavailable" || target.state === "ambiguous") {
      setRepairMessage(
        target.state === "ambiguous"
          ? "أكثر من تعيين للسجل نفسه؛ راجع التعيينات المعروضة دون اختيار تلقائي."
          : "البند لم يعد متاحًا ضمن المصادر المصرح بها؛ عد إلى المتابعة لتحديث حالته.",
      );
      return;
    }
    openedRepair.current = signature;
    if (disabled) {
      setRepairMessage("المعالجة تتطلب مدير النظام؛ صلاحيتك الحالية للعرض فقط.");
      return;
    }
    if (target.state === "existing") {
      load(target.mapping);
      setRepairMessage(
        target.mapping["approved"] === true
          ? "يوجد تعيين معتمد لهذا البند؛ راجع سبب النقص وحالته الحالية قبل التعديل."
          : "فُتح التعيين المطلوب بقيمه المحفوظة، دون حفظ أو اعتماد جديد.",
      );
    } else {
      setEditing("");
      setSource(requestedKey);
      setValues({});
      setApproved(false);
      setEditorOpen(true);
      setRepairMessage("فُتح مصدر البند المطلوب فقط؛ اختر الحساب بنفسك ثم احفظ واعتمد صراحة.");
    }
  }, [
    requestedKey,
    requestedSchool,
    kind,
    schoolId,
    catalog.isPending,
    catalog.isError,
    catalog.data,
    mappings,
    disabled,
    connectionId,
  ]);
  async function action(mapping: Row, action: "disable" | "enable" | "cancel") {
    if (action === "enable") {
      await run(async () => {
        if (await ask("إعادة تفعيل هذا التعيين؟"))
          await changeState({
            data: {
              orgId,
              id: String(mapping["id"]),
              action,
              reason: "إعادة تفعيل معتمدة من مدير النظام",
            },
          });
      }, "أُعيد تفعيل التعيين");
      return;
    }
    await run(
      async () => {
        const reason = await askText(
          action === "disable" ? "سبب تعطيل التعيين مؤقتًا" : "سبب إلغاء التعيين مع حفظ تاريخه",
          { required: true },
        );
        if (reason === null) return;
        if (
          action === "cancel" &&
          !(await ask(
            "سيمنع الإلغاء استخدام هذا التعيين لاحقًا مع بقاء سجلاته ولقطاته السابقة. متابعة؟",
            { destructive: true },
          ))
        )
          return;
        await changeState({
          data: { orgId, id: String(mapping["id"]), action, reason },
        });
      },
      action === "disable" ? "عُطّل التعيين مؤقتًا" : "أُلغي التعيين وبقي سجله محفوظًا",
    );
  }
  const fieldOptions = (field: MappingField) => optionsFor(field, kind, refs);
  const valid =
    !!source &&
    !!schoolId &&
    sources.some((item) => item["key"] === source) &&
    mappingFields(kind, source).every((field) => {
      const value = values[field["key"]] ?? "";
      return value ? fieldOptions(field).some((option) => option["id"] === value) : !field.required;
    });
  return (
    <div className="space-y-4">
      {requestedKey && (
        <Link
          className="inline-flex min-h-11 items-center rounded-md border px-4 text-sm focus-visible:ring-2 focus-visible:ring-ring"
          to="/app/finance"
          resetScroll={false}
          search={
            ((prev: Record<string, unknown>) => ({
              ...prev,
              v: "wafeq",
              wf_tab: "overview",
              wf_filter: "",
            })) as never
          }
        >
          العودة إلى النواقص
        </Link>
      )}
      {repairMessage && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {repairMessage}
        </p>
      )}
      {kinds.includes("receivable") && (
        <Button variant="outline" disabled={disabled} onClick={() => reset("receivable")}>
          تعيين ذمم الأرصدة الافتتاحية
        </Button>
      )}
      <Card
        title="التعيينات المحفوظة"
        defaultOpen
        count={filtered.length}
        action={
          <Button variant="outline" size="sm" disabled={disabled} onClick={() => reset()}>
            <Plus className="size-4" />
            {kinds.length === 1 && kinds[0] === "payment" ? "تعيين حساب وافق" : "تعيين جديد"}
          </Button>
        }
      >
        {!filtered.length ? (
          <EmptyState
            title="لا توجد تعيينات في هذا القسم"
            hint="أنشئ تعيينًا واختر مصدره ومراجعه، ثم اعتمده صراحة عندما تراجعه الجهة المخولة."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[850px] text-sm">
              <thead className="bg-muted/50">
                <tr>
                  {["النوع", "المصدر", "المدرسة", "المراجع المختارة", "الحالة", "إجراءات"].map(
                    (label) => (
                      <th key={label} className="p-2 text-start">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.map((mapping) => {
                  const state = mappingState(mapping);
                  return (
                    <tr key={wafeqText(mapping["id"])} className="border-t align-top">
                      <td className="p-2">{MAPPING_LABELS[mappingKindOf(mapping)]}</td>
                      <td className="p-2 font-medium">{mappingSourceLabel(mapping)}</td>
                      <td className="p-2">{schoolName(String(mapping["school_id"] ?? ""))}</td>
                      <td className="max-w-80 p-2 text-xs text-muted-foreground">
                        {targetSummary(mapping, refs)}
                      </td>
                      <td className="p-2">{stateBadge(mapping)}</td>
                      <td className="p-2">
                        <WafeqActions>
                          {!mapping["disabled_at"] && !mapping["cancelled_at"] && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={disabled}
                              aria-label={`تعديل ${mappingSourceLabel(mapping)}`}
                              onClick={() => load(mapping)}
                            >
                              <Pencil className="size-4" />
                              تعديل
                            </Button>
                          )}
                          {!mapping["disabled_at"] && !mapping["cancelled_at"] && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={disabled}
                              onClick={() => void action(mapping, "disable")}
                            >
                              تعطيل
                            </Button>
                          )}
                          {!!mapping["disabled_at"] && !mapping["cancelled_at"] && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={disabled}
                              onClick={() => void action(mapping, "enable")}
                            >
                              إعادة تفعيل
                            </Button>
                          )}
                          {!mapping["cancelled_at"] && (
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={disabled}
                              onClick={() => void action(mapping, "cancel")}
                            >
                              إلغاء
                            </Button>
                          )}
                        </WafeqActions>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <WafeqEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        disabled={disabled}
        title={`${editing ? "تعديل التعيين" : "إضافة تعيين"} — ${source ? mappingSourceLabel({ key: source, source_label: sources.find((s) => s["key"] === source)?.["label"] }) : MAPPING_LABELS[kind]} — ${schoolName(schoolId)}`}
      >
        <form
          className="grid gap-4 lg:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!disabled && valid)
              void onSave({
                id: editing || null,
                category: mappingCategory(kind),
                key: source,
                school_id: schoolId,
                year_id: yearId || null,
                value: mappingValues(
                  kind,
                  source,
                  kind === "revenue"
                    ? {
                        ...values,
                        tax_schema_version: TAX_SCHEMA_VERSION,
                        ...(source === "revenue.tuition" && values["citizen_tax_rate_id"]
                          ? {
                              citizen_exemption_reason: PRIVATE_EDUCATION_CITIZEN_REASON,
                            }
                          : {}),
                      }
                    : values,
                ),
                approved,
              });
          }}
        >
          <label className="grid gap-1 text-sm">
            <span>نوع التعيين</span>
            <select
              aria-label="نوع التعيين"
              className={SELECT}
              disabled={disabled || !!editing}
              value={kind}
              onChange={(event) => reset(event.target["value"] as MappingKind)}
            >
              {kinds.map((item) => (
                <option key={item} value={item}>
                  {MAPPING_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>المدرسة أو الفرع</span>
            <select
              aria-label="المدرسة أو الفرع"
              className={SELECT}
              disabled={disabled || !!editing}
              required
              value={schoolId}
              onChange={(event) => {
                const next = event.target["value"];
                void (async () => {
                  if (
                    (source || Object.keys(values).length || approved) &&
                    !(await ask(
                      "ترك مسودة التعيين وتغيير المدرسة؟ لن تنتقل القيم إلى المدرسة الأخرى.",
                    ))
                  )
                    return;
                  setSchoolId(next);
                  setSource("");
                  setYearId("");
                  setValues({});
                  setApproved(false);
                })();
              }}
            >
              <option value="">اختر…</option>
              {schools.map((school) => (
                <option key={wafeqText(school["id"])} value={wafeqText(school["id"])}>
                  {wafeqText(school["name"])}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>السنة الدراسية لتضييق النتائج</span>
            <select
              aria-label="السنة الدراسية"
              className={SELECT}
              disabled={disabled || !schoolId}
              value={yearId}
              onChange={(event) => {
                setYearId(event.target["value"]);
                setSource("");
                setApproved(false);
              }}
            >
              <option value="">كل الأعوام</option>
              {years.map((year) => (
                <option key={wafeqText(year["id"])} value={wafeqText(year["id"])}>
                  {wafeqText(year["name"])}
                </option>
              ))}
            </select>
          </label>
          <WafeqSearchPick
            label="المصدر في ركاز"
            value={source}
            currentLabel={
              editing
                ? mappingSourceLabel(filtered.find((mapping) => mapping["id"] === editing) ?? {})
                : undefined
            }
            options={sourceOptions}
            disabled={disabled || !schoolId}
            emptyText={catalog.data?.empty_reason ?? "لا توجد مصادر"}
            onChange={(value) => {
              setSource(value);
              setApproved(false);
            }}
          />
          {catalog.isPending && (
            <div className="lg:col-span-2">
              <LoadingState rows={1} />
            </div>
          )}
          {catalog.isError && (
            <div className="lg:col-span-2">
              <ErrorState message="تعذر تحميل مصادر ركاز" onRetry={() => void catalog.refetch()} />
            </div>
          )}
          {!catalog.isPending && !catalog.isError && !sources.length && (
            <p className="rounded-lg bg-muted p-3 text-sm lg:col-span-2">
              {catalog.data?.empty_reason}
            </p>
          )}
          {mappingFields(kind, source).map((field) => (
            <div key={field["key"]}>
              <WafeqSearchPick
                label={field["label"]}
                value={values[field["key"]] ?? ""}
                options={fieldOptions(field)}
                disabled={disabled}
                emptyText={
                  field["key"] === "citizen_tax_rate_id"
                    ? "اختر «توريدات محلية خاضعة لضريبة بنسبة صفر». سيُحفظ معها رمز التعليم الأهلي للمواطن VATEX-SA-EDU، وليس إعفاءً عاديًا."
                    : referenceEmptyReason(field.resource)
                }
                onChange={(value) => {
                  setValues((old) => ({ ...old, [field["key"]]: value }));
                  setApproved(false);
                }}
              />
              {fieldOptions(field).length === 0 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {field["key"] === "citizen_tax_rate_id"
                    ? "المرجع المطلوب غير متاح ضمن ضرائب وافق المتزامنة."
                    : referenceEmptyReason(field.resource)}
                </p>
              )}
            </div>
          ))}
          {((kind === "revenue" && source !== "revenue.extra") ||
            (kind === "tax" && source.startsWith("tax.extra."))) && (
            <label className="grid gap-1 text-sm lg:col-span-2">
              <span>سبب الإعفاء أو النسبة الصفرية للقاعدة العامة (عند الحاجة)</span>
              <Input
                disabled={disabled}
                maxLength={1000}
                value={values["general_exemption_reason"] ?? ""}
                onChange={(event) => {
                  setValues((old) => ({
                    ...old,
                    general_exemption_reason: event.target["value"],
                  }));
                  setApproved(false);
                }}
                placeholder="رمز رسمي مثل VATEX-SA-34-2، أو وصف «خارج النطاق»"
              />
              <span className="text-xs text-muted-foreground">
                اتركه فارغًا لضريبة المبيعات المعتادة. لا تستخدمه لاختيار معالجة غير صحيحة.
              </span>
            </label>
          )}
          {kind === "revenue" && source === "revenue.extra" && (
            <p className="rounded-lg bg-muted p-3 text-sm lg:col-span-2">
              هذا التعيين لحساب الإيراد فقط. تُحدد الضريبة لكل نوع رسم من تعيينه الخاص أو من قسم
              الضرائب، ويُمنع الترحيل عند غياب ضريبة النوع المعتمدة.
            </p>
          )}
          {kind === "revenue" && source === "revenue.tuition" && (
            <p className="rounded-lg bg-muted p-3 text-xs lg:col-span-2">
              تُستخدم قاعدة المواطن فقط بعد توثيق هوية الطالب السعودي وعدم كون الجهة الراعية هي
              المسؤولة عن السداد. النقل والخدمات الأخرى لا ترث هذه المعالجة.
            </p>
          )}
          <label className="flex items-center gap-2 text-sm lg:col-span-2">
            <input
              type="checkbox"
              disabled={disabled}
              checked={approved}
              onChange={(event) => setApproved(event.target.checked)}
            />
            راجعت الاختيارات وأعتمد هذا التعيين صراحة بصفتي مدير النظام
          </label>
          <p className="text-xs text-muted-foreground lg:col-span-2">
            لا يُعتمد أي حساب أو ضريبة تلقائيًا. اختيار السنة يضيّق مصادر البحث؛ التعيين يبقى ضمن
            المدرسة حتى تعديله أو تعطيله أو إلغائه.
          </p>
          <div className="flex gap-2 lg:col-span-2">
            <Button type="submit" disabled={disabled || !valid}>
              {editing ? "حفظ التعديل" : "حفظ التعيين"}
            </Button>
            {editing && (
              <Button type="button" variant="outline" onClick={() => reset()}>
                إلغاء التعديل
              </Button>
            )}
          </div>
        </form>
      </WafeqEditor>
    </div>
  );
}

export function WafeqSchoolLinks({
  orgId,
  schools,
  links,
  refs,
  disabled,
  onSave,
  run,
}: {
  orgId: string;
  schools: Row[];
  links: Row[];
  refs: Refs;
  disabled: boolean;
  onSave: (payload: Row) => Promise<void>;
  run: Run;
}) {
  const cancelLink = useServerFn(cancelWafeqSchoolLink);
  const active = links.filter((link) => !link["cancelled_at"]);
  const [editing, setEditing] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const unlinked = schools.filter(
    (school) => !active.some((link) => link["school_id"] === school["id"]),
  );
  const [school, setSchool] = useState("");
  const [branch, setBranch] = useState("");
  const [cost, setCost] = useState("");
  const [approved, setApproved] = useState(false);
  const choices = schools.filter(
    (item) =>
      item["id"] === school ||
      unlinked.some((unlinkedSchool) => unlinkedSchool["id"] === item["id"]),
  );
  const branchOptions = refs("branches").map(referenceOption);
  const costOptions = refs("costCenters").map(referenceOption);
  function load(link?: Row) {
    setEditorOpen(true);
    setEditing(String(link?.["id"] ?? ""));
    setSchool(String(link?.["school_id"] ?? unlinked[0]?.["id"] ?? ""));
    setBranch(String(link?.["branch_id"] ?? ""));
    setCost(String(link?.["cost_center_id"] ?? ""));
    setApproved(link?.["approved"] === true);
  }
  const valid =
    choices.some((item) => item["id"] === school) &&
    branchOptions.some((item) => item["id"] === branch) &&
    (!cost || costOptions.some((item) => item["id"] === cost));
  async function cancel(link: Row) {
    await run(async () => {
      const reason = await askText("سبب إلغاء ربط المدرسة مع حفظ تاريخه", {
        required: true,
      });
      if (reason === null) return;
      if (
        !(await ask(
          "لن يُستخدم هذا الربط في معاينات لاحقة، وستبقى اللقطات والسجلات السابقة كما هي. متابعة؟",
          { destructive: true },
        ))
      )
        return;
      await cancelLink({ data: { orgId, id: String(link["id"]), reason } });
    }, "أُلغي ربط المدرسة وبقي تاريخه محفوظًا");
  }
  return (
    <div className="space-y-4">
      <Card
        title="المدارس والفروع المرتبطة"
        action={
          <Button
            variant="outline"
            size="sm"
            disabled={disabled || !unlinked.length}
            onClick={() => load()}
          >
            <Plus className="size-4" />
            ربط مدرسة
          </Button>
        }
      >
        {!links.length ? (
          <EmptyState title="لا توجد روابط محفوظة" />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[800px] text-sm">
              <thead className="bg-muted/50">
                <tr>
                  {["المدرسة", "فرع وافق", "مركز التكلفة", "الحالة", "إجراءات"].map((label) => (
                    <th key={label} className="p-2 text-start">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {links.map((link) => (
                  <tr key={wafeqText(link["id"])} className="border-t">
                    <td className="p-2 font-medium">
                      {String(
                        schools.find((item) => item["id"] === link["school_id"])?.["name"] ??
                          link["school"] ??
                          "مدرسة سابقة",
                      )}
                    </td>
                    <td className="p-2">
                      {branchOptions.find((item) => item["id"] === link["branch_id"])?.["label"] ??
                        "فرع سابق محفوظ"}
                    </td>
                    <td className="p-2">
                      {link["cost_center_id"]
                        ? (costOptions.find((item) => item["id"] === link["cost_center_id"])?.[
                            "label"
                          ] ?? "مركز سابق محفوظ")
                        : "—"}
                    </td>
                    <td className="p-2">
                      {link["cancelled_at"] ? (
                        <Badge cls="bg-destructive/15 text-destructive">ملغى — محفوظ للتاريخ</Badge>
                      ) : link["approved"] ? (
                        <Badge cls="bg-success/15 text-success">معتمد</Badge>
                      ) : (
                        <Badge>غير معتمد</Badge>
                      )}
                    </td>
                    <td className="p-2">
                      {!link["cancelled_at"] && (
                        <WafeqActions>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={disabled}
                            onClick={() => load(link)}
                          >
                            تعديل
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={disabled}
                            onClick={() => void cancel(link)}
                          >
                            إلغاء الربط
                          </Button>
                        </WafeqActions>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 rounded-lg bg-muted/50 p-3 text-sm">
          <strong>مدارس غير مرتبطة:</strong>{" "}
          {unlinked.length
            ? unlinked.map((item) => item["name"]).join("، ")
            : "لا توجد؛ جميع المدارس مرتبطة أو لها تاريخ محفوظ."}
        </div>
      </Card>
      <WafeqEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        disabled={disabled}
        title={editing ? "تعديل ربط المدرسة" : "ربط مدرسة بفرع وافق"}
      >
        {!schools.length ? (
          <EmptyState title="لا توجد مدارس متاحة" />
        ) : (
          <form
            className="grid gap-4 lg:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!disabled && valid)
                void onSave({
                  id: editing || null,
                  school_id: school,
                  branch_id: branch,
                  cost_center_id: cost || null,
                  approved,
                });
            }}
          >
            <label className="grid gap-1 text-sm">
              <span>المدرسة أو الفرع في ركاز</span>
              <select
                aria-label="المدرسة المطلوب ربطها"
                className={SELECT}
                required
                disabled={disabled || !!editing}
                value={school}
                onChange={(event) => {
                  setSchool(event.target["value"]);
                  setApproved(false);
                }}
              >
                <option value="">اختر…</option>
                {choices.map((item) => (
                  <option key={wafeqText(item["id"])} value={wafeqText(item["id"])}>
                    {wafeqText(item["name"])}
                  </option>
                ))}
              </select>
            </label>
            <WafeqSearchPick
              label="الفرع الرسمي في وافق"
              value={branch}
              options={branchOptions}
              disabled={disabled}
              onChange={(value) => {
                setBranch(value);
                setApproved(false);
              }}
            />
            <WafeqSearchPick
              label="مركز التكلفة (اختياري)"
              value={cost}
              options={costOptions}
              disabled={disabled}
              emptyText={referenceEmptyReason("costCenters")}
              onChange={(value) => {
                setCost(value);
                setApproved(false);
              }}
            />
            {!costOptions.length && (
              <p className="text-xs text-muted-foreground">
                {referenceEmptyReason("costCenters")} يمكن حفظ الربط دون مركز تكلفة.
              </p>
            )}
            <label className="flex items-center gap-2 text-sm lg:col-span-2">
              <input
                type="checkbox"
                checked={approved}
                disabled={disabled}
                onChange={(event) => setApproved(event.target.checked)}
              />
              راجعت الفرع ومركز التكلفة وأعتمد الربط صراحة
            </label>
            <div className="flex gap-2 lg:col-span-2">
              <Button type="submit" disabled={disabled || !valid}>
                {editing ? "حفظ التعديل" : "حفظ الربط"}
              </Button>
              {editing && (
                <Button type="button" variant="outline" onClick={() => load()}>
                  إلغاء التعديل
                </Button>
              )}
            </div>
          </form>
        )}
      </WafeqEditor>
    </div>
  );
}
