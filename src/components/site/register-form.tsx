import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { arabicError } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, ClipboardList, Headphones, ShieldCheck } from "lucide-react";
import { useT, t } from "@/i18n";
import { tw } from "@/i18n/ws28";

const STAGES = [
  ["kg", "رياض الأطفال"],
  ["primary", "ابتدائي"],
  ["middle", "متوسط"],
  ["secondary", "ثانوي"],
  ["intl", "مسار دولي"],
] as const;
const mkSchema = () =>
  z.object({
    org_name: z.string().trim().min(2, tw("اسم المؤسسة مطلوب")).max(150),
    contact_name: z.string().trim().min(2, tw("اسم المسؤول مطلوب")).max(100),
    job_title: z.string().trim().max(100),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{9,15}$/, tw("رقم الجوال غير صحيح")),
    email: z.union([
      z.literal(""),
      z.string().trim().email(tw("البريد الإلكتروني غير صحيح")).max(255),
    ]),
    city: z.string().trim().max(80),
    schools_count: z.string().regex(/^\d{0,3}$/, tw("عدد غير صحيح")),
    students_count: z.string().regex(/^\d{0,6}$/, tw("عدد غير صحيح")),
    notes: z.string().trim().max(1000),
  });
type F = z.infer<ReturnType<typeof mkSchema>>;
const EMPTY: F = {
  org_name: "",
  contact_name: "",
  job_title: "",
  phone: "",
  email: "",
  city: "",
  schools_count: "",
  students_count: "",
  notes: "",
};

export function RegisterForm() {
  const t = useT();
  const [f, setF] = useState<F>(EMPTY);
  const [stages, setStages] = useState<string[]>([]);
  const [err, setErr] = useState<Partial<Record<keyof F, string>>>({});
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [trap, setTrap] = useState("");
  const loadToken = async () => {
    const { data } = await supabase.rpc("signup_request_token" as never);
    setToken(data ? String(data) : null);
  };
  useEffect(() => {
    void loadToken();
  }, []);
  const set = (k: keyof F) => (e: { target: { value: string } }) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = mkSchema().safeParse(f);
    if (!r.success) {
      const m: typeof err = {};
      for (const i of r.error.issues) m[i.path[0] as keyof F] ??= i.message;
      setErr(m);
      return;
    }
    setErr({});
    setBusy(true);
    const { data, error } = await supabase.rpc(
      "signup_request_submit" as never,
      { _p: { ...r.data, stages, form_token: token, website: trap } } as never,
    );
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      void loadToken();
      return;
    }
    setRef(String(data));
  }

  if (ref)
    return (
      <div className="site-page rounded-3xl border bg-card p-10 text-center shadow-xl">
        <CheckCircle2 className="mx-auto size-14 text-primary" />
        <h2 className="mt-4 font-display text-2xl">{t("w28.1517")}</h2>
        <p className="mt-2 text-muted-foreground">{t("w28.360")}</p>
        <p className="mt-1 font-display text-4xl tracking-wider text-primary" dir="ltr">
          {ref}
        </p>
        <p className="mt-4 text-sm text-muted-foreground">{t("w28.1518")}</p>
        <Button asChild className="mt-6">
          <Link to="/">{t("w28.1519")}</Link>
        </Button>
      </div>
    );

  const field = (k: keyof F, label: string, props: Record<string, unknown> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} value={f[k]} onChange={set(k)} aria-invalid={!!err[k]} {...props} />
      {err[k] && <p className="text-xs text-destructive">{err[k]}</p>}
    </div>
  );
  return (
    <form
      onSubmit={submit}
      className="relative rounded-3xl border bg-card/90 p-6 shadow-xl backdrop-blur md:p-8"
      noValidate
    >
      <h2 className="font-display text-xl">{t("w28.1520")}</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {field("org_name", t("w28.1521"))}
        {field("city", t("w28.1522"))}
        {field("schools_count", t("w28.1523"), {
          inputMode: "numeric",
          dir: "ltr",
        })}
        {field("students_count", t("w28.1524"), {
          inputMode: "numeric",
          dir: "ltr",
        })}
      </div>
      <div className="mt-4 space-y-1.5">
        <Label>{t("w28.1525")}</Label>
        <div className="flex flex-wrap gap-2">
          {STAGES.map(([k, l]) => {
            const on = stages.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => setStages((s) => (on ? s.filter((x) => x !== k) : [...s, k]))}
                className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {tw(l)}
              </button>
            );
          })}
        </div>
      </div>
      <h2 className="mt-8 font-display text-xl">{t("w28.1526")}</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {field("contact_name", t("w28.1527"))}
        {field("job_title", t("w28.1102"))}
        {field("phone", t("w28.1528"), {
          inputMode: "tel",
          dir: "ltr",
          placeholder: "05xxxxxxxx",
        })}
        {field("email", t("w28.372"), { type: "email", dir: "ltr" })}
      </div>
      <div className="mt-4 space-y-1.5">
        <Label htmlFor="notes">{t("w28.1529")}</Label>
        <Textarea id="notes" rows={3} value={f.notes} onChange={set("notes")} />
      </div>
      <div aria-hidden="true" className="absolute -start-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="website">{t("w28.343")}</label>
        <input
          id="website"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={trap}
          onChange={(e) => setTrap(e.target.value)}
        />
      </div>
      <Button type="submit" size="lg" className="mt-6 w-full" disabled={busy}>
        {busy ? t("w28.1530") : t("w28.1531")}
      </Button>
      <p className="mt-3 text-center text-xs text-muted-foreground">{t("w28.1532")}</p>
    </form>
  );
}

export const REGISTER_POINTS = [
  {
    icon: ClipboardList,
    get t() {
      return t("w28.1533");
    },
    get d() {
      return t("w28.1534");
    },
  },
  {
    icon: Headphones,
    get t() {
      return t("w28.1535");
    },
    get d() {
      return t("w28.1536");
    },
  },
  {
    icon: ShieldCheck,
    get t() {
      return t("w28.1537");
    },
    get d() {
      return t("w28.1538");
    },
  },
];
