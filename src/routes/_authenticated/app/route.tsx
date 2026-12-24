import { RikazLogo } from "@/components/logo";
import { admissionsTitle, validateAdSearch } from "@/components/admissions/search";
import {
  createFileRoute,
  Link,
  Outlet,
  useCanGoBack,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { ConfirmHost } from "@/components/confirm";
import { SchoolLogo } from "@/components/school-logo";
import { useOrgLogo } from "@/components/org-logo";
import { ExportBrandSync } from "@/components/export-brand-sync";
import { IntegrationSections, INT_TABS } from "@/components/integrations/sections";
import { NavigationSection } from "@/components/navigation-section";
import { navigationGroups } from "@/lib/navigation-groups";
import { selectCls } from "@/components/ui/native-select";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useOpsStaff } from "@/lib/ops-staff";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ClipboardCheck,
  Award,
  Briefcase,
  Bell,
  MonitorPlay,
  BookOpen,
  LifeBuoy,
  Megaphone,
  UserCircle,
  DoorOpen,
  ScanLine,
  ClipboardList,
  MessagesSquare,
  Building2,
  CalendarDays,
  GraduationCap,
  Home,
  LogOut,
  Menu,
  Network,
  School,
  ShieldCheck,
  UserCog,
  Users,
  UsersRound,
  ReceiptText,
  Wallet,
  Phone,
  KeyRound,
  LayoutDashboard,
  Wrench,
  Bus,
  Shirt,
  Landmark,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { endPresence, usePresenceBeat } from "@/lib/presence";
import { SessionProvider, arabicError, useSession } from "@/lib/session";
import { WorkspaceYearProvider } from "@/lib/workspace-year";
import {
  WorkspaceYearContent,
  WorkspaceYearSelect,
  workspaceYearPage,
} from "@/components/workspace-year-select";
import { Sanad } from "@/components/sanad";
import { usePcMe } from "@/components/procurement/shared";
import { SfNav } from "@/components/student-finance/sf-nav";
import { FamilyFinanceNav } from "@/components/student-finance/family-nav";
import { type SfView } from "@/components/student-finance/finance-shell";
import { canFleet, hasKind, useMtMe } from "@/components/maintenance/shared";
import { useSchoolPerms } from "@/lib/school-perms";
import { workspacePages } from "@/lib/workspace-perms";
import { Workflow, Building } from "lucide-react";
import {
  HeartPulse,
  FileText,
  IdCard,
  Tags,
  PartyPopper,
  UserPlus,
  FileBarChart,
  Map as MapIcon,
} from "lucide-react";
import { hasEvents, useEvtCaps } from "@/components/events/shared";
import { ROOM_TABS, roomTabsForRole } from "@/components/classroom-room-tabs";
import { hasAdmissions, useAdMe } from "@/components/admissions/shared";
import { useAuMe } from "@/components/automation/lib";
import { usePeopleRead } from "@/lib/people-read";
import { useMyAvatar } from "@/lib/my-avatar";
import { setOwnerInSchool, useOwnerInSchool } from "@/lib/owner-scope";
import {
  NAV_BY_ROLE,
  OWNER_SECTION_LABELS,
  ROLE_LABELS,
  SUPPORT_TAB_LABELS,
  supportTabs,
  commTabs,
  ownerSection,
  ownerSectionNav,
  scheduleLabel,
  teachersLabel,
  type NavKey,
  type OwnerSection,
} from "@/lib/roles";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingState, ErrorState, ForbiddenState } from "@/components/states";
import { BranchHome } from "@/components/branch-home";
import { NotificationBell } from "@/components/notification-bell";
import {
  NotificationToasts,
  SectionBadge,
  SectionReadSync,
  useUnreadNotifications,
} from "@/components/notification-toasts";
import { countsBySection, sectionForLink } from "@/lib/notification-sections";
import { useSupportCaps } from "@/components/support/caps";
import { useWaOrgOk } from "@/components/support/whatsapp";
import { MQ_LABEL, mqSections, useMqCaps } from "@/components/support/calls-caps";
import { ArrowRight, Inbox, Send } from "lucide-react";
import { NAV_DESC, PageMetaProvider, pickNavKey, type PageMeta } from "@/lib/page-meta";
import { PageHeader } from "@/components/states";
import { usesSchoolAppearance } from "@/lib/workspace-appearance";
import { PrefToggles } from "@/components/pref-toggles";
import { isRtlLang, tl, tr, useLang, useT } from "@/i18n";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({
    meta: [
      { title: "لوحة ركاز — إدارة المدرسة" },
      {
        name: "description",
        content: "إدارة شؤون المدرسة وأقسامها في منصة ركاز.",
      },
      { property: "og:title", content: "لوحة ركاز — إدارة المدرسة" },
      {
        property: "og:description",
        content: "إدارة شؤون المدرسة وأقسامها في منصة ركاز.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AppLayout,
});

const NAV: Record<
  NavKey,
  {
    to: string;
    label: string;
    icon: typeof Home;
    tab?: "groups" | "manage" | "notices" | "meetings" | "circulars" | "buses" | "requests";
  }
> = {
  collaboration: {
    to: "/app/collaboration",
    label: "المجتمع المهني والمكتبة",
    icon: UsersRound,
  },
  family_requests: {
    to: "/app/family-requests",
    label: "طلبات ولي الأمر",
    icon: ClipboardList,
  },
  home: { to: "/app", label: "لوحة التحكم المركزية", icon: Home },
  platform: {
    to: "/app/platform",
    label: "المجموعات والصلاحيات",
    icon: ShieldCheck,
  },
  signup_requests: {
    to: "/app/signup-requests",
    label: "طلبات التسجيل",
    icon: Inbox,
  },
  platform_notices: {
    to: "/app/platform-notices",
    label: "إشعارات المنصة",
    icon: Send,
  },
  platform_subs: {
    to: "/app/platform-subs",
    label: "الاشتراكات والصلاحيات",
    icon: ShieldCheck,
  },
  schools: { to: "/app/schools", label: "المدارس والفروع", icon: Building2 },
  members: { to: "/app/members", label: "المستخدمون والأدوار", icon: UserCog },
  academic: { to: "/app/academic", label: "الهيكل الأكاديمي", icon: Network },
  teachers: { to: "/app/teachers", label: "الكادر التعليمي", icon: UsersRound },
  courses: {
    to: "/app/courses",
    label: "المقررات الدراسية وإسنادها",
    icon: BookOpen,
  },
  students: { to: "/app/students", label: "الطلاب", icon: GraduationCap },
  guardians: { to: "/app/guardians", label: "أولياء الأمور", icon: Users },
  tags: { to: "/app/tags", label: "الوسوم", icon: Tags },
  chat_settings: {
    to: "/app/chat-settings",
    label: "ضبط المحادثات",
    icon: MessagesSquare,
  },
  classrooms: { to: "/app/classrooms", label: "الفصول الرقمية", icon: School },
  virtual: {
    to: "/app/virtual-classes",
    label: "الحصص الافتراضية",
    icon: MonitorPlay,
  },
  homework: {
    to: "/app/homework",
    label: "مذكرة الواجبات",
    icon: ClipboardList,
  },
  tests: { to: "/app/tests", label: "الاختبارات", icon: ClipboardCheck },
  student_guidance: {
    to: "/app/student-guidance",
    label: "التوجيه الطلابي",
    icon: UsersRound,
  },
  gifted_care: {
    to: "/app/gifted-care",
    label: "رعاية الموهوبين",
    icon: Award,
  },
  remedial_plans: {
    to: "/app/remedial-plans",
    label: "الخطط العلاجية",
    icon: BookOpen,
  },
  supervision: {
    to: "/app/supervision",
    label: "الإشراف التربوي",
    icon: ClipboardList,
  },
  grades: { to: "/app/grades", label: "أرشيف الدرجات الفصلية", icon: Award },
  results: { to: "/app/results", label: "النتائج", icon: Award },
  schedule: {
    to: "/app/schedule",
    label: "الجدول المدرسي",
    icon: CalendarDays,
  },
  attendance: {
    to: "/app/attendance",
    label: "المواظبة والاستئذان",
    icon: ScanLine,
  },
  station: {
    to: "/app/attendance-station",
    label: "المسح والبوابة والنداء",
    icon: ScanLine,
  },
  pickup: { to: "/app/pickup", label: "الخروج والاستئذان", icon: DoorOpen },
  admin: { to: "/app/admin", label: "التكليفات", icon: Briefcase },
  duties: { to: "/app/admin/duties", label: "المناوبات", icon: ShieldCheck },
  meetings: {
    to: "/app/admin/meetings",
    label: "الاجتماعات",
    icon: UsersRound,
  },
  communication: {
    to: "/app/communication",
    label: "المحادثات",
    icon: MessagesSquare,
  },
  comm_groups: {
    to: "/app/communication",
    label: "المجموعات",
    icon: Users,
    tab: "groups",
  },
  circulars: { to: "/app/circulars", label: "التعاميم", icon: Megaphone },
  comm_manage: {
    to: "/app/communication",
    label: "إدارة المجموعات",
    icon: UserCog,
    tab: "manage",
  },
  profile: { to: "/app/profile", label: "الملف الشخصي", icon: UserCircle },
  notifications: { to: "/app/notifications", label: "الإشعارات", icon: Bell },
  support: { to: "/app/support", label: "الدعم والمساعدة", icon: LifeBuoy },
  calls: { to: "/app/calls", label: "المكالمات الهاتفية", icon: Phone },
  procurement: {
    to: "/app/procurement",
    label: "العهد والمشتريات",
    icon: ReceiptText,
  },
  school_home: {
    to: "/app/school-home",
    label: "لوحة المدرسة",
    icon: LayoutDashboard,
  },
  finance: { to: "/app/finance", label: "حسابات الطلاب", icon: Wallet },
  bank_reconciliation: {
    to: "/app/bank-reconciliation",
    label: "المطابقة البنكية",
    icon: Landmark,
  },
  integrations: {
    to: "/app/integrations",
    label: "التكاملات وواجهات API",
    icon: Network,
  },
  hr: { to: "/app/hr", label: "الموارد البشرية", icon: IdCard },
  my_hr: { to: "/app/my-employment", label: "ملفي الوظيفي", icon: IdCard },
  permissions: {
    to: "/app/permissions",
    label: "الأدوار والصلاحيات",
    icon: KeyRound,
  },
  operations: {
    to: "/app/bus-maintenance",
    label: "إدارة المواصلات وصيانة المركبات",
    icon: Bus,
  },
  transport: { to: "/app/transport", label: "المواصلات", icon: Bus },
  maintenance: {
    to: "/app/maintenance",
    label: "إدارة العقارات وصيانة المباني",
    icon: Wrench,
  },
  properties: { to: "/app/properties", label: "العقارات", icon: Building },
  bus_fleet: {
    to: "/app/bus-maintenance",
    tab: "buses",
    label: "المركبات وحالة التشغيل",
    icon: Bus,
  },
  bus_maintenance: {
    to: "/app/bus-maintenance",
    tab: "requests",
    label: "طلبات صيانة المركبات",
    icon: Wrench,
  },
  admissions: {
    to: "/app/admissions",
    label: "طلبات القبول والتسجيل",
    icon: UserPlus,
  },
  automation: {
    to: "/app/automation",
    label: "مركز الأتمتة الذكية",
    icon: Workflow,
  },
  org_docs: { to: "/app/org-docs", label: "الوثائق والعقود", icon: FileText },
  school_map: {
    to: "/app/school-map",
    label: "الخريطة المدرسية",
    icon: MapIcon,
  },
  hr_training: {
    to: "/app/hr/training",
    label: "التدريب والتطوير",
    icon: GraduationCap,
  },
  visits: { to: "/app/visits", label: "الزيارات الصفية", icon: ClipboardList },
  family_visits: {
    to: "/app/family-visits",
    label: "الزيارات",
    icon: CalendarDays,
  },
  family_finance: {
    to: "/app/family-finance",
    label: "الحسابات المالية",
    icon: Wallet,
  },
  health: { to: "/app/health", label: "الصحة المدرسية", icon: HeartPulse },
  events: { to: "/app/events", label: "الأنشطة والفعاليات", icon: PartyPopper },
  evaluation: {
    to: "/app/evaluation",
    label: "نظام التقييم الشامل",
    icon: Award,
  },
  hub_notices: {
    to: "/app/hub",
    tab: "notices",
    label: "الإشعارات",
    icon: Megaphone,
  },
  hub_meetings: {
    to: "/app/hub",
    tab: "meetings",
    label: "الاجتماعات",
    icon: CalendarDays,
  },
  hub_circulars: {
    to: "/app/hub",
    tab: "circulars",
    label: "التعاميم",
    icon: Megaphone,
  },
  reports: { to: "/app/reports", label: "منشئ التقارير", icon: FileBarChart },
  uniform: { to: "/app/uniform", label: "الزي المدرسي", icon: Shirt },
  family_uniform: {
    to: "/app/family-uniform",
    label: "الزي المدرسي",
    icon: Shirt,
  },
};

for (const e of Object.values(NAV)) {
  const raw = e.label;
  Object.defineProperty(e, "label", { get: () => tl(raw), enumerable: true });
}

/** Procurement sub-sections shown under its menu entry (the page re-checks each tab). */
const PC_SUB = [
  ["custodies", "العهد"],
  ["expenses", "تسجيل المشتريات"],
  ["invoices", "الفواتير المسجلة"],
  ["requests", "طلبات الصرف"],
  ["suppliers", "الموردون"],
  ["reports", "التقارير"],
  ["settings", "الإعدادات"],
] as const;

/** Admissions settings retain the same authorization, but follow transport in the school menu. */
const AD_SUB = [
  ["apps", "طلبات القبول"],
  ["settings", "الإعداد والربط"],
] as const;

/** Evaluation sub-sections (owner/principal/granted platform); class visits is its own page. "forms" needs owner or evaluation.forms — the page and RPCs re-check. */
/** Events sub-sections (the page shows only tabs the server allows). */
const EVT_SUB = [
  ["summary", "تقويم الأنشطة"],
  ["general", "الفعاليات العامة"],
  ["trip", "الرحلات المدرسية"],
  ["course", "الدورات"],
  ["apps", "طلبات المشاركة"],
  ["forms", "إعدادات النماذج"],
  ["reports", "التقارير"],
] as const;
const EV_SUB = [
  ["summary", "الملخص والمؤشرات"],
  ["guardians", "تقييمات أولياء الأمور"],
  ["visits", "الزيارات الصفية"],
  ["monthly", "التقييم الشهري"],
  ["forms", "النماذج والإعدادات"],
] as const;
const SUB_CLS =
  "flex min-h-8 items-center rounded-md px-3 text-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-semibold data-[status=active]:text-sidebar-primary";

function AppLayout() {
  const { user } = Route.useRouteContext();
  return (
    <SessionProvider user={user}>
      <WorkspaceYearProvider>
        <Shell />
      </WorkspaceYearProvider>
    </SessionProvider>
  );
}

function Shell() {
  const { contexts, active, setActive, loading, user } = useSession();
  const t = useT();
  const rtl = isRtlLang(useLang());
  usePresenceBeat(user.id);
  const unread = useUnreadNotifications(!!active);
  const [open, setOpen] = useState(false);
  // accordion: only one menu group open at a time; follows the current page's group
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const qc = useQueryClient();
  // Staff granted procurement permissions get a workspace entry; the server (pc_me → perm_scope) is the only source.
  const pcRole =
    !!active?.orgId &&
    !["org_owner", "platform_admin", "student", "guardian"].includes(active.role);
  const pc = usePcMe(active?.orgId ?? null, pcRole);
  const sp = useSchoolPerms(pcRole ? active?.schoolId : null);
  const mt = useMtMe(active?.orgId ?? null, pcRole);
  const ad = useAdMe(active?.orgId ?? null, pcRole);
  // automation center: staff see it only with an owner grant + live delegation (au_me); every au_* RPC re-checks
  const au = useAuMe(active?.orgId ?? null, pcRole);
  const peopleRead = usePeopleRead(pcRole ? (active?.schoolId ?? null) : null);
  // events: base roles have it in NAV_BY_ROLE; other staff get it from granted evt_* perms or a course delegation (evt_caps re-checks)
  const evt = useEvtCaps(
    active?.orgId ?? null,
    pcRole && !["principal", "vice_principal"].includes(active?.role ?? ""),
  );
  const ops = useOpsStaff(active ?? null, user.id);
  // HR: own employment file for any staff member who has one (hr_my_employment returns null otherwise); HR workspace via perm_my_school hr_* keys
  const myHr = useQuery({
    queryKey: ["hr-mine", active?.orgId],
    enabled: pcRole,
    staleTime: 60_000,
    queryFn: async () => {
      const r = await supabase.rpc("hr_my_employment" as never, { _org: active!.orgId } as never);
      if (r.error) return null;
      return r.data as unknown;
    },
  });
  const hrGranted = !!sp && Object.entries(sp).some(([k, v]) => k.startsWith("hr_") && !!v);
  // evaluation access: owner/platform always see the section; other staff only through the permission tree (perm_my_school ev_* keys; RPCs re-check)
  const evGranted = !!sp && Object.entries(sp).some(([k, v]) => k.startsWith("ev_") && !!v);
  const evOwner = !!active && ["org_owner", "platform_admin"].includes(active.role);
  const evStaff = evOwner || evGranted;
  const evMe = useQuery({
    queryKey: ["ev-me", active?.schoolId],
    enabled: !evOwner && evStaff && !!active?.schoolId,
    queryFn: async () => {
      const r = await supabase.rpc("ev_me" as never, { _school: active!.schoolId } as never);
      if (r.error) throw r.error;
      return r.data as unknown as {
        forms: boolean;
        caps: Record<string, boolean>;
      };
    },
  });
  const evCan = (t: string) => {
    if (evOwner) return true;
    const c = evMe.data?.caps ?? {};
    return t === "summary"
      ? !!c["ev_summary.view"]
      : t === "guardians"
        ? !!c["ev_guardian.view"]
        : t === "visits"
          ? !!(c["ev_visits.view"] || c["ev_visits.execute"])
          : t === "monthly"
            ? !!c["ev_monthly.view"]
            : !!(c["ev_forms.view"] || c["ev_forms.edit"]);
  };
  const navigate = useNavigate();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const adSearch = useRouterState({
    select: (r) => validateAdSearch(r.location.search as Record<string, unknown>),
  });
  useEffect(() => {
    setOpenGroup(null);
  }, [path]);
  const supTab = useRouterState({
    select: (r) => String((r.location.search as Record<string, unknown>)["tab"] ?? ""),
  });
  const sfView = useRouterState({
    select: (r) => String((r.location.search as Record<string, unknown>)["v"] ?? ""),
  });
  const wfTab = useRouterState({
    select: (r) => String((r.location.search as Record<string, unknown>)["wf_tab"] ?? ""),
  });
  const famChild = useRouterState({
    select: (r) => String((r.location.search as Record<string, unknown>)["c"] ?? ""),
  });
  const evTab = useRouterState({
    select: (r) => String((r.location.search as Record<string, unknown>)["tab"] ?? "summary"),
  });
  const ownerInSchool = useOwnerInSchool();
  const myAvatar = useMyAvatar(active?.schoolId ?? null, user.id);
  const orgLogo = useOrgLogo(active?.orgId ?? null);
  // non-educational branch (schools.kind = 'branch'): documents only for now
  const unitKind = useQuery({
    queryKey: ["unit-kind", active?.schoolId],
    enabled: !!active?.schoolId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("schools")
        .select("kind")
        .eq("id", active!.schoolId!)
        .maybeSingle();
      return String((data as { kind?: string } | null)?.kind ?? "school");
    },
  });
  const schoolPicked = useRouterState({
    select: (r) => !!(r.location.search as Record<string, unknown>)["s"],
  });
  const openingSchool = useRouterState({
    select: (r) => String((r.location.search as Record<string, unknown>)["s"] ?? ""),
  });
  useEffect(() => {
    const cp = path.replace(/\/+$/, "") || "/";
    if (cp === "/app" || (cp === "/app/school-home" && !schoolPicked)) setOwnerInSchool(false);
    else if (cp === "/app/school-home" && schoolPicked) setOwnerInSchool(true);
  }, [path, schoolPicked]);
  const lastSection = useRef<OwnerSection | null>(null);
  const router = useRouter();
  const canGoBack = useCanGoBack();
  // support sub-menu mirrors the page's own tabs (supportTabs + support_caps); the page and support_* RPCs re-check
  const inSupport = path === "/app/support" || path.startsWith("/app/support/");
  // owner opening «الدعم» from another section (?p=1): only own tickets to the platform owner, the section stays as it was
  const platformHelp = useRouterState({
    select: (r) => String((r.location.search as Record<string, unknown>)["p"] ?? "") === "1",
  });
  // phone calls section: shown only when mq_caps grants at least one page (the page and mq_* RPCs re-check)
  const mqCaps = useMqCaps(
    active &&
      active.role !== "platform_admin" &&
      active.role !== "student" &&
      active.role !== "guardian"
      ? active.orgId
      : null,
  );
  const mqSecs = mqCaps.data ? mqSections(mqCaps.data) : [];
  const mqTab = useRouterState({
    select: (r) => String((r.location.search as Record<string, unknown>)["mq"] ?? ""),
  });
  const waOk = useWaOrgOk(
    inSupport && active && !["platform_admin", "student", "guardian"].includes(active.role)
      ? active.orgId
      : null,
  );
  const sCaps = useSupportCaps(
    inSupport && active && active.role !== "platform_admin" ? active.orgId : null,
  );

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await endPresence();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  useEffect(() => {
    if (!active) return;
    const k = `rikaz-login-toast:${user.id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    toast.success(tl("تم تسجيل الدخول"), { description: active.schoolName });
  }, [active, user.id]);
  const [headers, setHeaders] = useState(0);
  const register = useCallback(() => {
    setHeaders((n) => n + 1);
    return () => setHeaders((n) => n - 1);
  }, []);
  if (loading || ops.loading)
    return (
      <div className="p-10">
        <LoadingState />
      </div>
    );
  if (!active) return <Onboarding onSignOut={signOut} />;

  const ct = commTabs(active.role);
  const owner = active.role === "org_owner";
  const schoolAppearance = usesSchoolAppearance(active.role);
  const familyAppearance =
    schoolAppearance && (active.role === "student" || active.role === "guardian");
  const section = owner
    ? ownerInSchool && path === "/app/transport"
      ? "school_admin"
      : inSupport && platformHelp
        ? lastSection.current
        : ownerSection(path, lastSection.current)
    : null;
  lastSection.current = section;
  const cleanPath = path.replace(/\/+$/, "") || "/";
  // owner group account vs inside one school: /app and the branch list are the group; opening a branch enters it; shared pages keep the last state
  const groupView = owner && !ownerInSchool && !(cleanPath === "/app/school-home" && schoolPicked);
  // Owner home has no side menu; inside a section only that section's menu shows; shared pages (profile…) keep the last section.
  const noSidebar = owner && section === null;
  const baseNav = [
    ...NAV_BY_ROLE[active.role],
    "profile",
    "support",
    ...(ct.includes("circulars") ? ["circulars"] : []),
    ...(ct.includes("groups") ? ["comm_groups"] : []),
    ...(ct.includes("manage") ? ["comm_manage"] : []),
    ...(pcRole && pc.data?.enabled ? ["procurement"] : []),
    ...(pcRole && hasKind(mt.data, "school") ? ["maintenance", "properties"] : []),
    ...(pcRole && (hasKind(mt.data, "bus") || canFleet(mt.data)) ? ["bus_fleet"] : []),
    ...(pcRole && hasKind(mt.data, "bus") ? ["bus_maintenance"] : []),
    ...(pcRole && hasAdmissions(ad.data) ? ["admissions"] : []),
    // owner-granted school permissions (perm_my_school) add their pages; the server re-checks every action
    ...(sp?.["gate.operate"] ||
    sp?.["attendance.approve"] ||
    sp?.["attendance.follow"] ||
    sp?.["attendance.view"] ||
    sp?.["attendance.record"]
      ? ["attendance"]
      : []),
    ...(sp?.["gate.operate"] ? ["station"] : []),
    ...(!owner && (sp?.["notices.view"] || sp?.["notices.send"]) ? ["hub_notices"] : []),
    ...(owner || sp?.["org_docs.view"] ? ["org_docs"] : []),
    ...(owner || sp?.["school_map.view"] ? ["school_map"] : []),
    ...(sp?.["health.view"] || sp?.["health.record"] || sp?.["health.manage"] ? ["health"] : []),
    ...(owner || sp?.["people.view"] ? ["tags"] : []),
    ...(owner || ["view", "replies", "autoreply", "media"].some((a) => sp?.[`chat_settings.${a}`])
      ? ["chat_settings"]
      : []),
    ...(sp?.["groups.create"] ? ["comm_manage"] : []),
    ...(evGranted && active.role !== "guardian" ? ["evaluation"] : []),
    ...(hrGranted ? ["hr", "hr_training"] : []),
    ...(myHr.data && !(myHr.data as { pending?: boolean }).pending ? ["my_hr"] : []),
    ...(hasEvents(evt.data) ? ["events"] : []),
    ...(!owner && sp?.["student_finance.view"] ? ["finance"] : []),
    ...(owner ||
    ["view", "claim_view", "match_view", "payer_view"].some((a) => sp?.[`bank_reconciliation.${a}`])
      ? ["bank_reconciliation"]
      : []),
  ] as NavKey[];
  // base-role tools the owner stopped for this person (perm_my_school bt_*; the server blocks them too)
  if (owner || (pcRole && hasAdmissions(ad.data))) baseNav.push("family_requests");
  if (owner || sp?.["student_finance.view"] || sp?.["student_finance.transport"])
    baseNav.push("transport");
  if (peopleRead.data === true || sp?.["people_family.view"] || sp?.["people_family.edit"])
    baseNav.push("students", "guardians");
  const delegatedPages = workspacePages(sp);
  baseNav.push(...delegatedPages);
  if (pcRole && au.data?.perms?.["au_view.center"]) baseNav.push("automation");
  if (owner) baseNav.push("integrations");
  if (owner || sp?.["wafeq.view"]) baseNav.push("finance");
  const btOff: [string, NavKey][] = [
    ["bt_schedule.view", "schedule"],
    ["bt_classroom.view", "classrooms"],
    ["bt_homework.view", "homework"],
  ];
  for (const [k, n] of btOff)
    if (
      sp &&
      sp[k] === false &&
      !(n === "schedule" && delegatedPages.includes("schedule")) &&
      baseNav.includes(n)
    ) {
      for (let i = baseNav.length - 1; i >= 0; i--)
        if (baseNav[i] === n || (n === "homework" && baseNav[i] === "tests")) baseNav.splice(i, 1);
    }
  const opsOnly = ops.opsOnly;
  if (ops.central) baseNav.push("hr");
  if (opsOnly)
    baseNav.splice(
      0,
      baseNav.length,
      ...baseNav.filter((k) =>
        [
          "home",
          "finance",
          "bank_reconciliation",
          "profile",
          "support",
          "notifications",
          "communication",
          "procurement",
          "maintenance",
          "properties",
          "bus_fleet",
          "bus_maintenance",
          "admissions",
          "family_requests",
          "transport",
          "evaluation",
          "hr",
          "my_hr",
          "events",
          "automation",
          ...delegatedPages,
          ...(peopleRead.data === true || sp?.["people_family.view"] || sp?.["people_family.edit"]
            ? ["students", "guardians"]
            : []),
          ...(sp?.["people.view"] ? ["tags"] : []),
          ...(ops.asst ? ["schedule", "attendance"] : []),
        ].includes(k),
      ),
    );
  if (ops.asst && !sp?.["school_schedule.view"] && !delegatedPages.includes("schedule"))
    baseNav.splice(0, baseNav.length, ...baseNav.filter((k) => k !== "schedule"));
  if (ops.asst && !(sp?.["attendance.view"] || sp?.["attendance.record"]))
    baseNav.splice(0, baseNav.length, ...baseNav.filter((k) => k !== "attendance"));
  if (mqSecs.length || mqCaps.data?.owner) baseNav.push("calls");
  const pcNeedsOnly = !owner && !!pc.data && !pc.data.caps.view;
  let nav =
    owner && section ? ownerSectionNav(section, [...new Set(baseNav)]) : [...new Set(baseNav)];
  // owner's branch list (no school opened yet): only the owner's general account menu (communication, notices, support)
  if (groupView && section === "school_admin")
    nav = [...[...new Set(baseNav)].filter((k) => ["home", "profile"].includes(k)), "schools"];
  // platform owner on the platform account: platform menu only; picking a branch switches to the group context (full group menu)
  if (active.role === "platform_admin")
    nav = nav.filter((k) =>
      [
        "home",
        "profile",
        "platform",
        "platform_subs",
        "signup_requests",
        "platform_notices",
        "schools",
        "notifications",
        "support",
        "collaboration",
      ].includes(k),
    );
  const branchOnly =
    unitKind.data === "branch" &&
    !(cleanPath === "/app/school-home" && (!schoolPicked || openingSchool !== active.schoolId)) &&
    (section === "school_admin" || cleanPath === "/app/org-docs" || workspaceYearPage(cleanPath));
  if (branchOnly) nav = nav.filter((k) => k === "org_docs");
  // inside an opened school «المدارس والفروع» is not listed; it stays on the schools & branches page itself
  if (!groupView && section === "school_admin" && active.role !== "platform_admin")
    nav = nav.filter((k) => k !== "schools");
  // class visits live under the evaluation sub-menu for roles that have both
  if (evStaff && nav.includes("evaluation")) nav = nav.filter((k) => k !== "visits");
  // one «الحضور والمواظبة» entry: exit/permission and gate/scan pages become its sub-items (same pages and permissions, no duplicate menu entries)
  const attSubs = nav.includes("attendance")
    ? (["attendance", "pickup", "station"] as NavKey[]).filter((k) => nav.includes(k))
    : [];
  const groups = navigationGroups(
    nav.filter(
      (k) =>
        (familyAppearance || k !== "profile") &&
        k !== "school_home" &&
        !(attSubs.length > 1 && (k === "pickup" || k === "station")),
    ),
  );
  // red per-section counters: unread notifications grouped by the visible menu entry their link opens
  const navEntries = nav.map((k) => ({
    key: k,
    to: NAV[k].to,
    tab: NAV[k].tab,
  }));
  const secIds = countsBySection(unread.data ?? [], navEntries);
  const secCount = (k: NavKey) => secIds[k]?.length ?? 0;
  const hereKey = sectionForLink(cleanPath + (supTab ? `?tab=${supTab}` : ""), navEntries);
  const navActive = (k: NavKey) => {
    const n = NAV[k];
    if (k === "home") return cleanPath === n.to;
    if (k === "admissions" && ["/app/students", "/app/guardians"].includes(cleanPath)) return true;
    if (k === "evaluation" && cleanPath === "/app/visits") return true;
    if (k === "integrations" && cleanPath === "/app/banking") return true;
    if (
      k === "attendance" &&
      (cleanPath === "/app/attendance-station" || cleanPath === "/app/attendance-scan")
    )
      return true;
    if (
      k === "attendance" &&
      attSubs.some(
        (x) =>
          x !== "attendance" && (cleanPath === NAV[x].to || cleanPath.startsWith(NAV[x].to + "/")),
      )
    )
      return true;
    return cleanPath === n.to || cleanPath.startsWith(n.to + "/");
  };
  const activeGroup = groups.find((g) => g.keys.some(navActive))?.label ?? null;
  const curKey = pickNavKey(cleanPath, navEntries, supTab ?? null);
  const navLabel = (k: NavKey) =>
    branchOnly && k === "org_docs"
      ? tl("الوثائق والمستندات")
      : k === "schools" && groupView
        ? tl("إدارة المدارس والفروع")
        : k === "home" && schoolAppearance
          ? tl("الرئيسية")
          : k === "schedule"
            ? scheduleLabel(active.role)
            : k === "teachers"
              ? teachersLabel(active.role)
              : k === "support" && ops.cs
                ? tl("خدمة العملاء")
                : NAV[k].label;
  const curGroup = curKey
    ? tl(groups.find((g) => g.keys.includes(curKey))?.label ?? "") ||
      (owner && section ? OWNER_SECTION_LABELS[section] : null)
    : null;
  const meta: PageMeta = {
    group: curGroup,
    label:
      curKey === "admissions" && cleanPath === "/app/admissions"
        ? tl(admissionsTitle(adSearch))
        : curKey
          ? navLabel(curKey)
          : null,
    desc: curKey ? (NAV_DESC[curKey] ?? null) : null,
    exact: !!curKey && cleanPath === NAV[curKey].to,
    register,
    ...(schoolAppearance ? { appearance: "school" as const, visible: nav } : {}),
  };
  const initial = (user.email ?? "?").trim().charAt(0).toUpperCase();
  const sidebar = (
    <nav aria-label={tl("القائمة الرئيسية")} className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        {groupView && orgLogo.data ? (
          <img
            src={orgLogo.data}
            alt={active.orgName}
            className="size-10 shrink-0 rounded-xl border bg-card object-contain"
          />
        ) : (
          <SchoolLogo
            schoolId={groupView ? null : active.schoolId}
            className="size-10 shrink-0 rounded-xl border"
            fallback={<RikazLogo className="size-10" />}
          />
        )}
        <div className="min-w-0">
          <p className="font-display text-xl leading-none text-foreground">
            {tl("ركاز")}{" "}
            {!schoolAppearance && (
              <span className="text-sm font-normal text-muted-foreground">
                | {tl("مدارس تُدار بذكاء")}
              </span>
            )}
          </p>
          <ExportBrandSync
            name={(groupView ? active.orgName : active.schoolName) ?? ""}
            schoolId={groupView ? null : active.schoolId}
            groupLogo={groupView ? (orgLogo.data ?? null) : null}
          />
          <p data-school-name className="mt-1 truncate text-xs text-muted-foreground">
            {groupView ? active.orgName : active.schoolName}
          </p>
        </div>
      </div>
      {owner && section && (
        <p className="mx-3 mb-3 rounded-lg bg-secondary px-3 py-2 text-sm font-bold text-primary">
          {OWNER_SECTION_LABELS[section]}
        </p>
      )}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 pb-4" data-workspace-nav>
        {schoolAppearance && (
          <p className="px-3 pb-1 text-xs font-bold text-muted-foreground">
            {ops.title ? tl(ops.title) : ROLE_LABELS[active.role]}
          </p>
        )}
        {groups.map((g) => {
          const admissionsSettings =
            g.keys.includes("admissions") &&
            (owner || !!ad.data?.org_level || !!ad.data?.caps?.settings.length) ? (
              <div className="me-6 space-y-0.5 border-e border-sidebar-border pe-2">
                <Link
                  to="/app/admissions"
                  search={{ tab: "settings" }}
                  activeOptions={{ includeSearch: true }}
                  onClick={() => setOpen(false)}
                  className={SUB_CLS}
                >
                  {tl("الإعداد والربط")}
                </Link>
              </div>
            ) : null;
          const settingsAfter = g.keys.includes("transport")
            ? "transport"
            : g.keys.includes("family_requests")
              ? "family_requests"
              : "admissions";
          const content = (
            <div className="space-y-0.5">
              {g.keys.map((k) => {
                const n = NAV[k];
                const hasSubmenu =
                  [
                    "collaboration",
                    "procurement",
                    "admissions",
                    "finance",
                    "family_finance",
                    "integrations",
                  ].includes(k) ||
                  (k === "evaluation" && evStaff) ||
                  (k === "support" &&
                    inSupport &&
                    !platformHelp &&
                    (active.role === "platform_admin" || !!sCaps.data)) ||
                  (k === "calls" && (mqSecs.length > 0 || !!mqCaps.data?.owner)) ||
                  (k === "classrooms" && path.startsWith("/app/classrooms/section/")) ||
                  (k === "events" && !["guardian", "student"].includes(active.role));
                const link = (
                  <Link
                    to={n.to}
                    {...(n.tab
                      ? { search: { tab: n.tab } }
                      : k === "support" && owner && section && section !== "support"
                        ? { search: { tab: "mine", p: "1" } }
                        : {})}
                    activeOptions={{
                      exact: k === "home" || k === "admin" || hasSubmenu,
                      includeSearch: k === "communication" || !!n.tab,
                    }}
                    data-status={
                      k === "integrations" && cleanPath === "/app/banking" ? "active" : undefined
                    }
                    aria-current={
                      k === "integrations" && cleanPath === "/app/banking" ? "page" : undefined
                    }
                    onClick={() => setOpen(false)}
                    className={
                      (k === "family_requests" || k === "transport") && !familyAppearance
                        ? SUB_CLS + " group relative me-6 border-e border-sidebar-border pe-2"
                        : "group relative flex min-h-10 items-center gap-3 rounded-md px-3 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring data-[status=active]:bg-sidebar-accent data-[status=active]:font-semibold data-[status=active]:text-sidebar-primary"
                    }
                  >
                    <span
                      aria-hidden
                      data-workspace-nav-marker
                      className="absolute inset-y-2 end-0 w-1 rounded-s-full bg-sidebar-primary opacity-0 group-data-[status=active]:opacity-100"
                    />
                    {!((k === "family_requests" || k === "transport") && !familyAppearance) && (
                      <n.icon className="size-[18px] shrink-0 opacity-80 group-data-[status=active]:opacity-100" />
                    )}{" "}
                    <span className="min-w-0 whitespace-normal py-2 leading-5">{navLabel(k)}</span>
                    <SectionBadge n={secCount(k)} label={n.label} />
                  </Link>
                );
                const submenu = (
                  <>
                    {k === "integrations" && (
                      <IntegrationSections
                        value={
                          cleanPath === "/app/banking"
                            ? "banking"
                            : (INT_TABS.find((t) => t.k === supTab)?.k ?? "overview")
                        }
                        onPick={() => setOpen(false)}
                      />
                    )}
                    {k === "collaboration" && (
                      <div className="me-6 mt-0.5 space-y-0.5 border-e border-sidebar-border pe-2">
                        {(
                          [
                            ["community", "المجتمع المهني"],
                            ["library", "المكتبة الرقمية"],
                          ] as const
                        ).map(([t, label]) => (
                          <Link
                            key={t}
                            to="/app/collaboration"
                            search={{ tab: t }}
                            activeOptions={{ includeSearch: true }}
                            onClick={() => setOpen(false)}
                            className={SUB_CLS}
                          >
                            {tl(label)}
                          </Link>
                        ))}
                      </div>
                    )}
                    {k === "finance" && (
                      <div className="me-4 mt-0.5">
                        <SfNav
                          current={
                            path.startsWith("/app/finance")
                              ? ((sfView || "dashboard") as SfView)
                              : null
                          }
                          wafeqPanel={wfTab}
                          onPick={() => setOpen(false)}
                          itemCls={SUB_CLS}
                          owner={owner}
                          wafeq={owner || !!sp?.["wafeq.view"]}
                          studentFinance={owner || !!sp?.["student_finance.view"]}
                        />
                      </div>
                    )}
                    {k === "family_finance" && (
                      <FamilyFinanceNav
                        current={
                          path.startsWith("/app/family-finance") ? famChild || null : undefined
                        }
                        onPick={() => setOpen(false)}
                      />
                    )}
                    {k === "procurement" && (
                      <div className="me-6 mt-0.5 space-y-0.5 border-e border-sidebar-border pe-2">
                        {PC_SUB.filter(([t]) =>
                          pcNeedsOnly
                            ? t === "requests"
                            : t !== "settings" || owner || pc.data?.caps.settings === "org",
                        ).map(([t, label]) => (
                          <Link
                            key={t}
                            to="/app/procurement"
                            search={{ tab: t }}
                            activeOptions={{ includeSearch: true }}
                            onClick={() => setOpen(false)}
                            className="flex min-h-8 items-center rounded-md px-3 text-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-semibold data-[status=active]:text-sidebar-primary"
                          >
                            {tl(label)}
                          </Link>
                        ))}
                      </div>
                    )}
                    {k === "evaluation" && evStaff && (
                      <div className="me-6 mt-0.5 space-y-0.5 border-e border-sidebar-border pe-2">
                        {EV_SUB.filter(([t]) => evCan(t)).map(([t, label]) =>
                          t === "visits" ? (
                            <Link
                              key={t}
                              to="/app/visits"
                              onClick={() => setOpen(false)}
                              className={SUB_CLS}
                            >
                              {tl(label)}
                            </Link>
                          ) : (
                            <Link
                              key={t}
                              to="/app/evaluation"
                              search={{ tab: t }}
                              onClick={() => setOpen(false)}
                              activeOptions={{ includeSearch: true }}
                              className={
                                SUB_CLS +
                                (path.startsWith("/app/evaluation") && evTab === t
                                  ? " bg-sidebar-accent font-semibold text-sidebar-primary"
                                  : "")
                              }
                            >
                              {tl(label)}
                            </Link>
                          ),
                        )}
                      </div>
                    )}
                    {k === "support" &&
                      inSupport &&
                      !platformHelp &&
                      (active.role === "platform_admin" || sCaps.data) && (
                        <div className="me-6 mt-0.5 space-y-0.5 border-e border-sidebar-border pe-2">
                          {[
                            ...supportTabs(active.role, (sCaps.data?.view.length ?? 0) > 0),
                            ...(waOk.data === true ? (["whatsapp"] as const) : []),
                            ...(active.role === "platform_admin" || sCaps.data?.settings
                              ? (["settings"] as const)
                              : []),
                          ].map((t, i) => (
                            <Link
                              key={t}
                              to="/app/support"
                              search={{ tab: t }}
                              activeOptions={{ includeSearch: true }}
                              onClick={() => setOpen(false)}
                              className={
                                SUB_CLS +
                                (supTab === t || (!supTab && i === 0)
                                  ? " bg-sidebar-accent font-semibold text-sidebar-primary"
                                  : "")
                              }
                            >
                              {t === "settings"
                                ? tl("الإعدادات والتصنيفات")
                                : SUPPORT_TAB_LABELS[t]}
                            </Link>
                          ))}
                        </div>
                      )}
                    {k === "calls" && (
                      <div className="me-6 mt-0.5 space-y-0.5 border-e border-sidebar-border pe-2">
                        {mqSecs.map((t, i) => (
                          <Link
                            key={t}
                            to="/app/calls"
                            search={{ mq: t }}
                            onClick={() => setOpen(false)}
                            className={
                              SUB_CLS +
                              (cleanPath === "/app/calls" && (mqTab === t || (!mqTab && i === 0))
                                ? " bg-sidebar-accent font-semibold text-sidebar-primary"
                                : "")
                            }
                          >
                            {MQ_LABEL[t]}
                          </Link>
                        ))}
                        {mqCaps.data?.owner && (
                          <Link
                            to="/app/integrations"
                            search={{ tab: "services", svc: "maqsam" }}
                            onClick={() => setOpen(false)}
                            className={SUB_CLS}
                          >
                            {tr("w31.manage")}
                          </Link>
                        )}
                      </div>
                    )}
                    {k === "classrooms" && path.startsWith("/app/classrooms/section/") && (
                      <div className="me-6 mt-0.5 space-y-0.5 border-e border-sidebar-border pe-2">
                        {roomTabsForRole(active.role).map((t) => (
                          <Link
                            key={t}
                            to="/app/classrooms/section/$id"
                            params={{ id: path.split("/")[4] ?? "" }}
                            search={{ tab: t }}
                            activeOptions={{ includeSearch: true }}
                            onClick={() => setOpen(false)}
                            className={SUB_CLS}
                          >
                            {tl(ROOM_TABS.find(([x]) => x === t)![1])}
                          </Link>
                        ))}
                      </div>
                    )}
                    {k === "events" && !["guardian", "student"].includes(active.role) && (
                      <div className="space-y-0.5">
                        {EVT_SUB.filter(
                          ([t]) =>
                            t === "summary" ||
                            !pcRole ||
                            ["principal", "vice_principal"].includes(active.role) ||
                            hasEvents(evt.data),
                        ).map(([t, label]) => (
                          <Link
                            key={t}
                            to="/app/events"
                            search={{ tab: t }}
                            activeOptions={{ includeSearch: true }}
                            onClick={() => setOpen(false)}
                            className="flex min-h-10 items-center gap-3 rounded-md px-3 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-semibold data-[status=active]:text-sidebar-primary"
                          >
                            {tl(label)}
                          </Link>
                        ))}
                      </div>
                    )}
                    {k === "admissions" && (
                      <div className="me-6 mt-0.5 space-y-0.5 border-e border-sidebar-border pe-2">
                        {AD_SUB.filter(([t]) => t !== "settings").map(([t, label]) => (
                          <Link
                            key={t}
                            to="/app/admissions"
                            search={{ tab: t }}
                            activeOptions={{ includeSearch: true }}
                            onClick={() => setOpen(false)}
                            className="flex min-h-8 items-center rounded-md px-3 text-[13px] text-sidebar-foreground/80 hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:font-semibold data-[status=active]:text-sidebar-primary"
                          >
                            {tl(label)}
                          </Link>
                        ))}
                      </div>
                    )}
                  </>
                );
                // finance section: both entries stay visible; each one unfolds its own sub-menu only while it is open
                // guardian «الحسابات المالية» keeps its own entry and always lists the children under it
                const fin =
                  k === "finance" || (k === "procurement" && owner) || k === "family_finance";
                const unfold =
                  !fin ||
                  k === "family_finance" ||
                  path.startsWith(k === "finance" ? "/app/finance" : "/app/procurement");
                // a main entry of its own («حسابات الطلاب», «العهد والمشتريات»): the group header is the entry, its pages sit directly under it
                if (hasSubmenu && g.keys.length === 1 && g.label === n.label)
                  return <Fragment key={k}>{submenu}</Fragment>;
                return (
                  <Fragment key={k}>
                    {hasSubmenu ? (
                      <div className="space-y-0.5">
                        {fin && link}
                        {unfold && submenu}
                      </div>
                    ) : (
                      link
                    )}
                    {k === settingsAfter && admissionsSettings}
                  </Fragment>
                );
              })}
            </div>
          );
          // a group holding one entry of the same name, «الرئيسية» and alerts show their links directly (no second fold)
          const flat =
            familyAppearance ||
            !g.label ||
            g.label === "التنبيهات والدعم" ||
            g.label === "الرئيسية";
          return !flat ? (
            <NavigationSection
              key={g.label}
              label={tl(g.label)}
              active={g.keys.some(navActive)}
              open={(openGroup ?? activeGroup) === g.label}
              onOpenChange={(v) => setOpenGroup(v ? g.label : "")}
              routeKey={path + supTab}
              badge={
                <SectionBadge n={g.keys.reduce((a, k) => a + secCount(k), 0)} label={tl(g.label)} />
              }
            >
              {content}
            </NavigationSection>
          ) : (
            <div key={g.label}>{content}</div>
          );
        })}
      </div>
      <div className="border-t border-sidebar-border p-3">
        <div
          className={`flex items-center gap-3 rounded-lg px-2 py-2${schoolAppearance ? " bg-secondary text-secondary-foreground" : ""}`}
        >
          {myAvatar.data ? (
            <img
              src={myAvatar.data}
              alt=""
              className="size-9 shrink-0 rounded-full border bg-card object-cover"
            />
          ) : (
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">
              {initial}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {ops.title === "عملي"
                ? tl("متعدد الأدوار")
                : tl(ops.title ?? "") || ROLE_LABELS[active.role]}
            </p>
            <p className="truncate text-xs text-muted-foreground" dir="ltr">
              {user.email}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={signOut}
            aria-label={t("header.signOut")}
            title={t("header.signOut")}
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </div>
    </nav>
  );

  return (
    <div
      className={`flex min-h-screen bg-background${schoolAppearance ? " school-workspace" : ""}`}
    >
      {!noSidebar && (
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 border-sidebar-border bg-sidebar lg:block ${schoolAppearance ? "w-60 border-e" : "w-64 border-l"}`}
        >
          {sidebar}
        </aside>
      )}
      {open && !noSidebar && (
        <div
          className="fixed inset-0 z-40 bg-foreground/30 backdrop-blur-sm lg:hidden"
          onClick={() => setOpen(false)}
        >
          <aside
            className="h-full w-72 max-w-[85vw] bg-sidebar shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebar}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={`sticky top-0 z-30 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-6 ${schoolAppearance ? "grid min-h-14 grid-cols-[minmax(0,1fr)_auto] py-2 sm:flex" : "flex h-16"}`}
        >
          <div
            className={schoolAppearance ? "flex min-w-0 items-center gap-1 sm:flex-1" : "contents"}
          >
            {noSidebar ? (
              <RikazLogo className="size-10" />
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 lg:hidden"
                aria-label={t("header.menu")}
                onClick={() => setOpen(true)}
              >
                <Menu className="size-5" />
              </Button>
            )}
            {path.replace(/\/+$/, "") !== "/app" && (
              <Button
                variant={schoolAppearance ? "ghost" : "outline"}
                size={schoolAppearance ? "icon" : "sm"}
                className="shrink-0 gap-1 rounded-full"
                aria-label={t("header.back")}
                title={t("header.backTitle")}
                onClick={() => (canGoBack ? router.history.back() : navigate({ to: "/app" }))}
              >
                <ArrowRight className="size-4 ltr:rotate-180" />
                {!schoolAppearance && <span className="hidden sm:inline">{t("header.back")}</span>}
              </Button>
            )}
            <Button
              variant={schoolAppearance ? "ghost" : "outline"}
              size={schoolAppearance ? "icon" : "sm"}
              className="shrink-0 gap-1 rounded-full"
              aria-label={t("header.home")}
              title={t("header.homeTitle")}
              onClick={() =>
                owner && ownerInSchool && active.schoolId
                  ? navigate({
                      to: "/app/school-home",
                      search: { s: active.schoolId },
                    })
                  : navigate({ to: "/app" })
              }
            >
              <Home className="size-4" />
              {!schoolAppearance && <span className="hidden sm:inline">{t("header.home")}</span>}
            </Button>
            {schoolAppearance && curKey && (
              <p
                className="hidden min-w-0 shrink truncate text-sm font-extrabold lg:block"
                aria-current="page"
              >
                {navLabel(curKey)}
              </p>
            )}
          </div>
          <div
            className={`relative flex min-w-0 items-center ${schoolAppearance ? "col-span-2 row-start-2 sm:order-1 sm:max-w-[45%]" : "flex-1 sm:flex-none"}`}
          >
            <Building2
              aria-hidden
              className="pointer-events-none absolute right-3 size-4 text-primary"
            />
            <label className="sr-only" htmlFor="ctx">
              {t("header.switchContext")}
            </label>
            {groupView ? (
              <span className="flex min-h-9 items-center rounded-full border bg-card pr-9 pl-4 text-sm font-medium shadow-sm">
                {ROLE_LABELS[active.role]} · {active.orgName}
              </span>
            ) : (
              <select
                id="ctx"
                title={t("header.switchContext")}
                className={selectCls(
                  "w-full min-w-0 rounded-full bg-card pr-9 font-medium shadow-sm sm:w-auto sm:max-w-md",
                  true,
                )}
                value={active.key}
                onChange={(e) => {
                  const next = contexts.find((c) => c.key === e.target.value);
                  setActive(e.target.value);
                  qc.invalidateQueries();
                  if (next?.role === "org_owner" && next.schoolId)
                    navigate({
                      to: "/app/school-home",
                      search: { s: next.schoolId },
                    });
                  else navigate({ to: "/app" });
                }}
              >
                {contexts.map((c) => (
                  <option key={c.key} value={c.key}>
                    {opsOnly && c.schoolId === active.schoolId && c.role === active.role
                      ? ops.title === "عملي"
                        ? tl("متعدد الأدوار")
                        : tl(ops.title ?? "")
                      : ROLE_LABELS[c.role]}{" "}
                    · {c.schoolName}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div
            className={`ms-auto flex shrink-0 items-center gap-1${schoolAppearance ? " col-start-2 row-start-1 sm:order-2" : ""}`}
          >
            <PrefToggles />
            <NotificationBell />
            <NotificationToasts list={unread.data} />
            <SectionReadSync ids={hereKey ? (secIds[hereKey] ?? []) : []} />
            <DropdownMenu dir={rtl ? "rtl" : "ltr"}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("header.accountMenu")}
                  title={t("header.accountMenu")}
                >
                  <UserCircle className="size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>{ROLE_LABELS[active.role]}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/app/profile">
                    <UserCircle />
                    {t("header.profile")}
                  </Link>
                </DropdownMenuItem>
                {nav.includes("my_hr") && (
                  <DropdownMenuItem asChild>
                    <Link to="/app/my-employment">
                      <IdCard />
                      {t("header.myEmployment")}
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={signOut}>
                  <LogOut />
                  {t("header.signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main
          data-internal-page
          className={`mx-auto w-full flex-1 px-4 py-6 sm:px-6 md:py-8 ${schoolAppearance ? "min-w-0 max-w-7xl lg:px-8" : "max-w-6xl"}`}
        >
          <PageMetaProvider value={meta}>
            {!branchOnly &&
              cleanPath !== "/app/finance" &&
              workspaceYearPage(cleanPath) &&
              !(cleanPath === "/app/school-home" && !schoolPicked) && <WorkspaceYearSelect />}
            {headers === 0 &&
              meta.exact &&
              curKey !== "home" &&
              curKey !== "school_home" &&
              meta.label && <AutoHeader />}
            {branchOnly && (cleanPath === "/app" || cleanPath === "/app/school-home") ? (
              <BranchHome name={active.schoolName} />
            ) : branchOnly &&
              !["/app/org-docs", "/app/profile", "/app/support", "/app/notifications"].includes(
                cleanPath,
              ) ? (
              <ForbiddenState />
            ) : cleanPath !== "/app/finance" &&
              workspaceYearPage(cleanPath) &&
              !(cleanPath === "/app/school-home" && !schoolPicked) ? (
              <WorkspaceYearContent>
                <Outlet />
              </WorkspaceYearContent>
            ) : (
              <Outlet />
            )}
          </PageMetaProvider>
          <ConfirmHost />
        </main>
        {active.orgId && (
          <Sanad
            orgId={active.orgId}
            schoolId={active.schoolId ?? null}
            role={active.role}
            roleLabel={ROLE_LABELS[active.role] ?? ""}
          />
        )}
      </div>
    </div>
  );
}

function Onboarding({ onSignOut }: { onSignOut: () => void }) {
  const { refresh } = useSession();
  const [org, setOrg] = useState("");
  const [school, setSchool] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState<boolean | null>(null);
  const [paused, setPaused] = useState<boolean | null>(null);
  useEffect(() => {
    supabase.rpc("my_link_pending" as never).then(({ data }) => setPending(data === true));
    supabase.rpc("my_access_paused" as never).then(({ data }) => setPaused(data === true));
  }, []);
  if (pending === null || paused === null) return <LoadingState />;
  if (paused)
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-lg space-y-4 rounded-2xl border bg-card p-8 shadow-sm">
          <h1 className="font-display text-2xl">{tl("وصولك موقوف حاليًا")}</h1>
          <p className="text-sm text-muted-foreground">
            {tl(
              "أوقفت إدارة المؤسسة وصول حسابك. سجلك في المدرسة لم يتغير. تواصل مع الإدارة لإعادة الوصول، ثم اضغط «تحديث».",
            )}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={refresh}>
              {tl("تحديث")}
            </Button>
            <Button type="button" variant="ghost" onClick={onSignOut}>
              {tl("خروج")}
            </Button>
          </div>
        </div>
      </div>
    );
  if (pending)
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-lg space-y-4 rounded-2xl border bg-card p-8 shadow-sm">
          <h1 className="font-display text-2xl">{tl("حسابك بانتظار استكمال الربط")}</h1>
          <p className="text-sm text-muted-foreground">
            {tl(
              "دخلت بنجاح، لكن حسابك غير مرتبط بعد بسجلك في المدرسة. تواصل مع إدارة المدرسة لاستكمال الربط، ثم اضغط «تحديث».",
            )}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={refresh}>
              {tl("تحديث")}
            </Button>
            <Button type="button" variant="ghost" onClick={onSignOut}>
              {tl("خروج")}
            </Button>
          </div>
        </div>
      </div>
    );
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-lg space-y-6 rounded-2xl border bg-card p-8 shadow-sm">
        <div>
          <h1 className="font-display text-2xl">{tl("مرحبًا بك في ركاز")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {tl(
              "لا توجد لك عضوية بعد. إن كانت مدرستك قد دعتك، اطلب منهم التأكد من بريدك ثم حدّث الصفحة. أو سجّل مؤسستك الآن لتصبح مالكها.",
            )}
          </p>
        </div>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            const { error } = await supabase.rpc("create_organization", {
              _org_name: org,
              _school_name: school,
            });
            setBusy(false);
            if (error) return void setErr(arabicError(error));
            toast.success(tl("تم إنشاء المؤسسة والمدرسة"));
            refresh();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="org">{tl("اسم المؤسسة أو المجموعة التعليمية")}</Label>
            <Input id="org" value={org} onChange={(e) => setOrg(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="school">{tl("اسم أول مدرسة أو فرع")}</Label>
            <Input
              id="school"
              value={school}
              onChange={(e) => setSchool(e.target.value)}
              required
            />
          </div>
          {err && <ErrorState message={err} />}
          <div className="flex gap-2">
            <Button disabled={busy}>{busy ? tl("جارٍ…") : tl("تسجيل المؤسسة")}</Button>
            <Button type="button" variant="outline" onClick={refresh}>
              {tl("تحديث")}
            </Button>
            <Button type="button" variant="ghost" onClick={onSignOut}>
              {tl("خروج")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// fallback for pages that draw no heading of their own: the same unified header from the menu entry
function AutoHeader() {
  return <PageHeader title="" auto />;
}
