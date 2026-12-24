import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/lib/session";
import { downloadWafeqStudentDocument } from "@/lib/wafeq-phase2.functions";
import { receiptNumberFromPdf } from "@/lib/wafeq/receipt-number";

/** Shared user/capacity-scoped cache for the serial omitted by Wafeq JSON but present in its PDF. */
export function useWafeqReceiptNumber(
  data:
    | {
        studentId: string;
        connectionId: string;
        orgId: string;
        documentId: string;
      }
    | undefined,
  enabled: boolean,
) {
  const { user, active } = useSession();
  const download = useServerFn(downloadWafeqStudentDocument);
  return useQuery({
    queryKey: [
      "wafeq",
      "receipt-number",
      user.id,
      active?.key,
      data?.studentId,
      data?.connectionId,
      data?.documentId,
    ],
    enabled: enabled && !!data,
    retry: false,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    queryFn: async () =>
      receiptNumberFromPdf((await download({ data: { ...data!, kind: "payment" } })).base64),
  });
}
export function WafeqReceiptNumber({
  data,
  number,
}: {
  data: {
    studentId: string;
    connectionId: string;
    orgId: string;
    documentId: string;
  };
  number: string;
}) {
  const official = useWafeqReceiptNumber(data, !number);
  return (
    <bdi>
      {number ||
        official.data ||
        (official.isFetching ? "جارٍ قراءة رقم السند…" : "رقم السند غير متاح من وافق")}
    </bdi>
  );
}
