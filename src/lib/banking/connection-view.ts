import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
type StoredConnection = Tables["bank_connections"]["Row"];

/** Public owner-scoped RPC metadata. Credential values and Vault references are absent. */
export type ConnectionSecretState = {
  kind: string;
  version: number;
  updated_at: string;
  meta?: Record<string, unknown>;
};
export type ConnectionIp = {
  direction: string;
  cidr: string;
  label: string | null;
};
export type BankConnectionView = Omit<
  StoredConnection,
  | "cert_ref"
  | "client_id_ref"
  | "client_secret_ref"
  | "secret_ref"
  | "environment"
  | "_bank_conn_missing"
  | "_bank_conn_required"
  | "protocol_config"
> & {
  environment: "test" | "production";
  protocol_config: Record<string, unknown>;
  bank_code: string;
  bank_name: string;
  accounts: string[];
  secrets: ConnectionSecretState[];
  ips: ConnectionIp[];
  missing: string[];
  required: string[];
  deliveries: number;
};
export type ConnectionWorkspace = {
  connections: BankConnectionView[];
  halted: boolean;
  can_halt: boolean;
  production_allowed: boolean;
  production_configuration_allowed: boolean;
};
export type BankReference = {
  id: string;
  code: string;
  name_ar: string;
};
export type BankAccountReference = Tables["bank_accounts"]["Row"] & {
  bank_name: string;
  school_name: string;
  school_names: string[];
};
export type BankSyncJobView = Tables["bank_sync_jobs"]["Row"];
export type BankSyncEventView = {
  id: string | number;
  code?: string | null;
  reason?: string | null;
  action?: string | null;
  txn_count?: number;
  created_at?: string | null;
  occurred_at?: string | null;
  received_at?: string | null;
  counts?: { received: number; created: number; duplicates: number; review: number };
};
export type BankSyncMonitor = {
  schedule: {
    enabled: boolean;
    interval_minutes: number;
    certificate_warning_days: number;
    updated_at: string;
    next_run_at: string | null;
  } | null;
  jobs: BankSyncJobView[];
  events: BankSyncEventView[];
  accepted: BankSyncEventView[];
  rejected: BankSyncEventView[];
  alerts: BankSyncEventView[];
  total: number;
};
