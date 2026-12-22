export type SanadToolStatus = "completed" | "error";
export type SanadToolView = {
  id: string;
  name: string;
  title: string;
  status: SanadToolStatus;
  summary: string;
};
export type SanadAllocation = {
  id: string;
  label: string;
  amount: number;
  remaining: number;
  kind: string;
};
export type SanadCollectionPreview = {
  actionId: string | null;
  studentId: string;
  studentName: string;
  studentNumber: string;
  schoolName: string;
  amount: number;
  allocated: number;
  method: string;
  methodLabel: string;
  outletName: string | null;
  channelName: string | null;
  payerName: string;
  receiverName: string;
  paidAt: string;
  reference: string;
  notes: string;
  allocations: SanadAllocation[];
  executable: boolean;
  reason: string | null;
};
export type SanadPlacementPreview = {
  kind: "placement";
  actionId: string;
  studentId: string;
  studentName: string;
  studentNumber: string;
  schoolName: string;
  sectionName: string;
  previousSection: string;
  executable: boolean;
};
export type SanadAcademicPreview = {
  kind: "academic";
  actionId: string;
  operation: string;
  title: string;
  fields: Array<{ label: string; value: string }>;
  executable: boolean;
};
export type SanadActionPreview =
  SanadCollectionPreview | SanadPlacementPreview | SanadAcademicPreview;
export type SanadReply = {
  text: string;
  tools: SanadToolView[];
  action: SanadActionPreview | null;
};
export type SanadMessage = { role: "user" | "model"; text: string };
export const SANAD_METHODS = [
  "cash",
  "bank",
  "mada",
  "credit_card",
  "electronic",
  "other",
] as const;
export const SANAD_METHOD_LABELS: Record<string, string> = {
  cash: "النقد",
  bank: "تحويل بنكي",
  mada: "مدى",
  credit_card: "بطاقة ائتمان",
  electronic: "دفع إلكتروني",
  other: "أخرى",
};
