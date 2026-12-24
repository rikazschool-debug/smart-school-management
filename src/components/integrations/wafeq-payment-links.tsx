import { Link, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { SF_KEY } from "@/lib/student-finance/labels";
import { wafeqSearch } from "@/lib/wafeq-model";
import { WafeqSection } from "./wafeq-ui";
import {
  channelTarget,
  paymentMappingTarget,
} from "@/components/student-finance/channel-workspace-state";
import type { WafeqRow } from "@/lib/wafeq-display";
import { mappingState, referenceOption } from "@/lib/wafeq-setup";
import { ErrorState, LoadingState } from "@/components/states";

/** Outlet accounts are distinct from the base-method wf_mapping. Never offer an unsupported per-outlet mapping. */
export function WafeqPaymentLinks({
  orgId,
  delegated,
  mappings = [],
  accounts = [],
}: {
  orgId: string;
  delegated: boolean;
  mappings?: WafeqRow[];
  accounts?: WafeqRow[];
}) {
  const filters = wafeqSearch(useSearch({ strict: false }) as Record<string, unknown>);
  const mappingFor = (school: string, base: string) =>
    mappings.find(
      (m) =>
        m["school_id"] === school &&
        m["key"] === `payment.${base}` &&
        !m["cancelled_at"] &&
        !m["disabled_at"],
    );
  const mappingAccount = (school: string, base: string) => {
    const mapping = mappingFor(school, base);
    const value = mapping?.["value"] as WafeqRow | undefined;
    const account = accounts.find((a) => referenceOption(a).id === value?.["account_id"]);
    return account
      ? referenceOption(account).label
      : value?.["account_id"]
        ? "مرجع محفوظ — غير متاح في دليل الحسابات الحالي"
        : "غير معيّن";
  };
  const q = useQuery({
    queryKey: [...SF_KEY, "channels", orgId],
    enabled: !delegated,
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_channels_setup" as never, { _org: orgId } as never);
      if (error) throw error;
      return data as unknown as {
        methods: Row[];
        outlets: Row[];
        schools: Row[];
      };
    },
  });
  return (
    <WafeqSection
      title="ربط القبض بوافق"
      description="تعيين الوسيلة الأساسية في ركاز إلى حساب وافق؛ الحساب التشغيلي للمنفذ مستقل وتحريره في إعداد المنفذ"
    >
      <p className="text-sm">
        التعيين هنا على مستوى المدرسة ونوع الوسيلة الأساسي (نقدي، مدى، حوالة…) وليس تعيينًا مستقلًا
        لكل منفذ. استخدم «تعيين حساب وافق» أدناه للحفظ والاعتماد عبر المحرر الحالي.
      </p>
      {delegated ? (
        <p className="text-sm text-muted-foreground">
          تحرير الوسائل والمنافذ والتعيينات يتطلب مدير النظام؛ يمكنك قراءة التعيينات المصرح بها
          أدناه.
        </p>
      ) : (
        <>
          <Link
            className="inline-flex min-h-11 items-center rounded-md border px-4 text-sm"
            to="/app/finance"
            search={
              ((prev: Record<string, unknown>) =>
                channelTarget(
                  prev,
                  filters.wf_school,
                  filters.wf_payment,
                  filters.wf_outlet,
                )) as never
            }
          >
            فتح إعداد الوسيلة أو المنفذ
          </Link>
          {q.isPending ? (
            <LoadingState rows={2} />
          ) : q.isError ? (
            <ErrorState
              message="تعذر قراءة وسائل ومنافذ القبض؛ لا يعني ذلك اكتمال إعدادها"
              onRetry={() => void q.refetch()}
            />
          ) : (
            <div className="overflow-x-auto">
              <table aria-label="نطاق ربط القبض" className="w-full min-w-[600px] text-sm">
                <thead>
                  <tr>
                    {[
                      "المدرسة",
                      "الوسيلة الأساسية",
                      "المنفذ",
                      "حساب المنفذ التشغيلي",
                      "حساب وافق للوسيلة",
                      "حالة التعيين",
                      "الإجراء",
                    ].map((label) => (
                      <th key={label} className="p-3 text-start">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {q.data.outlets
                    .filter(
                      (o) =>
                        (!filters.wf_school || o["school_id"] === filters.wf_school) &&
                        (!filters.wf_outlet || o["id"] === filters.wf_outlet),
                    )
                    .flatMap((o) =>
                      q.data.methods
                        .filter(
                          (m) =>
                            ((o["methods"] as string[]) ?? []).includes(m["id"]) &&
                            (!filters.wf_payment || m["id"] === filters.wf_payment),
                        )
                        .map((m) => (
                          <tr key={`${o["id"]}:${m["id"]}`} className="border-t">
                            <td className="p-3">
                              {q.data.schools.find((s) => s["id"] === o["school_id"])?.["name"]}
                            </td>
                            <td className="p-3">
                              {m["name"]}
                              <p className="text-xs text-muted-foreground">{m["base_method"]}</p>
                            </td>
                            <td className="p-3">{o["name"]}</td>
                            <td className="p-3">
                              {o["wafeq_account_id"]
                                ? "محفوظ — راجع المرجع في إعداد المنفذ"
                                : "المنفذ يحتاج تعيين حساب وافق"}
                            </td>
                            <td className="p-3">
                              {mappingAccount(String(o["school_id"]), String(m["base_method"]))}
                            </td>
                            <td className="p-3">
                              {mappingFor(String(o["school_id"]), String(m["base_method"]))
                                ? mappingState(
                                    mappingFor(String(o["school_id"]), String(m["base_method"]))!,
                                  ).label
                                : "يحتاج تعيينًا"}
                            </td>
                            <td className="p-3">
                              <Link
                                className="inline-flex min-h-11 items-center rounded-md border px-3"
                                to="/app/finance"
                                search={
                                  ((prev: Record<string, unknown>) =>
                                    paymentMappingTarget(
                                      prev,
                                      String(o["school_id"]),
                                      String(m["id"]),
                                      String(o["id"]),
                                      String(m["base_method"]),
                                    )) as never
                                }
                              >
                                تعيين حساب وافق
                              </Link>
                              <Link
                                className="inline-flex min-h-11 items-center rounded-md border px-3"
                                to="/app/finance"
                                search={
                                  ((prev: Record<string, unknown>) =>
                                    channelTarget(
                                      prev,
                                      String(o["school_id"]),
                                      String(m["id"]),
                                      String(o["id"]),
                                    )) as never
                                }
                              >
                                فتح إعداد الوسيلة أو المنفذ
                              </Link>
                            </td>
                          </tr>
                        )),
                    )}
                </tbody>
              </table>
              {!q.data.outlets.length && (
                <p className="py-3 text-muted-foreground">
                  لا توجد منافذ؛ أضفها من شاشة ركاز الموحدة.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </WafeqSection>
  );
}
