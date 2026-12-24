import { Link } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { PageHeader } from "@/components/states";

/** Home of a non-educational branch (schools.kind = 'branch'): only «الوثائق والمستندات» for now. */
export function BranchHome({ name }: { name: string }) {
  return (
    <>
      <PageHeader
        title="إدارة الفرع"
        desc={`${name} — فرع غير تعليمي، القسم المتاح حاليًا: الوثائق والمستندات`}
      />
      <Link
        to="/app/org-docs"
        search={{ tab: "docs" }}
        className="flex max-w-sm items-center gap-3 rounded-2xl border bg-card p-5 transition-colors hover:border-primary"
      >
        <FileText className="size-8 shrink-0 text-primary" />
        <div className="min-w-0">
          <div className="font-bold">الوثائق والمستندات</div>
          <div className="text-sm text-muted-foreground">وثائق الفرع وعقوده</div>
        </div>
      </Link>
    </>
  );
}
