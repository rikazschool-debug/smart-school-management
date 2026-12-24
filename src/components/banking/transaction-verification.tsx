import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { askText } from "@/components/confirm";

export function TransactionVerification({
  transactionId,
  schoolId,
  status,
  onDone,
}: {
  transactionId: string;
  schoolId: string;
  status: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const caps = useQuery({
    queryKey: ["bank-financial", schoolId, "caps"],
    retry: false,
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "bank_financial_capabilities" as never,
        { _school: schoolId } as never,
      );
      if (error) throw error;
      return data as { enabled: boolean; approve: boolean } | null;
    },
  });
  if (status !== "received" || !caps.data?.enabled || !caps.data.approve) return null;
  async function verify() {
    const reason = await askText("سبب تأكيد الحركة البنكية", {
      required: true,
    });
    if (!reason) return;
    setBusy(true);
    try {
      const { error } = await db.rpc(
        "bank_finance_verify" as never,
        { _txn: transactionId, _reason: reason } as never,
      );
      if (error) throw error;
      toast.success("أُكدت الحركة دون تحصيل أو إصدار سند");
      await qc.invalidateQueries({ queryKey: ["bank-financial", schoolId] });
      await qc.invalidateQueries({ queryKey: ["bank-operations"] });
      onDone();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" disabled={busy} onClick={() => void verify()}>
      <ShieldCheck className="size-4" />
      تأكيد الحركة البنكية
    </Button>
  );
}
