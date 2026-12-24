import { useQuery } from "@tanstack/react-query";
import { db } from "@/components/crud-page";
import { toast } from "sonner";
import { FileList, Uploader } from "@/components/homework/files";
import { arabicError } from "@/lib/session";
import { useT, t as tt, localeOf } from "@/i18n";
import { tw } from "@/i18n/ws28";
import { lo } from "@/i18n/ws28";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export const TASK_STATUS: Record<string, string> = {
  get new() {
    return tt("w28.196");
  },
  get in_progress() {
    return tt("w28.197");
  },
  get awaiting_confirmation() {
    return tt("w28.198");
  },
  get done() {
    return tt("w28.199");
  },
  get returned() {
    return tt("w28.200");
  },
  get cancelled() {
    return tt("w28.201");
  },
};
export const REQ_STATUS: Record<string, string> = {
  get draft() {
    return tt("w28.202");
  },
  get submitted() {
    return tt("w28.203");
  },
  get in_progress() {
    return tt("w28.204");
  },
  get completed() {
    return tt("w28.205");
  },
  get rejected() {
    return tt("w28.206");
  },
  get returned() {
    return tt("w28.200");
  },
};
export const FORM_STATUS: Record<string, string> = {
  get draft() {
    return tt("w28.202");
  },
  get active() {
    return tt("w28.207");
  },
  get archived() {
    return tt("w28.208");
  },
};
export const PRIORITY: Record<string, string> = {
  get low() {
    return tt("w28.209");
  },
  get normal() {
    return tt("w28.210");
  },
  get high() {
    return tt("w28.211");
  },
};
export const FIELD_TYPES: Record<string, string> = {
  get text() {
    return tt("w28.212");
  },
  get longtext() {
    return tt("w28.213");
  },
  get choice() {
    return tt("w28.214");
  },
  get date() {
    return tt("w28.215");
  },
  get number() {
    return tt("w28.216");
  },
};
export const STAFF_ROLES: Record<string, string> = {
  get principal() {
    return tt("w28.217");
  },
  get vice_principal() {
    return tt("w28.218");
  },
  get dept_head() {
    return tt("w28.219");
  },
  get supervisor() {
    return tt("w28.220");
  },
  get student_affairs() {
    return tt("w28.221");
  },
  get teacher() {
    return tt("w28.222");
  },
  get counselor() {
    return tt("w28.223");
  },
  get nurse() {
    return tt("w28.224");
  },
  get security() {
    return tt("w28.225");
  },
};

export type Field = {
  key?: string;
  label: string;
  type: string;
  required: boolean;
  options: string[];
};

export const isLead = (role: string) => role === "principal" || role === "vice_principal";

export function useStaff(school: string) {
  return useQuery({
    queryKey: ["adm-staff", school],
    queryFn: async () => {
      const { data, error } = await db.rpc("staff_directory", {
        _school: school,
      });
      if (error) throw error;
      const seen = new Set<string>();
      return (data as Row[]).filter((r) =>
        seen.has(r.user_id) ? false : (seen.add(r.user_id), true),
      );
    },
  });
}

export function Pill({
  children,
  tone = "muted",
}: {
  children: React.ReactNode;
  tone?: "muted" | "warn" | "ok" | "bad";
}) {
  const cls = {
    muted: "bg-secondary text-secondary-foreground",
    warn: "bg-accent text-accent-foreground dark:bg-warning/15 dark:text-warning-ink",
    ok: "bg-primary/10 text-primary",
    bad: "bg-destructive/10 text-destructive",
  }[tone];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}
    >
      {children}
    </span>
  );
}

export const fmt = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString(lo("ar-SA"), {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

export function useEvents(entity: string, id: string) {
  return useQuery({
    queryKey: ["adm-events", entity, id],
    queryFn: async () => {
      const { data, error } = await db
        .from("adm_events")
        .select("id, action, details, created_at")
        .eq("entity", entity)
        .eq("entity_id", id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as Row[];
    },
  });
}

const ACTIONS: Record<string, string> = {
  get started() {
    return tt("w28.226");
  },
  get resubmitted() {
    return tt("w28.227");
  },
  get archived() {
    return tt("w28.228");
  },
  get activated() {
    return tt("w28.229");
  },
  get changed() {
    return tt("w28.230");
  },
  get file_added() {
    return tt("w28.231");
  },
  get file_removed() {
    return tt("w28.232");
  },
  get created() {
    return tt("w28.233");
  },
  get edited() {
    return tt("w28.234");
  },
  get new_version() {
    return tt("w28.235");
  },
  get draft() {
    return tt("w28.236");
  },
  get submitted() {
    return tt("w28.237");
  },
  get in_progress() {
    return tt("w28.238");
  },
  get completed() {
    return tt("w28.239");
  },
  get rejected() {
    return tt("w28.240");
  },
  get returned() {
    return tt("w28.241");
  },
  get reassigned() {
    return tt("w28.242");
  },
  get acknowledged() {
    return tt("w28.243");
  },
  get progress() {
    return tt("w28.244");
  },
  get done() {
    return tt("w28.245");
  },
  get awaiting_confirmation() {
    return tt("w28.198");
  },
  get blocked() {
    return tt("w28.246");
  },
  get comment() {
    return tt("w28.247");
  },
  get clarify() {
    return tt("w28.248");
  },
  get updated() {
    return tt("w28.249");
  },
  get cancelled() {
    return tt("w28.250");
  },
  get confirmed() {
    return tt("w28.251");
  },
  get suggested() {
    return tt("w28.252");
  },
  get assigned() {
    return tt("w28.253");
  },
  get unassigned() {
    return tt("w28.254");
  },
  get published() {
    return tt("w28.255");
  },
  get substituted() {
    return tt("w28.256");
  },
  get conflict_detected() {
    return tt("w28.257");
  },
  get executed() {
    return tt("w28.258");
  },
  get not_executed() {
    return tt("w28.259");
  },
  get excuse_requested() {
    return tt("w28.260");
  },
  get change_requested() {
    return tt("w28.261");
  },
  get change_accepted() {
    return tt("w28.262");
  },
  get change_declined() {
    return tt("w28.263");
  },
  get invited() {
    return tt("w28.264");
  },
  get live_started() {
    return tt("w28.265");
  },
  get live_joined() {
    return tt("w28.266");
  },
  get live_ended() {
    return tt("w28.267");
  },
  get live_removed() {
    return tt("w28.268");
  },
  get live_allowed_back() {
    return tt("w28.168");
  },
  get rsvp_accepted() {
    return tt("w28.193");
  },
  get rsvp_declined() {
    return tt("w28.195");
  },
  get rsvp_rejected() {
    return tt("w28.188");
  },
  get attendance() {
    return tt("w28.269");
  },
  get minutes_started() {
    return tt("w28.270");
  },
  get minutes_new_version() {
    return tt("w28.271");
  },
  get minutes_confirmed() {
    return tt("w28.272");
  },
  get decision_added() {
    return tt("w28.273");
  },
};

export function Timeline({ entity, id }: { entity: string; id: string }) {
  const tt = useT();
  const ev = useEvents(entity, id);
  if (!ev.data?.length) return <p className="text-sm text-muted-foreground">{tt("w28.274")}</p>;
  return (
    <ol className="space-y-2">
      {ev.data.map((e) => (
        <li key={e.id} className="rounded-lg border bg-card p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{ACTIONS[e.action] ?? e.action}</span>
            <span className="text-xs text-muted-foreground">{fmt(e.created_at)}</span>
          </div>
          {(e.details?.note || e.details?.body || e.details?.reason) && (
            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
              {e.details.note ?? e.details.body ?? e.details.reason}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Attachments for a request/task: row via create_admin_file (checks role/type/size) → upload; reads go through signed URLs. */
export function AdminFiles({
  entity,
  id,
  canAdd,
  userId,
  doneAt,
  title = tt("w28.275"),
}: {
  entity: "task" | "request" | "meeting" | "duty";
  title?: string;
  id: string;
  canAdd: boolean;
  userId: string;
  doneAt?: string | null;
}) {
  const tt = useT();
  const q = useQuery({
    queryKey: ["adm-files", entity, id],
    queryFn: async () => {
      const fs = ((
        await db
          .from("files")
          .select("id, name, storage_path, size_bytes, uploaded_by, created_at")
          .eq("source_type", "admin")
          .eq("category", entity)
          .eq("source_id", id)
          .order("created_at")
      ).data ?? []) as Row[];
      const ps =
        fs.length && entity !== "duty"
          ? (((await db.rpc("adm_party_names" as never, { _entity: entity, _id: id } as never))
              .data ?? []) as Row[])
          : [];
      const nm = Object.fromEntries(ps.map((p) => [p.user_id, p.full_name]));
      return fs.map((f) => ({
        ...f,
        uploader: nm[f.uploaded_by] ?? tt("w28.276"),
      }));
    },
  });
  const all = q.data ?? [];
  // Files added after completion are addenda: shown separately, never counted as the original proof.
  const late = doneAt ? all.filter((f) => f["created_at"] > doneAt) : [];
  const files = all.filter((f) => !late.includes(f));
  return (
    <div className="space-y-2 rounded-xl border bg-card p-4">
      <p className="font-semibold">{title}</p>
      {!files.length && <p className="text-sm text-muted-foreground">{tt("w28.277")}</p>}
      <FileList
        files={files}
        onRemove={
          canAdd && !doneAt
            ? async (f) => {
                if (f["uploaded_by"] !== userId) return void toast.error(tt("w28.278"));
                const { error } = await db.rpc("remove_admin_file", {
                  _file: f["id"],
                });
                if (error) toast.error(arabicError(error));
                q.refetch();
              }
            : undefined
        }
      />
      {late.length > 0 && (
        <div className="space-y-1 border-t pt-2">
          <p className="text-sm font-medium">{tt("w28.279")}</p>
          <p className="text-xs text-muted-foreground">{tt("w28.280")}</p>
          <FileList files={late} />
          <ul className="text-xs text-muted-foreground">
            {late.map((f) => (
              <li key={f["id"]}>
                {f["name"]} — {f["uploader"]}، {fmt(f["created_at"])}
              </li>
            ))}
          </ul>
        </div>
      )}
      {canAdd && doneAt && <p className="text-xs text-muted-foreground">{tt("w28.281")}</p>}
      {canAdd && (
        <Uploader
          create={async (f) => {
            const { data, error } = await db.rpc("create_admin_file", {
              _entity: entity,
              _id: id,
              _name: f.name,
              _mime: f.type || "application/octet-stream",
              _size: f.size,
            });
            if (error) throw error;
            return (data as { id: string; storage_path: string }[])[0]!;
          }}
          release={(fid) => db.rpc("remove_admin_file", { _file: fid })}
          onDone={() => q.refetch()}
        />
      )}
    </div>
  );
}

export const ADM_PAGE = 25;
/** Exports cover every matching row: page through a list RPC (capped at 100 per call) until exhausted. */
export async function fetchAllRows(
  call: (offset: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Row[]> {
  const out: Row[] = [];
  for (let o = 0; o < 20000; o += 100) {
    const { data, error } = await call(o);
    if (error) throw error;
    const rows = (data ?? []) as Row[];
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

export function PagerBar({
  page,
  total,
  setPage,
  size = ADM_PAGE,
}: {
  page: number;
  total: number;
  setPage: (n: number) => void;
  size?: number;
}) {
  const tt = useT();
  if (total <= size) return null;
  const last = Math.ceil(total / size) - 1;
  return (
    <div className="flex items-center justify-center gap-2 text-sm">
      <button
        className="rounded-md border px-3 py-1 disabled:opacity-50"
        disabled={page === 0}
        onClick={() => setPage(page - 1)}
      >
        {tt("w28.282")}
      </button>
      <span>
        {tt("w28.283")} {page + 1} {tt("w28.73")} {last + 1} ({total})
      </span>
      <button
        className="rounded-md border px-3 py-1 disabled:opacity-50"
        disabled={page >= last}
        onClick={() => setPage(page + 1)}
      >
        {tt("w28.284")}
      </button>
    </div>
  );
}

/** Riyadh calendar helpers (school clock). */
export const riyadhToday = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) =>
  new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const weekStartOf = (d: string) => addDays(d, -new Date(d + "T00:00:00Z").getUTCDay());
export const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const dayName = (d: string) => tw(DAY_NAMES[new Date(d + "T00:00:00Z").getUTCDay()]!);
export const hm = (t?: string | null) => (t ? t.slice(0, 5) : "");
export const riyadhDate = (ts: string) =>
  new Date(ts).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
export const riyadhTime = (ts: string) =>
  new Date(ts).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
  });

export const DUTY_KIND: Record<string, string> = {
  get break() {
    return tt("w28.285");
  },
  get gate() {
    return tt("w28.286");
  },
  get corridor() {
    return tt("w28.287");
  },
  get prayer() {
    return tt("w28.288");
  },
  get bus() {
    return tt("w28.289");
  },
  get classroom() {
    return tt("w28.290");
  },
  get other() {
    return tt("w28.291");
  },
};
export const DUTY_STATUS: Record<string, string> = {
  get assigned() {
    return tt("w28.292");
  },
  get replaced() {
    return tt("w28.293");
  },
  get cancelled() {
    return tt("w28.294");
  },
};
export const EXEC_STATUS: Record<string, string> = {
  get pending() {
    return tt("w28.295");
  },
  get done() {
    return tt("w28.258");
  },
  get not_done() {
    return tt("w28.259");
  },
};
export const MEETING_STATUS: Record<string, string> = {
  get draft() {
    return tt("w28.202");
  },
  get scheduled() {
    return tt("w28.296");
  },
  get cancelled() {
    return tt("w28.201");
  },
  get held() {
    return tt("w28.297");
  },
};
export const RSVP: Record<string, string> = {
  get pending() {
    return tt("w28.298");
  },
  get accepted() {
    return tt("w28.299");
  },
  get declined() {
    return tt("w28.300");
  },
  get rejected() {
    return tt("w28.194");
  },
};
