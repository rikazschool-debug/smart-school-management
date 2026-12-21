import { lz } from "@/i18n/ws18";

export type InsuranceMember = {
  id: string;
  kind: string;
  employee_id: string;
  employee: string;
  employee_no?: string;
  school?: string;
  policy_id: string;
  policy_no: string;
  company: string;
  class: string;
  coverage: string | null;
  annual_limit: number | null;
  dep_name: string | null;
  dep_relation: string | null;
  dep_national_id: string | null;
  dep_birth: string | null;
  member_no: string | null;
  start_date: string;
  end_date: string;
  end_reason: string | null;
  status: string;
  sensitive: boolean;
};
export const INSURANCE_STATUS: Record<string, string> = lz({
  active: "ins.41",
  expiring: "ins.42",
  pending: "ins.43",
  expired: "ins.44",
  ended: "ins.45",
});
export const INSURANCE_RELATIONSHIP: Record<string, string> = lz({
  spouse: "ins.46",
  son: "ins.47",
  daughter: "ins.48",
  father: "ins.49",
  mother: "ins.50",
  other: "ins.51",
});
