import { localeOf } from "@/i18n";
import { tr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";
// HR contracts types/labels. The server (hr_contract_*) decides scope and strips compensation for people without comp_view.
export type CompLine = {
  kind: "basic" | "allowance" | "benefit";
  label: string;
  amount: string;
  currency: string;
  period: "monthly" | "annual" | "one_time";
};
export type CData = {
  kind: string;
  job_title: string | null;
  start_date: string;
  end_date: string | null;
  probation_days: number | null;
  probation_terms: string | null;
  terms: string | null;
  notes: string | null;
  assignment_id: string | null;
  template_id: string | null;
  template_name?: string;
  template_version?: number;
  body?: string;
  comp?: CompLine[];
};
export type CVersion = {
  id: string;
  version: number;
  status: string;
  effective_from: string;
  reason: string | null;
  updated_at: string;
  data: CData;
  comp_hidden: boolean;
  created_by: string | null;
  issued_by: string | null;
  issued_at: string | null;
  ack_at: string | null;
  ack_source: string | null;
  ack_reason: string | null;
  ack_by: string | null;
};
export type CRow = {
  id: string;
  contract_no: string;
  status: string;
  employee_id: string;
  employee: string;
  employee_no: string;
  school_id: string;
  school: string;
  kind: string;
  job_title: string | null;
  start_date: string;
  end_date: string | null;
  in_force: number | null;
  expired: boolean;
  renewed?: boolean;
  renewal_gap?: number | null;
  renewal_pending?: boolean;
  days_left: number | null;
  pending_version: number | null;
  draft_version: number | null;
  basic: { amount: number; currency: string; period: string } | null;
};
export type CDetail = {
  self?: boolean;
  contract: {
    id: string;
    contract_no: string;
    status: string;
    in_force: number | null;
    start_date: string;
    end_date: string | null;
    ended_on: string | null;
    end_reason?: string | null;
    school_id?: string;
    school: string;
    parent_id?: string | null;
    parent_no?: string | null;
    employee_id?: string;
    employee?: string;
    employee_no?: string;
    has_login?: boolean;
  };
  versions: CVersion[];
  renewals?: { id: string; contract_no: string; status: string }[];
  can?: {
    draft: boolean;
    approve: boolean;
    comp_view: boolean;
    comp_edit: boolean;
  };
  events?: { at: string; action: string; reason: string | null; by: string }[];
};
export type CCaps = {
  enabled: boolean;
  caps: Record<"view" | "draft" | "approve" | "comp_view" | "comp_edit" | "export", boolean>;
  templates_admin: boolean;
  schools: { id: string; name: string; draft: boolean }[];
};

export const C_STATUS: Record<string, string> = lz({
  draft: "cs.1",
  pending: "cs.2",
  active: "cs.3",
  terminated: "cs.4",
  cancelled: "cs.5",
});
export const V_STATUS: Record<string, string> = lz({
  draft: "cs.1",
  issued: "cs.6",
  accepted: "cs.7",
  superseded: "cs.8",
  rejected: "cs.9",
  withdrawn: "cs.10",
});
export const KIND: Record<string, string> = lz({
  fixed: "cs.11",
  open: "cs.12",
  part_time: "cs.13",
  temporary: "cs.14",
});
export const COMP_KIND: Record<string, string> = lz({
  basic: "cs.15",
  allowance: "cs.16",
  benefit: "cs.17",
});
export const PERIOD: Record<string, string> = lz({
  monthly: "cs.18",
  annual: "cs.19",
  one_time: "cs.20",
});
export const EVENT: Record<string, string> = lz({
  create: "cs.21",
  renewal: "cs.22",
  edit_draft: "cs.23",
  redraft: "cs.24",
  amend_draft: "cs.25",
  issue: "cs.26",
  withdraw: "cs.27",
  "ack:accept": "cs.28",
  "ack:reject": "cs.29",
  "ack:accept:paper": "cs.30",
  "ack:reject:paper": "cs.31",
  cancel: "cs.32",
  terminate: "cs.33",
});

export const money = (l: { amount: string | number; currency: string }) =>
  `${Number(l.amount).toLocaleString(localeOf(), { maximumFractionDigits: 2 })} ${l.currency}`;
