import type { NavKey } from "@/lib/roles";

const NAVIGATION_GROUPS: { label: string; keys: NavKey[] }[] = [
  { label: "الرئيسية", keys: ["home", "school_home", "schools"] },
  { label: "إدارة المدرسة", keys: ["school_map", "teachers", "org_docs", "admin", "duties"] },
  { label: "الطلاب والقبول", keys: ["admissions", "students", "guardians"] },
  { label: "طلبات ولي الأمر", keys: ["family_requests"] },
  { label: "المواصلات", keys: ["transport"] },
  { label: "الشؤون التعليمية", keys: ["academic", "courses", "schedule", "classrooms", "virtual", "homework", "tests", "remedial_plans", "supervision"] },
  { label: "شؤون الطلاب", keys: ["attendance", "pickup", "station", "health", "student_guidance", "gifted_care", "family_visits", "uniform", "family_uniform"] },
  { label: "المالية", keys: ["family_finance"] },
  { label: "الأنشطة والفعاليات", keys: ["events"] },
  { label: "التواصل والتعاون", keys: ["communication", "comm_groups", "meetings", "collaboration", "circulars", "hub_notices", "hub_meetings", "hub_circulars"] },
  { label: "التقارير", keys: ["reports", "results", "grades", "visits", "evaluation"] },
  { label: "الإعدادات", keys: ["tags", "chat_settings", "comm_manage", "members", "permissions", "automation"] },
  // Keep additional authorised workspaces; regrouping never drops a role's pages.
  // finance workspaces are main entries of their own, each folding its pages (as «إدارة المدارس» does)
  { label: "حسابات الطلاب", keys: ["finance"] },
  { label: "العهد والمشتريات", keys: ["procurement"] },
  { label: "الموارد والخدمات", keys: ["hr", "hr_training", "bus_fleet", "bus_maintenance", "operations", "properties", "maintenance"] },
  { label: "إدارة المنصة", keys: ["platform", "platform_subs", "signup_requests", "platform_notices"] },
  { label: "الحساب", keys: ["profile", "my_hr"] },
  { label: "التنبيهات والدعم", keys: ["notifications", "support", "calls"] },
];

export function navigationGroups(allowed: NavKey[]) {
  const visible = new Set(allowed);
  return NAVIGATION_GROUPS.map((group) => ({ ...group, keys: group.keys.filter((key) => visible.delete(key)) }))
    .filter((group) => group.keys.length > 0);
}