import { tr } from "@/i18n/ws18";
import { PageHeader } from "@/components/states";
import type React from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Banknote, BriefcaseBusiness, CalendarClock, CalendarDays, ChevronLeft, ClipboardCheck, FileChartColumn, FileSignature, Files, GraduationCap, House, Landmark, Mail, PackageCheck, ShieldCheck, UsersRound } from "lucide-react";

const groups = [
  { label: "nv.1", items: [
    { label: "nv.2", to: "/app/hr", icon: UsersRound },
    { label: "nv.3", to: "/app/hr/contracts", icon: FileSignature },
    { label: "nv.4", to: "/app/hr/documents", icon: Files },
    { label: "nv.5", to: "/app/hr/letters", icon: Mail },
  ] },
  { label: "nv.6", items: [
    { label: "nv.7", to: "/app/hr/attendance", icon: CalendarClock },
    { label: "nv.8", to: "/app/hr/leave", icon: CalendarDays },
    { label: "nv.9", to: "/app/hr/payroll", icon: Banknote },
    { label: "nv.10", to: "/app/hr/opening", icon: Landmark },
  ] },
  { label: "nv.11", items: [
    { label: "nv.12", to: "/app/hr/recruit", icon: BriefcaseBusiness },
    { label: "nv.13", to: "/app/hr/assets", icon: PackageCheck },
    { label: "nv.14", to: "/app/hr/insurance", icon: ShieldCheck },
    { label: "nv.15", to: "/app/hr/housing", icon: House },
  ] },
  { label: "nv.16", items: [
    { label: "nv.17", to: "/app/hr/performance", icon: ClipboardCheck },
    { label: "nv.18", to: "/app/hr/reports", icon: FileChartColumn },
  ] },
] as const;

type Item = { label: string; to: string; icon: typeof UsersRound };
const items: Item[] = groups.map(({ label, items }) => items.map((i) => ({ ...i, group: label }))).reduce<Item[]>((a, b) => a.concat(b), []);
const extra: Record<string, Item & { group: string }> = { "/app/hr/training": { label: "nv.19", to: "/app/hr/training", icon: GraduationCap, group: "nv.11" } };

function useCurrent() {
  const path = useRouterState({ select: (s) => s.location.pathname.replace(/\/+$/, "") || "/" });
  const hit = groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label as string }))).find((i) => i.to === path);
  return hit ?? extra[path] ?? null;
}

export function HrNavigation() {
  return (
    <nav aria-label={tr("nv.20")} className="mb-7 rounded-2xl border bg-card p-2 shadow-sm sm:p-3">
      <ul className="-mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 sm:gap-2 lg:grid-cols-5 xl:grid-cols-7">
        {items.map(({ label, to, icon: Icon }) => (
          <li key={to} className="w-[6.75rem] min-w-0 shrink-0 snap-start sm:w-auto">
            <Link to={to} activeOptions={{ exact: true }} activeProps={{ "aria-current": "page" }}
              className="group relative flex h-[5.25rem] min-w-0 flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-transparent px-2 text-center text-card-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:bg-primary/5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground aria-[current=page]:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/10 transition-colors group-hover:bg-primary/15 group-aria-[current=page]:bg-primary-foreground/15 group-aria-[current=page]:text-primary-foreground group-aria-[current=page]:ring-primary-foreground/20">
                <Icon className="size-5" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 whitespace-normal text-xs font-bold leading-4">{tr(label)}</span>
              <span aria-hidden className="absolute inset-x-0 bottom-0 mx-auto h-1 w-0 rounded-t-full bg-accent transition-all duration-200 group-aria-[current=page]:w-10" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Shared top of every HR page: breadcrumb, branded title band and the section tiles. */
export function HrPageTop({ title, desc, action, nav = true, home }: { title: string; desc?: string; action?: React.ReactNode; nav?: boolean; home?: boolean }) {
  const cur = useCurrent();
  const Icon = cur?.icon ?? UsersRound;
  const isRoot = cur?.to === "/app/hr";
  return (
    <>
      <PageHeader title={isRoot ? tr("nv.21") : title} {...(desc ? { desc } : {})} action={action} eyebrow={home ? tr("nv.22") : tr("nv.21")} />
      {nav && <HrNavigation />}
    </>
  );
}
