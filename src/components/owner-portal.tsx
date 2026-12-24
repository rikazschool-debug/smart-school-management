import { tl } from "@/i18n";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  MessagesSquare,
  UsersRound,
  Star,
  ArrowLeft,
  Building2,
  Construction,
  IdCard,
  KeyRound,
  Link2,
  Lock,
  PauseCircle,
  PencilLine,
  Plus,
  ShieldCheck,
  Wallet,
  Wrench,
  Bus,
  UserPlus,
  Megaphone,
  CalendarDays,
  type LucideIcon,
  LifeBuoy,
  Phone,
  Plug,
  Zap,
  Landmark,
} from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { tr } from "@/i18n";

export type SectionKey =
  "school_admin" | "admissions" | "finance" | "operations" | "hr" | "comm_hub";
export const SECTION_LABELS: Record<SectionKey, string> = {
  get school_admin() {
    return tr("ws24.ownerportal.351");
  },
  get admissions() {
    return tr("ws24.ownerportal.352");
  },
  get finance() {
    return tr("ws24.ownerportal.353");
  },
  get operations() {
    return tr("ws24.ownerportal.354");
  },
  get hr() {
    return tr("ws24.ownerportal.355");
  },
  get comm_hub() {
    return tr("ws24.ownerportal.356");
  },
};

/** Section availability set by the platform owner; read fresh from the server (no cache across sessions). */
export function useOrgSections(orgId: string | null) {
  return useQuery({
    queryKey: ["org-sections", orgId],
    enabled: !!orgId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await db.rpc("org_sections_get", { _org: orgId });
      if (error) throw error;
      return Object.fromEntries((data as Row[]).map((r) => [r["section"], r])) as Record<
        SectionKey,
        Row
      >;
    },
  });
}

/** Per-school overview for the owner (server-checked: owner/platform admin only). */
export function useSchoolsOverview(orgId: string | null) {
  return useQuery({
    queryKey: ["schools-overview", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await db.rpc("org_schools_overview", {
        _org: orgId,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
}

export function SectionLocked() {
  return (
    <div className="rounded-xl border border-dashed bg-card p-8 text-center">
      <Lock className="mx-auto mb-3 size-8 text-muted-foreground" />
      <p className="font-bold">{tr("ws24.ownerportal.449")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{tr("ws24.ownerportal.450")}</p>
    </div>
  );
}

export function UnderConstruction({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-dashed bg-card p-8 text-center">
      <Construction className="mx-auto mb-3 size-8 text-muted-foreground" />
      <p className="font-bold">
        {title} {tr("ws24.ownerportal.451")}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{hint ?? tr("ws24.ownerportal.357")}</p>
    </div>
  );
}

type Feature = {
  icon: LucideIcon;
  label: string;
  to: string;
  search?: Record<string, unknown>;
};
type Card = {
  key: string;
  section?: SectionKey;
  title: string;
  desc: string;
  to: string;
  icon: LucideIcon;
  note?: string;
  features: Feature[];
  open: string;
};

const CARDS: Card[] = [
  {
    key: "schools",
    section: "school_admin",
    get title() {
      return tr("ws24.ownerportal.351");
    },
    icon: Building2,
    to: "/app/school-home",
    get open() {
      return tr("ws24.ownerportal.358");
    },
    get desc() {
      return tr("ws24.ownerportal.359");
    },
    features: [
      {
        icon: Plus,
        get label() {
          return tr("ws24.ownerportal.360");
        },
        to: "/app/school-home",
      },
      {
        icon: CalendarDays,
        get label() {
          return tr("ws24.ownerportal.361");
        },
        to: "/app/academic-years",
      },
      {
        icon: PencilLine,
        get label() {
          return tr("ws24.ownerportal.362");
        },
        to: "/app/schools",
      },
      {
        icon: PauseCircle,
        get label() {
          return tr("ws24.ownerportal.363");
        },
        to: "/app/schools",
      },
      {
        icon: Link2,
        get label() {
          return tr("ws24.ownerportal.364");
        },
        to: "/app/schools",
      },
      {
        icon: UserPlus,
        get label() {
          return tr("ws24.ownerportal.352");
        },
        to: "/app/admissions",
        search: { tab: "apps" },
      },
      {
        icon: Link2,
        get label() {
          return tr("ws24.ownerportal.365");
        },
        to: "/app/org-docs",
        search: { tab: "docs" },
      },
      {
        icon: Link2,
        get label() {
          return tr("ws24.ownerportal.366");
        },
        to: "/app/family-visits",
        search: {},
      },
      {
        icon: CalendarDays,
        get label() {
          return tr("ws24.ownerportal.367");
        },
        to: "/app/admin/meetings",
      },
      {
        icon: MessagesSquare,
        get label() {
          return tr("ws24.ownerportal.368");
        },
        to: "/app/collaboration",
        search: { tab: "community" },
      },
      {
        icon: BookOpen,
        get label() {
          return tr("ws24.ownerportal.369");
        },
        to: "/app/collaboration",
        search: { tab: "library" },
      },
    ],
  },
  {
    key: "transport",
    section: "operations",
    get title() {
      return tr("ws24.ownerportal.354");
    },
    icon: Bus,
    to: "/app/bus-maintenance",
    get open() {
      return tr("ws24.ownerportal.370");
    },
    get desc() {
      return tr("ws24.ownerportal.371");
    },
    features: [
      {
        icon: Bus,
        get label() {
          return tr("ws24.ownerportal.372");
        },
        to: "/app/bus-maintenance",
        search: { tab: "buses" },
      },
      {
        icon: Wrench,
        get label() {
          return tr("ws24.ownerportal.373");
        },
        to: "/app/bus-maintenance",
        search: { tab: "requests" },
      },
      {
        icon: Construction,
        get label() {
          return tr("ws24.ownerportal.374");
        },
        to: "/app/transport",
      },
    ],
  },
  {
    key: "school_maint",
    section: "operations",
    get title() {
      return tr("ws24.ownerportal.375");
    },
    icon: Wrench,
    to: "/app/maintenance",
    get open() {
      return tr("ws24.ownerportal.376");
    },
    get desc() {
      return tr("ws24.ownerportal.377");
    },
    features: [
      {
        icon: Plus,
        get label() {
          return tr("ws24.ownerportal.378");
        },
        to: "/app/maintenance",
        search: { new: "1" },
      },
      {
        icon: Wrench,
        get label() {
          return tr("ws24.ownerportal.379");
        },
        to: "/app/maintenance",
      },
    ],
  },
  {
    key: "hr",
    section: "hr",
    get title() {
      return tr("ws24.ownerportal.355");
    },
    icon: IdCard,
    to: "/app/hr",
    get open() {
      return tr("ws24.ownerportal.380");
    },
    get note() {
      return tr("ws24.ownerportal.381");
    },
    get desc() {
      return tr("ws24.ownerportal.382");
    },
    features: [
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.383");
        },
        to: "/app/hr",
      },
      {
        icon: Star,
        get label() {
          return tr("ws24.ownerportal.384");
        },
        to: "/app/evaluation",
        search: { tab: "summary" },
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.385");
        },
        to: "/app/hr/training",
      },
      {
        icon: Plus,
        get label() {
          return tr("ws24.ownerportal.386");
        },
        to: "/app/hr",
        search: { add: "1" },
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.387");
        },
        to: "/app/hr/letters",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.388");
        },
        to: "/app/hr/leave",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.389");
        },
        to: "/app/hr/attendance",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.390");
        },
        to: "/app/hr/payroll",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.391");
        },
        to: "/app/hr/recruit",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.392");
        },
        to: "/app/hr/assets",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.393");
        },
        to: "/app/hr/performance",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.394");
        },
        to: "/app/hr/insurance",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.395");
        },
        to: "/app/hr/housing",
      },
      {
        icon: IdCard,
        get label() {
          return tr("ws24.ownerportal.396");
        },
        to: "/app/hr/reports",
      },
    ],
  },
  {
    key: "finance",
    section: "finance",
    get title() {
      return tr("ws24.ownerportal.353");
    },
    icon: Wallet,
    to: "/app/finance",
    get open() {
      return tr("ws24.ownerportal.397");
    },
    get desc() {
      return tr("ws24.ownerportal.398");
    },
    features: [
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.399");
        },
        to: "/app/procurement",
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.400");
        },
        to: "/app/finance",
      },
    ],
  },
  {
    key: "hub",
    section: "comm_hub",
    get title() {
      return tr("ws24.ownerportal.356");
    },
    icon: Megaphone,
    to: "/app/hub",
    get open() {
      return tr("ws24.ownerportal.401");
    },
    get desc() {
      return tr("ws24.ownerportal.402");
    },
    features: [
      {
        icon: Megaphone,
        get label() {
          return tr("ws24.ownerportal.403");
        },
        to: "/app/hub",
      },
      {
        icon: Megaphone,
        get label() {
          return tr("ws24.ownerportal.404");
        },
        to: "/app/hub",
        search: { tab: "circulars" },
      },
    ],
  },
  {
    key: "support",
    get title() {
      return tr("ws24.ownerportal.405");
    },
    icon: LifeBuoy,
    to: "/app/support",
    get open() {
      return tr("ws24.ownerportal.406");
    },
    get desc() {
      return tr("ws24.ownerportal.407");
    },
    features: [
      {
        icon: LifeBuoy,
        get label() {
          return tr("ws24.ownerportal.408");
        },
        to: "/app/support",
        search: { tab: "summary" },
      },
      {
        icon: LifeBuoy,
        get label() {
          return tr("ws24.ownerportal.409");
        },
        to: "/app/support",
        search: { tab: "manage" },
      },
      {
        icon: Phone,
        get label() {
          return tr("ws24.ownerportal.410");
        },
        to: "/app/calls",
        search: { mq: "live" },
      },
    ],
  },
  {
    key: "integrations",
    get title() {
      return tr("ws24.ownerportal.411");
    },
    icon: Plug,
    to: "/app/integrations",
    get open() {
      return tr("ws24.ownerportal.412");
    },
    get desc() {
      return tr("ws24.ownerportal.413");
    },
    features: [
      { icon: Landmark, label: "إدارة الربط البنكي", to: "/app/banking" },
      {
        icon: KeyRound,
        get label() {
          return tr("ws24.page.111");
        },
        to: "/app/integrations",
        search: { tab: "keys" },
      },
      {
        icon: Plug,
        get label() {
          return tr("ws24.page.113");
        },
        to: "/app/integrations",
        search: { tab: "logs" },
      },
      {
        icon: Plug,
        get label() {
          return tr("ws24.page.114");
        },
        to: "/app/integrations",
        search: { tab: "webhooks" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.page.115");
        },
        to: "/app/integrations",
        search: { tab: "inbox" },
      },
    ],
  },
  {
    key: "automation",
    get title() {
      return tr("ws24.ownerportal.414");
    },
    icon: Zap,
    to: "/app/automation",
    get open() {
      return tr("ws24.ownerportal.415");
    },
    get desc() {
      return tr("ws24.ownerportal.416");
    },
    features: [
      {
        icon: Zap,
        get label() {
          return tr("ws24.ownerportal.417");
        },
        to: "/app/automation",
        search: { tab: "rules" },
      },
      {
        icon: Zap,
        get label() {
          return tr("ws24.ownerportal.418");
        },
        to: "/app/automation",
        search: { tab: "designer" },
      },
      {
        icon: Zap,
        get label() {
          return tr("ws24.ownerportal.419");
        },
        to: "/app/automation",
        search: { tab: "monitor" },
      },
    ],
  },
  {
    key: "users",
    get title() {
      return tr("ws24.ownerportal.420");
    },
    icon: ShieldCheck,
    to: "/app/permissions",
    get open() {
      return tr("ws24.ownerportal.421");
    },
    get desc() {
      return tr("ws24.ownerportal.422");
    },
    features: [
      {
        icon: Link2,
        get label() {
          return tr("ws24.ownerportal.423");
        },
        to: "/app/members",
      },
      {
        icon: KeyRound,
        get label() {
          return tr("ws24.ownerportal.424");
        },
        to: "/app/permissions",
      },
    ],
  },
];

/** Group-wide figures shown as a strip above the sections (real data from schools overview). */
function SchoolsStats({ orgId }: { orgId: string | null }) {
  const q = useSchoolsOverview(orgId);
  if (q.isLoading)
    return (
      <div
        className="h-[92px] animate-pulse rounded-2xl bg-secondary/50"
        aria-label={tr("ws24.ownerportal.425")}
      />
    );
  if (q.error || !q.data) return null;
  const active = q.data.filter((s) => s["is_active"]).length;
  const paused = q.data.length - active;
  const staff = q.data.reduce((a, s) => a + Number(s["staff_total"] ?? 0), 0);
  const students = q.data.reduce((a, s) => a + Number(s["students"] ?? 0), 0);
  const items = [
    { v: active, l: tr("ws24.ownerportal.426"), icon: Building2 },
    { v: paused, l: tr("ws24.ownerportal.427"), icon: PauseCircle },
    { v: staff, l: tr("ws24.ownerportal.428"), icon: IdCard },
    { v: students, l: tr("ws24.panels.185"), icon: UserPlus },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((i, n) => (
        <div
          key={i.l}
          className={
            "relative overflow-hidden rounded-2xl border p-4 shadow-sm " +
            (n === 0 ? "border-primary bg-primary text-primary-foreground" : "bg-card")
          }
        >
          <i.icon
            className={
              "absolute -bottom-3 -start-3 size-20 " +
              (n === 0 ? "text-primary-foreground/10" : "text-primary/5")
            }
          />
          <div className="relative flex items-center justify-between gap-3">
            <div>
              <dt
                className={
                  "text-xs font-medium " +
                  (n === 0 ? "text-primary-foreground/80" : "text-muted-foreground")
                }
              >
                {i.l}
              </dt>
              <dd className="mt-1.5 font-display text-3xl font-bold leading-none tabular-nums">
                {i.v.toLocaleString("en-US")}
              </dd>
            </div>
            <span
              className={
                "grid size-11 shrink-0 place-items-center rounded-xl " +
                (n === 0 ? "bg-primary-foreground/15" : "bg-primary/10 text-primary")
              }
            >
              <i.icon className="size-5" />
            </span>
          </div>
        </div>
      ))}
    </dl>
  );
}

const CAP = 4;
function SectionCard({ c, locked }: { c: Card; locked: boolean }) {
  const [all, setAll] = useState(false);
  const list = all ? c.features : c.features.slice(0, CAP);
  const more = c.features.length - CAP;
  return (
    <section
      aria-labelledby={`card-${c.key}`}
      aria-disabled={locked || undefined}
      className={
        "group flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition-all duration-200 " +
        (locked ? "opacity-60" : "hover:border-primary/40 hover:shadow-lg")
      }
    >
      <div className="flex items-start gap-3 bg-gradient-to-b from-primary/[0.06] to-transparent p-4 pb-3">
        <span
          className={
            "grid size-11 shrink-0 place-items-center rounded-xl shadow-sm transition-colors " +
            (locked ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground")
          }
        >
          {locked ? <Lock className="size-5" /> : <c.icon className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`card-${c.key}`} className="font-display text-base font-bold leading-snug">
            {locked ? (
              c.title
            ) : (
              <Link
                to={c.to}
                className="hover:text-primary focus-visible:outline-none focus-visible:underline"
              >
                {c.title}
              </Link>
            )}
          </h2>
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-background/80 px-2 py-0.5 text-[11px] ring-1 ring-border">
            {locked ? (
              <span className="text-muted-foreground">{tr("ws24.ownerportal.452")}</span>
            ) : c.note ? (
              <>
                <span className="size-1.5 rounded-full bg-warning" />
                <span className="text-muted-foreground">{c.note}</span>
              </>
            ) : (
              <>
                <span className="size-1.5 rounded-full bg-success" />
                <span className="text-success">{tr("ws24.resources.293")}</span>
              </>
            )}
          </p>
        </div>
      </div>
      <p
        className="line-clamp-2 min-h-10 px-4 text-xs leading-5 text-muted-foreground"
        title={c.desc}
      >
        {c.desc}
      </p>
      {locked ? (
        <p className="mt-auto p-4 text-xs text-muted-foreground">{tr("ws24.ownerportal.453")}</p>
      ) : (
        <>
          <ul className="mt-3 flex-1 divide-y border-t px-2">
            {list.map((f) => (
              <li key={f.label}>
                <Link
                  to={f.to}
                  {...(f.search ? { search: f.search } : {})}
                  className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-[13px] transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <f.icon className="size-4 shrink-0 text-primary/70" />
                  <span className="flex-1 truncate">{f.label}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-2 border-t bg-secondary/30 px-4 py-2.5">
            {more > 0 ? (
              <button
                type="button"
                onClick={() => setAll((v) => !v)}
                aria-expanded={all}
                className="text-xs font-semibold text-muted-foreground hover:text-primary"
              >
                {all ? tr("ws24.ownerportal.429") : tr("ws24.ownerportal.430", { more })}
              </button>
            ) : (
              <span />
            )}
            <Link
              to={c.to}
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {c.open}
              <ArrowLeft className="size-3.5 ltr:rotate-180" />
            </Link>
          </div>
        </>
      )}
    </section>
  );
}

export function OwnerPortal({ orgId }: { orgId: string | null }) {
  const q = useOrgSections(orgId);
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const schoolsOn = q.data?.["school_admin"]?.["enabled"] !== false;
  return (
    <div className="space-y-6">
      {schoolsOn && <SchoolsStats orgId={orgId} />}
      <div>
        <h2 className="mb-3 font-display text-sm font-bold text-muted-foreground">
          {tr("ws24.ownerportal.454")}
        </h2>
        <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {CARDS.map((c) => (
            <SectionCard
              key={c.key}
              c={c}
              locked={c.section ? q.data?.[c.section]?.["enabled"] === false : false}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** «المالية والمحاسبة» landing: one card per finance sub-section, same look as the owner home (new sub-sections are added here). */
const FIN_CARDS: Card[] = [
  {
    key: "procurement",
    section: "finance",
    get title() {
      return tr("ws24.ownerportal.399");
    },
    icon: Wallet,
    to: "/app/procurement",
    get open() {
      return tr("ws24.ownerportal.431");
    },
    get desc() {
      return tr("ws24.ownerportal.432");
    },
    features: [
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.433");
        },
        to: "/app/procurement",
        search: { tab: "summary" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.434");
        },
        to: "/app/procurement",
        search: { tab: "custodies" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.435");
        },
        to: "/app/procurement",
        search: { tab: "invoices" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.437");
        },
        to: "/app/procurement",
        search: { tab: "requests" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.438");
        },
        to: "/app/procurement",
        search: { tab: "reports" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.439");
        },
        to: "/app/procurement",
        search: { tab: "archive" },
      },
    ],
  },
  {
    key: "student_accounts",
    section: "finance",
    get title() {
      return tr("ws24.ownerportal.400");
    },
    icon: Wallet,
    to: "/app/finance",
    get open() {
      return tr("ws24.ownerportal.440");
    },
    get desc() {
      return tr("ws24.ownerportal.441");
    },
    features: [
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.442");
        },
        to: "/app/finance",
        search: { v: "dashboard" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.443");
        },
        to: "/app/finance",
        search: { v: "collect" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.444");
        },
        to: "/app/finance",
        search: { v: "receipts" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.445");
        },
        to: "/app/finance",
        search: { v: "arrears" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.446");
        },
        to: "/app/finance",
        search: { v: "accounts" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.447");
        },
        to: "/app/finance",
        search: { v: "statements" },
      },
      {
        icon: Wallet,
        get label() {
          return tr("ws24.ownerportal.448");
        },
        to: "/app/finance",
        search: { v: "previous" },
      },
    ],
  },
];
export function FinancePortal({ orgId }: { orgId: string | null }) {
  const q = useOrgSections(orgId);
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const locked = q.data?.finance?.["enabled"] === false;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {FIN_CARDS.map((c) => (
        <SectionCard key={c.key} c={c} locked={locked} />
      ))}
    </div>
  );
}
