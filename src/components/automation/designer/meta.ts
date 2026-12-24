import {
  Bell,
  BellRing,
  Flag,
  ListChecks,
  FileSearch,
  Hourglass,
  GitBranch,
  Split,
  OctagonX,
  Filter,
  Zap,
  Wrench,
  FileText,
  BarChart3,
  PenLine,
  Timer,
  type LucideIcon,
} from "lucide-react";
import type { NodeKind } from "./flow";
import { tr, tl } from "@/i18n";
import { lazy } from "../lazy";

export const KIND = lazy<
  Record<
    NodeKind,
    {
      l: string;
      d: string;
      i: LucideIcon;
      group: "start" | "cond" | "action" | "flow";
    }
  >
>(() => ({
  trigger: {
    l: tr("au.runs.28"),
    d: tr("au.d_meta.1"),
    i: Zap,
    group: "start",
  },
  filter: {
    l: tr("au.d_meta.2"),
    d: tr("au.d_meta.3"),
    i: Filter,
    group: "cond",
  },
  if: {
    l: tr("au.d_meta.4"),
    d: tr("au.d_meta.5"),
    i: GitBranch,
    group: "cond",
  },
  notify: {
    l: tr("au.d_sim.1"),
    d: tr("au.d_meta.6"),
    i: Bell,
    group: "action",
  },
  reminder: {
    l: tr("au.d_sim.2"),
    d: tr("au.d_meta.7"),
    i: BellRing,
    group: "action",
  },
  escalate: {
    l: tr("au.d_sim.3"),
    d: tr("au.d_meta.8"),
    i: Flag,
    group: "action",
  },
  task: {
    l: tr("au.d_nested.2"),
    d: tr("au.d_meta.9"),
    i: ListChecks,
    group: "action",
  },
  review: {
    l: tr("au.d_meta.10"),
    d: tr("au.d_meta.11"),
    i: FileSearch,
    group: "action",
  },
  mt_request: {
    l: tr("au.d_meta.12"),
    d: tr("au.d_meta.13"),
    i: Wrench,
    group: "action",
  },
  hr_letter: {
    l: tr("au.d_meta.14"),
    d: tr("au.d_meta.15"),
    i: FileText,
    group: "action",
  },
  report: {
    l: tr("au.d_meta.16"),
    d: tr("au.d_meta.17"),
    i: BarChart3,
    group: "action",
  },
  set: {
    l: tr("au.d_meta.18"),
    d: tr("au.d_meta.19"),
    i: PenLine,
    group: "action",
  },
  wait_until: {
    l: tr("au.d_meta.20"),
    d: tr("au.d_meta.21"),
    i: Timer,
    group: "flow",
  },
  wait: {
    l: tr("au.d_meta.22"),
    d: tr("au.d_meta.23"),
    i: Hourglass,
    group: "flow",
  },
  parallel: {
    l: tr("au.d_meta.24"),
    d: tr("au.d_meta.25"),
    i: Split,
    group: "flow",
  },
  stop: {
    l: tr("au.templates.52"),
    d: tr("au.d_meta.26"),
    i: OctagonX,
    group: "flow",
  },
}));
export const START_TYPES = lazy<{ k: string; l: string; types: string[] }[]>(() => [
  { k: "event", l: tr("au.d_meta.27"), types: ["event"] },
  {
    k: "condition",
    l: tr("au.templates.26"),
    types: ["condition", "on_change"],
  },
  {
    k: "schedule",
    l: tr("au.d_meta.28"),
    types: ["every_5m", "every_15m", "every_30m", "hourly", "daily", "weekly", "monthly", "at"],
  },
  { k: "manual", l: tr("au.d_meta.29"), types: ["manual"] },
]);
const SERVER = lazy<[RegExp, string][]>(() => [
  [/forbidden|permission denied|42501/, tr("au.d_meta.30")],
  [/simulate the saved rule first/, tr("au.d_meta.31")],
  [/submit for approval first/, tr("au.d_meta.32")],
  [/no changes to approve/, tr("au.d_meta.33")],
  [/rule changed since submission/, tr("au.d_meta.34")],
  [/rule is not awaiting review/, tr("au.d_meta.35")],
  [/rule is not awaiting a decision/, tr("au.d_meta.36")],
  [/high risk rules are approved by the system manager only/, tr("au.d_meta.37")],
  [/high risk rules are activated by the system manager only/, tr("au.d_meta.38")],
  [/cannot approve your own or reviewed rule/, tr("au.d_meta.39")],
  [/cannot decide on your own rule/, tr("au.d_meta.40")],
  [/separate approver required/, tr("au.d_meta.41")],
  [/submitter delegation ended/, tr("au.d_meta.42")],
  [/approval authority ended/, tr("au.d_meta.43")],
  [/reason required/, tr("au.d_meta.44")],
  [/cannot delegate to yourself/, tr("au.d_meta.45")],
  [/user already has full authority/, tr("au.d_meta.46")],
  [/not a staff member/, tr("au.d_meta.47")],
  [/scope exceeds the user's schools/, tr("au.d_meta.48")],
  [/end must be after start/, tr("au.d_meta.49")],
  [/action not delegable/, tr("au.d_meta.50")],
  [/choose schools or all/, tr("au.d_meta.51")],
  [/already revoked/, tr("au.d_meta.52")],
  [/recipient (\w+) already notified by an existing service/, tr("au.d_meta.53")],
  [/recipient (\w+) not allowed/, tr("au.d_meta.54")],
  [/assignee (\w+) not allowed/, tr("au.d_meta.55")],
  [/guardian not allowed/, tr("au.d_meta.56")],
  [/central events notify the owner only/, tr("au.d_meta.57")],
  [/variables are not allowed in family messages/, tr("au.d_meta.58")],
  [/variable (\w+) not allowed/, tr("au.d_meta.59")],
  [/message may not contain code or markup/, tr("au.d_meta.60")],
  [/schedule (\w+) does not fit this event/, tr("au.d_meta.61")],
  [/at needs a future Riyadh time/, tr("au.d_meta.62")],
  [/tasks need a school event/, tr("au.d_meta.63")],
  [/too many steps/, tr("au.d_meta.64")],
  [/too many conditions/, tr("au.d_meta.65")],
  [/nesting too deep/, tr("au.d_meta.66")],
  [/unknown operator|operator .* not valid/, tr("au.d_meta.67")],
  [
    /number expected|percent 0..100|date YYYY-MM-DD|boolean expected|text expected|unknown status value|one value required|list value required/,
    tr("au.d_meta.68"),
  ],
  [/unknown variable/, tr("au.d_meta.69")],
  [/name 3..120/, tr("au.d_meta.70")],
  [/event not ready/, tr("au.d_meta.71")],
  [/step (\w+) not available/, tr("au.d_meta.72")],
  [/archived rule/, tr("au.d_meta.73")],
  [/approve first/, tr("au.d_meta.74")],
  [/choose a maintenance category/, tr("au.d_meta.75")],
  [/this event has no employee/, tr("au.d_meta.76")],
  [/choose an active letter template/, tr("au.d_meta.77")],
  [/choose who may open the report/, tr("au.d_flow.33")],
  [/report fields/, tr("au.d_meta.78")],
  [/report source not available/, tr("au.d_meta.79")],
  [/field\/value not allowed/, tr("au.d_meta.80")],
  [/grouped mode/, tr("au.d_meta.81")],
  [/check every|maximum wait/, tr("au.d_meta.82")],
  [/wait until: choose a date field/, tr("au.d_meta.83")],
  [/choose an approved WhatsApp template/, tr("au.d_meta.84")],
  [/map every template variable/, tr("au.d_meta.85")],
  [/template variable (\w+) needs a value/, tr("au.d_meta.86")],
  [/channel (\w+) is not ready/, tr("au.d_meta.87")],
  [/template set without the WhatsApp channel/, tr("au.d_meta.88")],
  [/escalation uses internal notifications only/, tr("au.d_meta.89")],
  [/WhatsApp is not allowed for restricted events/, tr("au.d_meta.90")],
  [/choose a bus maintenance category/, tr("au.d_meta.91")],
  [/choose a bus/, tr("au.d_flow.24")],
  [/document text/, tr("au.d_meta.92")],
  [/choose who may open the document/, tr("au.d_meta.93")],
  [/instant reaction is not available/, tr("au.d_meta.94")],
  [/school/i, tr("au.d_meta.95")],
]);
export function serverMsg(m: string): string {
  for (const [r, s] of SERVER) {
    const x = r.exec(m);
    if (x) return s.replace("$1", x[1] ?? "");
  }
  return tl(m);
}
