import { useId, useState, type ReactNode } from "react";
import { ChildFinance } from "@/components/student-finance/family-finance";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  HeartHandshake,
  HeartPulse,
  Sparkles,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Landmark,
  School,
  UserRound,
} from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { StatusPill } from "@/components/family-visits/shared";
import { StudentHomework } from "@/components/homework/student-homework";
import { arabicError } from "@/lib/session";
import { cn } from "@/lib/utils";
import { HealthFile } from "@/components/health/health-file";
import { FamilyGuidance } from "@/components/guidance/family-summaries";
import { FamilyGifted } from "@/components/gifted/family";
import type { ChildTab } from "./search";
import { TimetableView } from "./timetable-view";
import { AttendanceCalendar, AttendanceReport } from "./attendance";
import { StudentDay } from "./student-day";
import { useT, localeOf } from "@/i18n";
import { lo } from "@/i18n/ws28";

/** One child's (or the student's own) overview. Everything comes from family_child, which checks the link on the server. */
export type ChildData = {
  student: {
    id: string;
    name: string;
    csmart_no: string | null;
    school_id: string;
    school: string;
    section: string | null;
    grade: string | null;
  };
  viewer: "guardian" | "student";
  timetable: {
    day: number;
    period: string;
    sort: number;
    start: string | null;
    end: string | null;
    subject: string;
    teacher: string | null;
  }[];
  classrooms: { id: string; title: string; subject: string }[];
  room: { id: string; title: string } | null;
  visits?:
    | {
        id: string;
        status: string;
        date: string;
        time: string;
        source: string;
      }[]
    | null;
  finance?: {
    linked: boolean;
    balance: number | null;
    currency: string | null;
    synced_at: string | null;
    payments: { amount: number; paid_at: string; ref: string | null }[];
    banks: { bank: string; holder: string; iban: string }[];
    links: { label: string; url: string }[];
    note: string | null;
  };
};

export function useChild(studentId: string) {
  return useQuery({
    queryKey: ["family-child", studentId],
    queryFn: async () => {
      const { data, error } = await db.rpc("family_child", {
        _student: studentId,
      });
      if (error) throw error;
      return data as ChildData;
    },
    retry: false,
  });
}

type Tab = ChildTab;

export function ChildOverview({
  studentId,
  initialTab,
  studentHome,
}: {
  studentId: string;
  initialTab?: ChildTab | undefined;
  studentHome?: ReactNode;
}) {
  const tt = useT();
  const q = useChild(studentId);
  const [want, setTab] = useState<Tab>(initialTab ?? "attendance");
  const tabListId = useId();
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return (q.error as { code?: string }).code === "42501" ||
      /not_allowed/.test(String((q.error as Error).message)) ? (
      <EmptyState title={tt("w28.695")} hint={tt("w28.696")} />
    ) : (
      <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
    );
  const d = q.data;
  if (!d) return <EmptyState title={tt("w28.697")} />;
  const guardian = d.viewer === "guardian";
  const tabs: { k: Tab; label: string; icon: typeof BookOpen }[] = [
    { k: "attendance", label: tt("w28.698"), icon: CalendarCheck },
    { k: "att_report", label: tt("w28.699"), icon: BarChart3 },
    { k: "schedule", label: tt("w28.700"), icon: CalendarDays },
    { k: "classrooms", label: tt("w28.701"), icon: School },
    { k: "homework", label: tt("w28.586"), icon: ClipboardList },
    { k: "gifted", label: tt("w28.702"), icon: Sparkles },
    ...(guardian
      ? [
          { k: "visits" as Tab, label: tt("w28.703"), icon: UserRound },
          { k: "finance" as Tab, label: tt("w28.704"), icon: Landmark },
          { k: "health" as Tab, label: tt("w28.705"), icon: HeartPulse },
          { k: "guidance" as Tab, label: tt("w28.706"), icon: HeartHandshake },
        ]
      : []),
  ];
  const tab: Tab = tabs.some((t) => t.k === want) ? want : "attendance";
  return (
    <div className="space-y-5">
      {studentHome && !guardian && (
        <StudentDay
          data={d}
          work={studentHome}
          onAttendance={() => {
            setTab("attendance");
            document.getElementById(tabListId)?.querySelector<HTMLElement>("[role=tab]")?.focus();
          }}
        />
      )}
      <div
        className="rounded-2xl border bg-gradient-to-l from-primary/10 via-card to-card p-5"
        aria-label={guardian ? tt("w28.707") : tt("w28.708")}
      >
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
          <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary text-xl font-bold text-primary-foreground">
            {d.student.name.trim().charAt(0)}
          </div>
          <div className="min-w-0">
            {guardian && <p className="text-xs text-muted-foreground">{tt("w28.709")}</p>}
            <p className="truncate text-xl font-bold">{d.student.name}</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full border bg-background px-2.5 py-1">
                {d.student.school}
              </span>
              {d.student.grade && (
                <span className="rounded-full border bg-background px-2.5 py-1">
                  {d.student.grade}
                </span>
              )}
              <span className="rounded-full border bg-background px-2.5 py-1">
                {d.student.section ? tt("w28.710", { section: d.student.section }) : tt("w28.647")}
              </span>
              <span className="rounded-full border bg-background px-2.5 py-1">
                C‑Smart: {d.student.csmart_no ?? tt("w28.711")}
              </span>
            </div>
          </div>
        </div>
      </div>
      <div
        id={tabListId}
        role="tablist"
        aria-label={guardian ? tt("w28.712") : tt("w28.713")}
        className="sticky top-0 z-10 -mx-1 scroll-mt-28 overflow-x-auto rounded-2xl border bg-card/95 p-1.5 backdrop-blur"
      >
        <div className="flex min-w-max gap-1">
          {tabs.map((t) => (
            <button
              key={t.k}
              role="tab"
              aria-selected={tab === t.k}
              onClick={() => setTab(t.k)}
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm transition",
                tab === t.k
                  ? "bg-primary font-semibold text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <t.icon className="size-4 shrink-0" />
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {tab === "attendance" && <AttendanceCalendar studentId={d.student.id} />}
      {tab === "att_report" && (
        <AttendanceReport studentId={d.student.id} studentName={d.student.name} />
      )}
      {tab === "schedule" && <TimetableView rows={d.timetable} />}
      {tab === "gifted" && <FamilyGifted studentId={d.student.id} />}
      {tab === "guidance" && guardian && <FamilyGuidance studentId={d.student.id} />}
      {tab === "classrooms" &&
        (!d.room || !d.classrooms.length ? (
          <EmptyState title={tt("w28.714")} />
        ) : (
          <div className="rounded-xl border bg-card p-4">
            <Link
              to="/app/classrooms/section/$id"
              params={{ id: d.room.id }}
              className="font-semibold text-primary"
            >
              {tt("w28.715")} {d.room.title} ←
            </Link>
            <ul className="mt-3 flex flex-wrap gap-2">
              {d.classrooms.map((c) => (
                <li key={c.id}>
                  <Link
                    to="/app/classrooms/section/$id"
                    params={{ id: d.room!.id }}
                    search={{ subject: c.id }}
                    className="inline-block rounded-full border px-3 py-1.5 text-sm hover:border-primary/40"
                  >
                    {c.subject}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      {tab === "homework" && <StudentHomework studentId={d.student.id} guardian={guardian} />}
      {tab === "visits" && guardian && (
        <div className="space-y-3">
          <Link
            to="/app/family-visits"
            className="inline-block rounded-md border px-3 py-1.5 text-sm text-primary"
          >
            {tt("w28.716")}
          </Link>
          {!d.visits?.length ? (
            <EmptyState title={tt("w28.717")} />
          ) : (
            <ul className="space-y-2">
              {d.visits.map((v) => (
                <li
                  key={v.id}
                  className="flex items-center justify-between rounded-xl border bg-card p-3 text-sm"
                >
                  <span>
                    {v.date} · {String(v.time).slice(0, 5)} ·{" "}
                    {v.source === "school" ? tt("w28.718") : tt("w28.719")}
                  </span>
                  <StatusPill s={v.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {tab === "finance" && guardian && (
        <div className="space-y-4">
          <ChildFinance studentId={d.student.id} />
          {d.finance?.linked && (
            <>
              <p className="text-sm font-semibold">{tt("w28.720")}</p>
              <Finance f={d.finance} />
            </>
          )}
        </div>
      )}
      {tab === "health" && guardian && <HealthFile studentId={d.student.id} />}
    </div>
  );
}

const money = (n: number, c: string | null) =>
  new Intl.NumberFormat(lo("ar-SA"), {
    style: "currency",
    currency: c ?? "SAR",
  }).format(Math.abs(n));

function Finance({ f }: { f: NonNullable<ChildData["finance"]> }) {
  const tt = useT();
  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-card p-5">
        {!f.linked ? (
          <>
            <p className="font-bold">{tt("w28.721")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{tt("w28.722")}</p>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {Number(f.balance) > 0
                ? tt("w28.723")
                : Number(f.balance) < 0
                  ? tt("w28.724")
                  : tt("w28.725")}
            </p>
            <p className="text-2xl font-bold">{money(Number(f.balance ?? 0), f.currency)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {tt("w28.726")}{" "}
              {f.synced_at
                ? new Date(f.synced_at).toLocaleString(lo("ar-SA"), {
                    timeZone: "Asia/Riyadh",
                  })
                : "—"}
            </p>
            <p className="mb-2 mt-4 font-semibold">{tt("w28.727")}</p>
            {!f.payments.length ? (
              <p className="text-sm text-muted-foreground">{tt("w28.728")}</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {f.payments.map((p, i) => (
                  <li key={i} className="flex justify-between">
                    <span>
                      {new Date(p.paid_at).toLocaleDateString(lo("ar-SA"), {
                        timeZone: "Asia/Riyadh",
                      })}
                      {p.ref ? ` · ${p.ref}` : ""}
                    </span>
                    <span>{money(p.amount, f.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      {(f.banks.length > 0 || f.links.length > 0) && (
        <div className="rounded-xl border bg-card p-5">
          <p className="mb-2 font-semibold">{tt("w28.729")}</p>
          {f.banks.map((b, i) => (
            <p key={i} className="text-sm">
              {b.bank} — {b.holder} —{" "}
              <span dir="ltr" className="font-mono">
                {b.iban}
              </span>
            </p>
          ))}
          <div className="mt-3 flex flex-wrap gap-2">
            {f.links.map((l, i) => (
              <a
                key={i}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border px-3 py-1.5 text-sm text-primary"
              >
                {l.label} ↗
              </a>
            ))}
          </div>
          {f.note && <p className="mt-2 text-sm text-muted-foreground">{f.note}</p>}
          <p className="mt-3 text-xs text-muted-foreground">{tt("w28.730")}</p>
        </div>
      )}
    </div>
  );
}
