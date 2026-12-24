import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Landmark, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { bankLogoUrl, removeBankLogo, uploadBankLogo } from "@/lib/banking/statement.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ask } from "@/components/confirm";
import { bankError } from "./labels";

export function BankLogo({
  orgId,
  bankId,
  path,
  name,
  className = "size-10",
}: {
  orgId: string;
  bankId: string;
  path?: string | null | undefined;
  name: string;
  className?: string;
}) {
  const read = useServerFn(bankLogoUrl);
  const q = useQuery({
    queryKey: ["banking", "logo", bankId, path],
    enabled: !!path,
    staleTime: 45_000,
    queryFn: () => read({ data: { org_id: orgId, bank_id: bankId } }),
  });
  return q.data?.url ? (
    <img
      src={q.data.url}
      alt={`شعار ${name}`}
      className={`${className} rounded-lg border bg-card object-contain`}
    />
  ) : (
    <span className={`${className} grid place-items-center rounded-lg border bg-muted`}>
      <Landmark className="size-5" />
    </span>
  );
}
export function BankLogoEditor({
  orgId,
  bank,
}: {
  orgId: string;
  bank: { id: string; name_ar: string; logo_path?: string | null };
}) {
  const qc = useQueryClient(),
    upload = useServerFn(uploadBankLogo),
    remove = useServerFn(removeBankLogo);
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<string | null>(null),
    [currentPath, setCurrentPath] = useState(bank.logo_path);
  useEffect(() => {
    setCurrentPath(bank.logo_path);
    setFile(null);
  }, [bank.id, bank.logo_path]);
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const done = (message: string) => {
    toast.success(message);
    setFile(null);
    void qc.invalidateQueries({ queryKey: ["banking"] });
  };
  const up = useMutation({
    mutationFn: async (value: File) => {
      const data = new FormData();
      data.set("org_id", orgId);
      data.set("bank_id", bank.id);
      data.set("file", value);
      return upload({ data });
    },
    onSuccess: (result) => {
      setCurrentPath((result as { path: string }).path);
      done("تم حفظ شعار البنك");
    },
    onError: (e) => toast.error(bankError(e)),
  });
  const del = useMutation({
    mutationFn: () => remove({ data: { org_id: orgId, bank_id: bank.id } }),
    onSuccess: () => {
      setCurrentPath(null);
      done("تمت إزالة شعار البنك");
    },
    onError: (e) => toast.error(bankError(e)),
  });
  const invalid =
    file &&
    (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024);
  return (
    <div className="space-y-3 rounded-lg border p-3 sm:col-span-2">
      <p className="text-sm font-medium">شعار البنك</p>
      <div className="flex flex-wrap items-center gap-3">
        <BankLogo orgId={orgId} bankId={bank.id} path={currentPath} name={bank.name_ar} />
        {preview && (
          <div>
            <p className="mb-1 text-xs text-muted-foreground">معاينة قبل الحفظ</p>
            <img
              src={preview}
              alt="معاينة الشعار الجديد"
              className="size-16 rounded-lg border object-contain"
            />
          </div>
        )}
        <div className="min-w-52 flex-1">
          <Input
            aria-label="ملف شعار البنك"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            PNG أو JPG أو WebP، بحد أقصى 2MB. يُفحص المحتوى على الخادم ويُحفظ في تخزين خاص.
          </p>
        </div>
      </div>
      {invalid && <p className="text-sm text-destructive">صيغة الصورة أو حجمها غير مدعوم.</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={!file || !!invalid || up.isPending}
          onClick={() => file && up.mutate(file)}
        >
          <ImagePlus className="size-4" />
          {currentPath ? "استبدال الشعار" : "حفظ الشعار"}
        </Button>
        {currentPath && (
          <Button
            size="sm"
            variant="outline"
            disabled={del.isPending}
            onClick={async () => {
              if (
                await ask("إزالة شعار البنك؟ ستظهر الأيقونة الافتراضية.", {
                  destructive: true,
                })
              )
                del.mutate();
            }}
          >
            <Trash2 className="size-4" />
            إزالة الشعار
          </Button>
        )}
      </div>
    </div>
  );
}
