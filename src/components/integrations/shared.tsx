import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { arabicError } from "@/lib/session";
import { tr } from "@/i18n";
import { loc } from "@/i18n/ws24";

export type CatField = {
  k: string;
  l: string;
  s?: boolean;
  c?: boolean;
  r?: boolean;
  u?: boolean;
};
export type CatRes = {
  key: string;
  label: string;
  group: string;
  area?: "school" | "central";
  menu?: string;
  sub?: string;
  sens?: string;
  status?: string;
  note?: string;
  approval?: string;
  actions?: string[];
  ops: { read?: boolean; create?: boolean; update?: boolean; cancel?: boolean };
  fields: CatField[];
  events?: string[];
  filters?: string[];
  sortable?: string[];
  search?: string;
  date?: string;
  all_schools_only?: boolean;
  own_key_only?: boolean;
  create_mode?: string;
};
export type ScopeType = "schools" | "central" | "mixed";
export const SCOPE_TYPES: { k: ScopeType; l: string; d: string }[] = [
  {
    k: "schools",
    get l() {
      return tr("ws24.keys.15");
    },
    get d() {
      return tr("ws24.shared.318");
    },
  },
  {
    k: "central",
    get l() {
      return tr("ws24.shared.319");
    },
    get d() {
      return tr("ws24.shared.320");
    },
  },
  {
    k: "mixed",
    get l() {
      return tr("ws24.shared.321");
    },
    get d() {
      return tr("ws24.shared.322");
    },
  },
];
export const OP_LABEL: Record<string, string> = {
  get read() {
    return tr("ws24.panels.197");
  },
  get create() {
    return tr("ws24.panels.199");
  },
  get update() {
    return tr("ws24.keys.27");
  },
  get cancel() {
    return tr("ws24.panels.200");
  },
};

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const checked = [
    "wf_preview_source",
    "wf_operations_list",
    "wf_sim_recover",
    "wf_operation_review",
    "wf_reconcile_cached",
  ].includes(fn);
  const { data, error } = await db.rpc(
    checked ? "wf_checked_call" : fn,
    checked
      ? {
          _org: args["_org"],
          _connection: args["_connection"],
          _call: fn,
          _args: args,
        }
      : args,
  );
  if (error) throw error;
  if (checked) {
    const result = data as { ok: boolean; data: T };
    if (!result?.ok) throw new Error("غير مصرح بالإجراء أو غير متاح");
    return result.data;
  }
  return data as T;
}
export async function act<T = unknown>(
  fn: string,
  args: Record<string, unknown>,
  ok?: string,
): Promise<T | null> {
  try {
    const r = await rpc<T>(fn, args);
    if (ok) toast.success(ok);
    return r;
  } catch (e) {
    toast.error(arabicError(e));
    return null;
  }
}

export function useCatalog() {
  return useQuery({
    queryKey: ["api", "catalog"],
    staleTime: Infinity,
    queryFn: () => rpc<CatRes[]>("api_catalog_view", {}),
  });
}

export function useDirectory(orgId: string) {
  return useQuery({
    queryKey: ["api", "directory", orgId],
    queryFn: () => rpc<Row>("api_resource_directory", { _org: orgId }),
  });
}

export const EVENT_LABELS: Record<string, string> = {
  get "student.created"() {
    return tr("ws24.shared.323");
  },
  get "student.updated"() {
    return tr("ws24.shared.324");
  },
  get "attendance.recorded"() {
    return tr("ws24.shared.325");
  },
  get "transport.updated"() {
    return tr("ws24.shared.326");
  },
  get "admission.status_changed"() {
    return tr("ws24.shared.327");
  },
  get "notice.published"() {
    return tr("ws24.shared.328");
  },
  get "payment.recorded"() {
    return tr("ws24.shared.329");
  },
  get "payment.reversed"() {
    return tr("ws24.shared.330");
  },
  get ping() {
    return tr("ws24.shared.331");
  },
};
export const OUTCOME: Record<string, { l: string; cls: string }> = {
  ok: {
    get l() {
      return tr("ws24.shared.332");
    },
    cls: "bg-success/15 text-success",
  },
  replay: {
    get l() {
      return tr("ws24.shared.333");
    },
    cls: "bg-muted text-muted-foreground",
  },
  denied: {
    get l() {
      return tr("ws24.shared.334");
    },
    cls: "bg-destructive/15 text-destructive",
  },
  rejected: {
    get l() {
      return tr("ws24.shared.335");
    },
    cls: "bg-warning/15 text-warning-foreground",
  },
  rate_limited: {
    get l() {
      return tr("ws24.shared.336");
    },
    cls: "bg-warning/15 text-warning-foreground",
  },
  error: {
    get l() {
      return tr("ws24.shared.337");
    },
    cls: "bg-destructive/15 text-destructive",
  },
};
export const KEY_STATUS: Record<string, string> = {
  get active() {
    return tr("ws24.shared.338");
  },
  get paused() {
    return tr("ws24.shared.339");
  },
  get revoked() {
    return tr("ws24.shared.340");
  },
};
export const HOOK_STATUS: Record<string, string> = {
  get active() {
    return tr("ws24.shared.338");
  },
  get paused() {
    return tr("ws24.resources.294");
  },
  get disabled() {
    return tr("ws24.shared.341");
  },
};
export const DELIVERY_STATUS: Record<string, string> = {
  get pending() {
    return tr("ws24.shared.342");
  },
  get sending() {
    return tr("ws24.shared.343");
  },
  get delivered() {
    return tr("ws24.shared.344");
  },
  get failed() {
    return tr("ws24.shared.345");
  },
  get dead() {
    return tr("ws24.shared.346");
  },
};
export const fmt = (t?: string | null) =>
  t
    ? new Date(t).toLocaleString(loc("ar-SA-u-ca-gregory-nu-latn"), {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";

export function Badge({ children, cls }: { children: ReactNode; cls?: string | undefined }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${cls ?? "bg-muted text-muted-foreground"}`}
    >
      {children}
    </span>
  );
}

export function Card({
  title,
  action,
  children,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm">
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h3 className="font-display text-sm font-bold">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Shows a secret exactly once; closing the dialog forgets it. */
export function SecretDialog({
  secret,
  title,
  note,
  onClose,
}: {
  secret: string | null;
  title: string;
  note: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog
      open={!!secret}
      onOpenChange={(o) => {
        if (!o) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{note}</DialogDescription>
        </DialogHeader>
        <div className="break-all rounded-md border bg-muted p-3 font-mono text-sm" dir="ltr">
          {secret}
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(secret ?? "");
              setCopied(true);
              toast.success(tr("ws24.shared.347"));
            }}
          >
            <Copy className="ms-1 h-4 w-4" />
            {copied ? tr("ws24.shared.348") : tr("ws24.shared.349")}
          </Button>
          <Button
            onClick={() => {
              setCopied(false);
              onClose();
            }}
          >
            {tr("ws24.shared.350")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Json({ v }: { v: unknown }) {
  return (
    <pre className="max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs" dir="ltr">
      {JSON.stringify(v, null, 2)}
    </pre>
  );
}

export type { Row };
