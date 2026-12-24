import { tl, trLabels } from "@/i18n";
export type Role =
  | "platform_admin"
  | "org_owner"
  | "principal"
  | "vice_principal"
  | "dept_head"
  | "supervisor"
  | "student_affairs"
  | "teacher"
  | "guardian"
  | "student"
  | "counselor"
  | "nurse"
  | "security";

export const ROLE_LABELS: Record<Role, string> = trLabels({
  platform_admin: "أدمن المنصة",
  org_owner: "مدير النظام",
  principal: "مدير المدرسة",
  vice_principal: "وكيل المدرسة",
  dept_head: "رئيس القسم",
  supervisor: "المشرف التربوي",
  student_affairs: "وكيل شؤون الطلاب",
  teacher: "المعلم",
  guardian: "ولي الأمر",
  student: "الطالب",
  counselor: "الموجّه الطلابي",
  nurse: "التوجيه الصحي",
  security: "الأمن والاستقبال",
});

/** Display system templates by their existing role ID; never rename a custom template or persist the label. */
export function permissionRoleLabel(row?: Record<string, unknown>): string {
  if (!row) return "—";
  const role = row["base_role"];
  return row["system"] === true &&
    (role === "vice_principal" || role === "student_affairs" || role === "counselor")
    ? ROLE_LABELS[role]
    : String(row["name"] ?? "—");
}

export type NavKey =
  | "student_guidance"
  | "gifted_care"
  | "remedial_plans"
  | "school_map"
  | "supervision"
  | "tests"
  | "collaboration"
  | "family_requests"
  | "home"
  | "hr_training"
  | "org_docs"
  | "platform"
  | "signup_requests"
  | "platform_notices"
  | "platform_subs"
  | "schools"
  | "members"
  | "academic"
  | "teachers"
  | "courses"
  | "students"
  | "guardians"
  | "tags"
  | "chat_settings"
  | "classrooms"
  | "virtual"
  | "schedule"
  | "communication"
  | "circulars"
  | "comm_groups"
  | "comm_manage"
  | "profile"
  | "support"
  | "calls"
  | "homework"
  | "grades"
  | "results"
  | "attendance"
  | "station"
  | "pickup"
  | "admin"
  | "duties"
  | "meetings"
  | "notifications"
  | "procurement"
  | "school_home"
  | "finance"
  | "bank_reconciliation"
  | "integrations"
  | "hr"
  | "my_hr"
  | "operations"
  | "maintenance"
  | "properties"
  | "bus_maintenance"
  | "bus_fleet"
  | "transport"
  | "admissions"
  | "visits"
  | "family_visits"
  | "family_finance"
  | "health"
  | "events"
  | "evaluation"
  | "permissions"
  | "hub_notices"
  | "hub_meetings"
  | "hub_circulars"
  | "automation"
  | "reports"
  | "uniform"
  | "family_uniform";

/** Owner home is split into four sections; each section shows only its own side menu. */
export type OwnerSection =
  | "school_admin"
  | "evaluation"
  | "admissions"
  | "finance"
  | "student_accounts"
  | "operations"
  | "maintenance"
  | "hr"
  | "users"
  | "hub"
  | "support"
  | "calls"
  | "integrations";
export const OWNER_SECTION_LABELS: Record<OwnerSection, string> = trLabels({
  school_admin: "إدارة المدارس",
  evaluation: "نظام التقييم الشامل",
  admissions: "القبول والتسجيل",
  finance: "المالية والمحاسبة",
  student_accounts: "حسابات الطلاب",
  operations: "إدارة المواصلات وصيانة المركبات",
  maintenance: "إدارة العقارات وصيانة المباني",
  hr: "الموارد البشرية",
  users: "المستخدمون والصلاحيات",
  hub: "إدارة الإشعارات",
  support: "الدعم الفني والمساعدة",
  calls: "المكالمات الهاتفية",
  integrations: "التكاملات وواجهات API",
});
const OWNER_SECTION_KEYS: Record<OwnerSection, NavKey[]> = {
  school_admin: [
    "school_home",
    "schools",
    "academic",
    "teachers",
    "courses",
    "students",
    "guardians",
    "tags",
    "classrooms",
    "homework",
    "tests",
    "student_guidance",
    "gifted_care",
    "remedial_plans",
    "supervision",
    "results",
    "schedule",
    "attendance",
    "pickup",
    "station",
    "admin",
    "duties",
    "meetings",
    "communication",
    "comm_groups",
    "circulars",
    "comm_manage",
    "chat_settings",
    "admissions",
    "family_requests",
    "transport",
    "org_docs",
    "school_map",
    "family_visits",
    "health",
    "events",
    "collaboration",
    "reports",
    "uniform",
  ],
  // evaluation is its own owner section: only its sub-menu (guardians, visits, monthly, forms) shows inside it
  evaluation: ["evaluation"],
  admissions: ["admissions", "students", "guardians"],
  // «المالية والمحاسبة»: student accounts first (default), then custody & procurement — one section, side-menu navigation
  finance: ["finance", "bank_reconciliation", "procurement"],
  student_accounts: ["finance"],
  operations: ["bus_fleet", "bus_maintenance", "transport"],
  maintenance: ["properties", "maintenance"],
  // evaluation admin entry and training live inside HR for the owner
  hr: ["hr", "evaluation", "hr_training"],
  users: ["members", "permissions"],
  hub: ["hub_notices", "hub_circulars"],
  support: ["support", "calls"],
  calls: ["calls"],
  integrations: ["integrations"],
};
const OWNER_COMMON: NavKey[] = ["home", "profile", "notifications", "support"];

/** Pages shared by every section (profile, notifications) — they keep the section the owner came from. Support is its own section (sub-menu of its tabs). */
const OWNER_SHARED = ["/app/profile", "/app/notifications"];

/** Which owner section a path belongs to; null = the owner home (no side menu). `prev` = section shown before. */
export function ownerSection(path: string, prev: OwnerSection | null = null): OwnerSection | null {
  const p = path.replace(/\/+$/, "") || "/";
  if (p === "/app") return null;
  if (p.startsWith("/app/collaboration")) return "school_admin"; // collaboration is a sub-section of school administration for owners
  if (OWNER_SHARED.some((s) => p === s || p.startsWith(s + "/"))) return prev;
  if (p === "/app/automation") return null; // automation center: own tab bar
  if (p === "/app/integrations" || p === "/app/banking") return "integrations"; // central banking is a child of integrations; neither is year-scoped
  if (p === "/app/accounting") return null; // finance landing: section cards only, like the owner home
  if (p.startsWith("/app/finance") || p.startsWith("/app/bank-reconciliation")) return "finance";
  if (p.startsWith("/app/procurement")) return "finance";
  if (p.startsWith("/app/hr")) return "hr";
  if (p === "/app/hub" || p.startsWith("/app/notice/")) return "hub";
  if (p === "/app/support" || p.startsWith("/app/support/")) return "support";
  if (p === "/app/calls") return "support"; // phone calls live inside the support section
  if (p.startsWith("/app/evaluation") || p.startsWith("/app/visits")) return "hr";
  if (p.startsWith("/app/admissions")) return "school_admin"; // admissions is a sub-tab of school administration
  if (p.startsWith("/app/maintenance") || p.startsWith("/app/properties")) return "maintenance";
  if (
    p.startsWith("/app/operations") ||
    p.startsWith("/app/bus-maintenance") ||
    p.startsWith("/app/transport")
  )
    return "operations";
  if (p.startsWith("/app/permissions") || p.startsWith("/app/members")) return "users";
  return "school_admin";
}

/** Side-menu keys an owner sees inside a section (filtered further by what the role may open). */
export function ownerSectionNav(section: OwnerSection, allowed: NavKey[]): NavKey[] {
  const own = OWNER_SECTION_KEYS[section].filter(
    (k) =>
      allowed.includes(k) ||
      k === "integrations" ||
      k === "school_home" ||
      k === "finance" ||
      k === "bank_reconciliation" ||
      k === "hr" ||
      k === "permissions" ||
      k === "procurement" ||
      k === "operations" ||
      k === "transport" ||
      k === "maintenance" ||
      k === "properties" ||
      k === "bus_maintenance" ||
      k === "bus_fleet" ||
      k === "admissions" ||
      k === "org_docs" ||
      k === "school_map" ||
      k === "family_visits" ||
      k === "health" ||
      k === "tags" ||
      k === "chat_settings" ||
      k === "events" ||
      k === "evaluation" ||
      k === "hr_training" ||
      section === "hub",
  );
  // "calls" is added to `allowed` only when mq_caps grants a section
  return [
    ...new Set([
      ...own,
      ...(section === "hub"
        ? OWNER_COMMON
        : OWNER_COMMON.filter((k) => k !== "notifications" && k !== "support")),
    ]),
  ];
}

/** School administration sub-sections (duties, meetings) for every staff role; the personal calendar lives in «الفعاليات ← الملخص والتقويم». */
const ADMIN_KEYS: NavKey[] = ["admin", "duties", "meetings"];

const MANAGE: NavKey[] = [
  "home",
  "academic",
  "teachers",
  "courses",
  "students",
  "guardians",
  "classrooms",
  "virtual",
  "homework",
  "grades",
  "schedule",
  "attendance",
  "admin",
  "duties",
  "meetings",
  "communication",
  "notifications",
];

/** Hidden from navigation (pages and data kept, can be shown again by emptying this list). */
export const HIDDEN_NAV: NavKey[] = ["virtual", "grades"];

const NAV_BY_ROLE_RAW: Record<Role, NavKey[]> = {
  platform_admin: [
    "home",
    "platform",
    "platform_subs",
    "signup_requests",
    "platform_notices",
    "schools",
    "collaboration",
    ...MANAGE.slice(1).filter(
      (k) => k !== "homework" && k !== "grades" && k !== "attendance" && !ADMIN_KEYS.includes(k),
    ),
  ],
  // owner sees and runs every section of an opened school (prompt-385); the server owner checks decide each action
  org_owner: [
    "home",
    "schools",
    "members",
    ...MANAGE.slice(1),
    "results",
    "pickup",
    "station",
    "health",
    "visits",
    "evaluation",
    "family_visits",
    "events",
    "collaboration",
    "reports",
    "uniform",
  ],
  // class visits: principal-level (all branch teachers) and supervisor (assigned teachers) only — mirrors _cv_can_eval
  principal: [
    ...MANAGE,
    "visits",
    "evaluation",
    "family_visits",
    "events",
    "collaboration",
    "reports",
    "uniform",
  ],
  // vice: no academic setup (principal only) and no scanning station (gate account only); timetable view limited to the vice's scope
  vice_principal: [
    ...MANAGE.filter((k) => k !== "attendance"),
    "family_visits",
    "events",
    "collaboration",
    "reports",
  ],
  student_affairs: [
    "home",
    "students",
    "guardians",
    "schedule",
    "attendance",
    "admin",
    "duties",
    "meetings",
    "events",
    "communication",
    "notifications",
    "family_visits",
    "reports",
  ],
  dept_head: [
    "home",
    "teachers",
    "courses",
    "classrooms",
    "homework",
    "schedule",
    "admin",
    "duties",
    "meetings",
    "events",
    "communication",
    "notifications",
    "family_visits",
  ],
  supervisor: [
    "home",
    "teachers",
    "courses",
    "classrooms",
    "homework",
    "schedule",
    "visits",
    "admin",
    "duties",
    "meetings",
    "events",
    "communication",
    "notifications",
    "family_visits",
    "collaboration",
  ],
  teacher: [
    "home",
    "classrooms",
    "virtual",
    "homework",
    "schedule",
    "attendance",
    "admin",
    "duties",
    "meetings",
    "events",
    "communication",
    "notifications",
    "family_visits",
    "collaboration",
  ],
  guardian: [
    "home",
    "classrooms",
    "homework",
    "schedule",
    "evaluation",
    "pickup",
    "communication",
    "notifications",
    "family_visits",
    "events",
    "family_finance",
    "family_requests",
    "family_uniform",
  ],
  student: [
    "home",
    "classrooms",
    "virtual",
    "homework",
    "schedule",
    "pickup",
    "communication",
    "notifications",
    "events",
  ],
  counselor: [
    "home",
    "attendance",
    "admin",
    "duties",
    "meetings",
    "events",
    "communication",
    "notifications",
    "family_visits",
  ],
  nurse: [
    "home",
    "health",
    "admin",
    "duties",
    "meetings",
    "events",
    "communication",
    "notifications",
    "family_visits",
  ],
  security: [
    "home",
    "attendance",
    "station",
    "admin",
    "duties",
    "meetings",
    "events",
    "communication",
    "notifications",
    "family_visits",
  ],
};

export const NAV_BY_ROLE = Object.fromEntries(
  Object.entries(NAV_BY_ROLE_RAW).map(([r, ks]) => {
    const extra: NavKey[] = [];
    if (ks.includes("homework")) extra.push("tests");
    if (!["guardian", "student"].includes(r)) extra.push("collaboration"); // community + library: default for every staff role
    if (["org_owner", "counselor", "teacher"].includes(r)) extra.push("student_guidance");
    if (
      [
        "org_owner",
        "counselor",
        "principal",
        "vice_principal",
        "teacher",
        "student_affairs",
      ].includes(r)
    )
      extra.push("gifted_care");
    if (
      ["org_owner", "principal", "vice_principal", "teacher", "supervisor", "guardian"].includes(r)
    )
      extra.push("remedial_plans");
    if (
      ["org_owner", "principal", "supervisor", "teacher", "vice_principal", "dept_head"].includes(r)
    )
      extra.push("supervision");
    return [r, [...new Set([...ks, ...extra])].filter((k) => !HIDDEN_NAV.includes(k))];
  }),
) as Record<Role, NavKey[]>;

/** Menu labels (same as the side menu) for previewing a base role's dashboard. */
export const NAV_LABELS: Partial<Record<NavKey, string>> = trLabels({
  automation: "مركز الأتمتة الذكية",
  student_guidance: "التوجيه الطلابي",
  gifted_care: "رعاية الموهوبين",
  remedial_plans: "الخطط العلاجية",
  supervision: "الإشراف التربوي",
  tests: "الاختبارات",
  collaboration: "التعاون",
  reports: "منشئ التقارير",
  family_requests: "طلبات ولي الأمر",
  org_docs: "الوثائق والعقود",
  school_map: "الخريطة المدرسية",
  family_visits: "الزيارات",
  family_finance: "الحسابات المالية",
  uniform: "الزي المدرسي",
  family_uniform: "الزي المدرسي",
  events: "الفعاليات",
  hr_training: "التدريب والتطوير",
  home: "لوحة التحكم المركزية",
  academic: "الإعداد الأكاديمي",
  teachers: "الكادر التعليمي",
  courses: "المقررات والتكليفات",
  students: "الطلاب والتسكين",
  guardians: "أولياء الأمور",
  tags: "الوسوم",
  chat_settings: "ضبط المحادثات",
  classrooms: "الفصول الرقمية",
  virtual: "الحصص الافتراضية",
  homework: "مذكرة الواجبات",
  grades: "أرشيف الدرجات الفصلية",
  results: "النتائج",
  schedule: "الجدول المدرسي",
  attendance: "المواظبة والاستئذان",
  station: "المسح والبوابة والنداء",
  pickup: "الخروج والاستئذان",
  admin: "التكليفات",
  duties: "المناوبات",
  meetings: "الاجتماعات",
  communication: "التواصل",
  circulars: "التعاميم",
  comm_groups: "المجموعات",
  comm_manage: "إدارة المجموعات",
  notifications: "الإشعارات",
  support: "الدعم والمساعدة",
  calls: "المكالمات الهاتفية",
  procurement: "المشتريات والعهد",
  bank_reconciliation: "المطابقة البنكية",
  school_home: "لوحة المدرسة",
  maintenance: "إدارة العقارات وصيانة المباني",
  properties: "العقارات",
  bus_maintenance: "إدارة المواصلات وصيانة المركبات",
  admissions: "القبول والتسجيل",
});

/** Shared menu label; it does not grant directory access. Teachers keep the teaching-only label. */
export function teachersLabel(role: Role | "platform_admin"): string {
  return tl(role === "teacher" ? "الكادر التعليمي" : "الكادر التعليمي والإداري");
}
/** Principal-level roles see the read-only HR staff directory (mirrors school_staff_directory → is_school_principal). */
export function seesStaffDirectory(role: Role | "platform_admin"): boolean {
  return role === "principal" || role === "org_owner";
}

/** Roles a caller may invite (mirrors can_invite: organization owner only, never another owner). */
export function invitableRoles(role: Role): Role[] {
  if (role !== "org_owner") return [];
  return [
    "principal",
    "vice_principal",
    "dept_head",
    "supervisor",
    "student_affairs",
    "teacher",
    "guardian",
    "student",
    "counselor",
    "nurse",
    "security",
  ];
}

/** Users, roles, invitations and memberships are managed only by the organization owner (mirrors is_org_owner checks). */
export function canManageUsers(role: Role) {
  return role === "org_owner";
}

/** Manual groups: owner (whole organization or one branch) or principal (own school only); mirrors _can_create_group. */
export function canCreateGroup(role: Role) {
  return role === "org_owner" || role === "principal";
}

export function canManage(role: Role) {
  return ["platform_admin", "org_owner", "principal", "vice_principal"].includes(role);
}
export function canManageStudents(role: Role) {
  return canManage(role) || role === "student_affairs";
}

/** Academic setup (years, structure, sections, subjects, courses, teachers, assignments) — principal level only (mirrors is_school_principal). */
export function canManageAcademic(role: Role) {
  return ["platform_admin", "org_owner", "principal"].includes(role);
}

/** Timetable setup/generation/editing/publishing — principal level only (mirrors is_school_principal). */
export function canEditSchedule(role: Role) {
  return canManageAcademic(role);
}

export type ScheduleTab = "timetable" | "subs" | "settings";
/** «الجدول المدرسي» tabs: principal builds/substitutes/settings; the vice views the published timetable of their scope and keeps daily substitutes;
 *  everyone else sees only «جدولي» (their scoped view). */
export function scheduleTabs(role: Role): ScheduleTab[] {
  if (canEditSchedule(role)) return ["timetable", "subs", "settings"];
  if (role === "vice_principal") return ["timetable", "subs"];
  return [];
}
export function scheduleLabel(role: Role) {
  return canEditSchedule(role) || role === "vice_principal" ? tl("الجدول المدرسي") : tl("جدولي");
}

/** Card/camera/name check-in is for the gate account only (mirrors att_scanner). */
export function canScanAttendance(role: Role) {
  return role === "security";
}

/** Tasks: principal (any staff), vice (scope teachers), supervisor (assigned teachers) — mirrors adm_create_task/_task_target_ok. */
export function canCreateTask(role: Role) {
  return role === "principal" || role === "vice_principal" || role === "supervisor";
}

/** Meetings: principal (own school) and organization owner (org/branches) — mirrors _adm_can_organize. */
export function canOrganizeMeeting(role: Role) {
  return role === "principal" || role === "org_owner";
}

export type CommTab =
  "inbox" | "mine" | "groups" | "classes" | "circulars" | "archive" | "manage" | "meetings";
/** Communication tabs per role. Class groups are not here: each one is the «مجموعة الفصل» tab inside its digital classroom
 *  («classes» stays only as an old-link value that redirects there). groups = authorised administrative groups only. */
export function commTabs(role: Role): CommTab[] {
  // student: chats with own school's administration/counselor (+ read-only old teacher chats); never circulars or groups
  if (role === "student") return ["inbox", "archive"];
  // guardian: chats with the child's school administration/counselor, targeted circulars
  if (role === "guardian") return ["inbox", "circulars", "archive"];
  if (role === "teacher") return ["inbox", "mine", "groups", "meetings", "circulars", "archive"];
  const base: CommTab[] = ["inbox", "mine", "groups", "meetings", "circulars", "archive"];
  return canManage(role) ? [...base, "manage"] : base;
}
export function commTabLabel(role: Role, t: CommTab): string {
  if (role === "student")
    return tl(({ inbox: "رسائلي", archive: "الأرشيف" } as Record<string, string>)[t] ?? t);
  const L: Record<CommTab, string> = {
    inbox: "الوارد",
    mine: "محادثاتي الخاصة",
    groups: "المجموعات الإدارية",
    classes: "مجموعات الفصول",
    circulars: "التعاميم",
    meetings: "الاجتماعات",
    archive: "الأرشيف",
    manage: "إدارة المجموعات والإعدادات",
  };
  return tl(L[t]);
}
export function commTitle(role: Role): { title: string; desc: string } {
  if (role === "student")
    return {
      title: tl("التواصل مع إدارة المدرسة"),
      desc: tl("راسل إدارة مدرستك أو الموجّه الطلابي. مجموعة فصلك داخل الفصل الافتراضي."),
    };
  if (role === "guardian")
    return {
      title: tl("التواصل مع المدرسة"),
      desc: tl(
        "إدارة مدرسة الابن والموجّه الطلابي والتعاميم الموجهة إليك. مجموعات الفصول داخل الفصول الافتراضية.",
      ),
    };
  return {
    title: tl("التواصل"),
    desc: tl("لا يطّلع أحد على محادثة لست طرفًا فيها."),
  };
}
/** Roles that start family conversations from the teacher side. */
export function canStartFamilyChat(role: Role) {
  return role === "teacher" || ["principal", "vice_principal", "student_affairs"].includes(role);
}

/** Homework authoring mirrors current course teacher or the group's verified owner override in SQL. */
export function canAuthorHomework(role: Role) {
  return role === "teacher" || role === "org_owner" || role === "platform_admin";
}

export type AttTab =
  | "lessons"
  | "today"
  | "gate"
  | "pickups"
  | "calls"
  | "cards"
  | "records"
  | "followup"
  | "settings"
  | "compare";
/** Attendance tabs per role (mirrors att_gate / att_approver / att_counselor in SQL). Security runs the gate, never approvals or settings;
 *  teachers only see preparation requests of their own students; the counselor reads records and follow-ups only. */
export function attTabs(role: Role): AttTab[] {
  if (role === "security") return ["gate", "pickups", "calls", "today"];
  if (role === "teacher") return ["lessons", "pickups"];
  if (role === "counselor") return ["today", "records", "followup"];
  if (role === "student_affairs")
    return ["today", "gate", "pickups", "calls", "cards", "records", "followup", "lessons"];
  if (role === "org_owner")
    return [
      "today",
      "pickups",
      "records",
      "followup",
      "cards",
      "settings",
      "gate",
      "calls",
      "compare",
      "lessons",
    ];
  if (role === "principal")
    return [
      "today",
      "pickups",
      "records",
      "followup",
      "cards",
      "settings",
      "gate",
      "calls",
      "lessons",
    ];
  // vice: attendance is not a default section — only owner grants (attTabsWith) open tabs
  if (role === "vice_principal") return [];
  return [];
}

export type SupportTab =
  "summary" | "mine" | "assigned" | "following" | "info" | "manage" | "whatsapp" | "reports";
export const SUPPORT_TAB_LABELS: Record<SupportTab, string> = trLabels({
  summary: "الملخص",
  mine: "تذاكري",
  assigned: "المسندة إليّ",
  following: "أتابعها",
  info: "طلبات الإفادة",
  manage: "التذاكر",
  whatsapp: "واتساب",
  reports: "التقارير",
});
/** «الدعم والمساعدة» tabs. `canView` = the person holds support.view in at least one branch (support_caps; owner/principal by default).
 *  Mirror only — support_manager/support_can_read decide on the server. Platform admin manages platform tickets only. */
export function supportTabs(
  role: Role,
  canView = role === "org_owner" || role === "principal",
): SupportTab[] {
  if (role === "platform_admin") return ["manage", "reports"];
  const staff = !["student", "guardian"].includes(role);
  if (!staff) return ["mine", "info"];
  if (canView) return ["summary", "manage", "assigned", "following", "mine", "info", "reports"];
  return ["mine", "assigned", "following", "info"];
}

/** Flexible school permissions of the signed-in person in the active branch (perm_my_school; keys like "gate.operate").
 *  UI mirror only — the server resolves the same rule (base role + owner grants − explicit deny) on every request. */
export type SchoolPerms = Record<string, boolean>;
/** Owner grants that open «الحضور» for a role without it by default (same list adds the side-menu entry); none = page closed even by direct link. */
export const ATT_GRANTS = [
  "gate.operate",
  "attendance.approve",
  "attendance.follow",
  "attendance.view",
  "attendance.record",
] as const;
export function attTabsWith(role: Role, p?: SchoolPerms): AttTab[] {
  // keep the role's own order (its first tab is the default); grants append, denials remove
  let t = attTabs(role);
  if (p && role !== "org_owner") {
    const add = (ks: AttTab[]) => {
      t = [...t, ...ks.filter((k) => !t.includes(k))];
    };
    if (p["gate.operate"]) add(["today", "gate", "pickups", "calls"]);
    else t = t.filter((k) => k !== "gate" && k !== "calls");
    if (p["attendance.follow"] || p["attendance.approve"]) add(["today", "records", "followup"]);
    if (p["attendance.approve"]) add(["pickups", "cards"]);
    if (p["attendance.view"] || p["attendance.record"]) add(["today", "records"]);
    const reads =
      !!p["attendance.view"] ||
      !!p["attendance.record"] ||
      !!p["attendance.approve"] ||
      !!p["attendance.follow"] ||
      !!p["gate.operate"];
    t = t.filter((k) => {
      if (k === "today" || k === "records") return reads;
      if (k === "followup") return !!p["attendance.follow"] || !!p["attendance.approve"];
      if (k === "cards") return !!p["attendance.approve"];
      if (k === "pickups")
        return role === "teacher" || !!p["attendance.approve"] || !!p["gate.operate"];
      return true;
    });
  }
  return t;
}
export function canScanWith(role: Role, p?: SchoolPerms) {
  return p && role !== "org_owner" ? !!p["gate.scan"] : canScanAttendance(role);
}
export function canApproveAttendanceWith(role: Role, p?: SchoolPerms) {
  return role === "org_owner" || (p ? !!p["attendance.approve"] : false);
}
export function canCreateGroupWith(role: Role, p?: SchoolPerms) {
  return role === "org_owner" || (p ? !!p["groups.create"] : canCreateGroup(role));
}
export function canPublishCircularWith(role: Role, p?: SchoolPerms) {
  return role === "org_owner" || (p ? !!p["circulars.publish"] : canManage(role));
}
