import type { Role } from "./roles";

// Demo accounts: no login buttons on the auth page; used only by scripts/tests (demo org data only). Never add platform admins here.
// The password is never kept in source: scripts read it from the RIKAZ_DEMO_PASSWORD environment variable at run time.
function demoPassword(): string {
  const v = typeof process !== "undefined" ? process.env["RIKAZ_DEMO_PASSWORD"] : undefined;
  if (!v) throw new Error("RIKAZ_DEMO_PASSWORD is not set");
  return v;
}
export const DEMO_PASSWORD: string = demoPassword();

export const DEMO_ACCOUNTS: {
  role: Role;
  email: string;
  name: string;
  label?: string;
  template?: string;
}[] = [
  { role: "org_owner", email: "demo-owner@rikaz.demo", name: "مدير النظام" },
  {
    role: "principal",
    email: "demo-principal@rikaz.demo",
    name: "مدير المدرسة",
  },
  {
    role: "vice_principal",
    email: "demo-vice@rikaz.demo",
    name: "وكيل المدرسة",
  },
  {
    role: "dept_head",
    email: "demo-depthead@rikaz.demo",
    name: "رئيس قسم الرياضيات",
  },
  {
    role: "supervisor",
    email: "demo-supervisor@rikaz.demo",
    name: "المشرف التربوي",
  },
  {
    role: "student_affairs",
    email: "demo-affairs@rikaz.demo",
    name: "وكيل شؤون الطلاب",
  },
  {
    role: "teacher",
    email: "demo-teacher@rikaz.demo",
    name: "أ. خالد العتيبي",
  },
  { role: "guardian", email: "demo-guardian@rikaz.demo", name: "محمد الأحمد" },
  { role: "student", email: "demo-student@rikaz.demo", name: "سارة محمد" },
  {
    role: "counselor",
    email: "demo-counselor@rikaz.demo",
    name: "الموجّه الطلابي",
  },
  { role: "nurse", email: "demo-nurse@rikaz.demo", name: "المرشدة الصحية" },
  {
    role: "security",
    email: "demo-security@rikaz.demo",
    name: "الأمن والاستقبال",
  },
  // Maintenance staff: membership role teacher + an owner-assigned permission template (scripts/seed-maint-demo.ts).
  {
    role: "teacher",
    email: "demo-maint-school@rikaz.demo",
    name: "مدير صيانة المباني",
    label: "مدير صيانة المباني",
    template: "مسؤول صيانة مدارس",
  },
  {
    role: "teacher",
    email: "demo-maint-bus@rikaz.demo",
    name: "مدير صيانة المركبات",
    label: "مدير صيانة المركبات",
    template: "مسؤول صيانة باصات",
  },
  {
    role: "teacher",
    email: "demo-follow-school@rikaz.demo",
    name: "متابعة صيانة المباني",
    label: "متابعة صيانة المباني",
    template: "مسؤول متابعة صيانة المباني",
  },
  {
    role: "teacher",
    email: "demo-procurement@rikaz.demo",
    name: "مسؤول المشتريات",
    label: "مسؤول المشتريات",
    template: "مسؤول مشتريات",
  },
  {
    role: "teacher",
    email: "demo-follow-bus@rikaz.demo",
    name: "متابعة صيانة المركبات",
    label: "متابعة صيانة المركبات",
    template: "مسؤول متابعة صيانة المركبات",
  },
  {
    role: "teacher",
    email: "demo-transport@rikaz.demo",
    name: "مسؤول حركة النقل",
    label: "مسؤول حركة النقل",
    template: "مسؤول حركة النقل بالمدرسة",
  },
  {
    role: "teacher",
    email: "demo-admissions@rikaz.demo",
    name: "مسؤول القبول والتسجيل",
    label: "مسؤول القبول والتسجيل",
    template: "مسؤول القبول والتسجيل",
  },
];
