import { Link } from "@tanstack/react-router";
import { BulkSetup, PendingCreation } from "./finance-tools";

export function DuesSetup({
  schoolId,
  yearId,
  mode,
}: {
  schoolId: string;
  yearId: string;
  mode: string;
}) {
  const missing = mode !== "bulk";
  return (
    <div className="space-y-4">
      <nav
        aria-label="تهيئة المستحقات"
        className="flex flex-wrap gap-2 rounded-xl border bg-card p-3"
      >
        {[
          ["missing", "طلاب لم تُنشأ مستحقاتهم"],
          ["bulk", "تهيئة مستحقات الطلاب"],
        ].map(([value, label]) => (
          <Link
            key={value}
            to="/app/finance"
            search={
              ((prev: Record<string, unknown>) => ({
                ...prev,
                v: "pending",
                dues_tab: value,
              })) as never
            }
            aria-current={(missing ? "missing" : "bulk") === value ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-md border px-4 text-sm ${(missing ? "missing" : "bulk") === value ? "bg-primary text-primary-foreground" : "bg-background"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <p className="text-sm text-muted-foreground">
        {missing
          ? "عرض الحالات الناقصة لا ينشئ مستحقات؛ افتح التهيئة لتنفيذ الإجراء المصرح."
          : "تهيئة المستحقات تستخدم الحفظ والتأكيد الحاليين. راجع الحالات الناقصة من التبويب الآخر."}
      </p>
      {missing ? (
        <PendingCreation schoolId={schoolId} yearId={yearId} />
      ) : (
        <BulkSetup schoolId={schoolId} yearId={yearId} />
      )}
    </div>
  );
}
