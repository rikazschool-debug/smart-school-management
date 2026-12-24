import { db, type Row } from "@/components/crud-page";

export const CR_KEY = ["child-continuation"];
export const CHOICE: Record<string, string> = {
  unanswered: "لم يردّ",
  stay: "يرغب في الاستمرار",
  transfer: "يرغب في النقل",
  leave: "لا يرغب في الاستمرار",
};
export const TRANSPORT: Record<string, string> = {
  none: "بدون اشتراك",
  outbound: "ذهاب فقط",
  return: "عودة فقط",
  round_trip: "ذهاب وعودة",
};
export const TRANSFER: Record<string, string> = {
  pending: "بانتظار قبول المدرسة",
  accepted: "مقبول — بانتظار السريان",
  completed: "منفّذ",
  rejected: "مرفوض",
  cancelled: "ملغى",
};
export const stamp = (value: unknown) =>
  value
    ? new Date(String(value)).toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export async function crRpc<T>(name: string, args: Row = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data as T;
}
export function replyPayload(
  choice: string,
  transport: string,
  destination: string,
  reason: string,
  outbound: string,
  back: string,
): Row {
  const type = choice === "leave" ? "none" : transport;
  return {
    choice,
    transport_type: type,
    destination_school_id: choice === "transfer" ? destination : null,
    reason: reason.trim() || null,
    outbound_point: ["outbound", "round_trip"].includes(type) ? outbound.trim() || null : null,
    return_point: ["return", "round_trip"].includes(type) ? back.trim() || null : null,
  };
}
export function responseState(response: Row | null | undefined): string {
  return response?.["choice"] ? String(response["choice"]) : "unanswered";
}
export function transportPrice(prices: Row[], type: string): Row | null {
  return prices.find((p) => p["transport_type"] === type) ?? null;
}
