import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { bankError } from "./labels";

type TestPath = { eligible: boolean; linked: boolean };
async function readPath(account: string): Promise<TestPath> {
  const { data, error } = await db.rpc("bank_account_test_path", {
    _account: account,
  });
  if (error) throw error;
  return data as TestPath;
}

export function TestPathControl({ account }: { account: string }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<boolean | null>(null);
  const query = useQuery({
    queryKey: ["banking", "test-path", account],
    queryFn: () => readPath(account),
  });
  const save = useMutation({
    mutationFn: async (linked: boolean) => {
      const { error } = await db.rpc("bank_account_test_path_set", {
        _account: account,
        _linked: linked,
      });
      if (error) throw error;
      const saved = await readPath(account);
      if (saved.linked !== linked) throw new Error("تعذر التحقق من حفظ الربط");
      return saved;
    },
    onSuccess: (saved) => {
      qc.setQueryData(["banking", "test-path", account], saved);
      setDraft(null);
      toast.success(
        saved.linked ? "تم حفظ ربط مسار الاختبار المالي" : "تم إلغاء ربط مسار الاختبار المالي",
      );
    },
    onError: (error) => toast.error(bankError(error)),
  });
  if (query.isPending)
    return <p className="text-sm text-muted-foreground">جارٍ تحميل ربط الاختبار…</p>;
  if (query.error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {bankError(query.error)}
      </p>
    );
  if (!query.data?.eligible) return null;
  const linked = draft ?? query.data.linked;
  return (
    <div className="space-y-2 rounded-md border p-3 sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="ac-test-path">ربط بمسار الاختبار المالي</Label>
        <Switch
          id="ac-test-path"
          checked={linked}
          disabled={save.isPending}
          onCheckedChange={setDraft}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        ربط معزول لهذا الحساب ومدرسته فقط، بصلاحية مدير النظام. لا يفتح الترحيل العام ولا يرسل حركات
        خارجية.
      </p>
      <p className="text-sm" role="status">
        {query.data.linked ? "مرتبط بمسار الاختبار المالي" : "غير مرتبط بمسار الاختبار المالي"}
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={save.isPending || linked === query.data.linked}
        onClick={() => save.mutate(linked)}
      >
        حفظ ربط الاختبار
      </Button>
    </div>
  );
}
