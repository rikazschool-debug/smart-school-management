import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building, Building2, History, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { ask } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession } from "@/lib/session";

/** «العقارات»: property register over pr_* RPCs (owner writes, maint_school viewers read; checked on the server). */
type Prop = {
  id: string;
  code: string;
  name: string;
  category: string;
  ptype: string;
  school_id: string | null;
  school_name: string | null;
  city: string | null;
  district: string | null;
  address: string | null;
  area_m2: number | null;
  rooms: number | null;
  status: string;
  tenant_name: string | null;
  tenant_phone: string | null;
  rent_amount: number | null;
  rent_period: string | null;
  deed_no: string | null;
  notes: string | null;
  archived: boolean;
  updated_at: string;
};
type Data = { can_edit: boolean; rows: Prop[] };

const CAT: Record<string, string> = {
  residential: "عقار سكني",
  commercial: "عقار تجاري",
};
const TYPES: Record<string, [string, string][]> = {
  residential: [
    ["apartment", "شقة"],
    ["villa", "فيلا"],
    ["building", "عمارة سكنية"],
    ["land", "أرض"],
    ["other", "أخرى"],
  ],
  commercial: [
    ["shop", "محل تجاري"],
    ["office", "مكتب"],
    ["warehouse", "مستودع"],
    ["showroom", "معرض"],
    ["building", "مبنى تجاري"],
    ["land", "أرض"],
    ["other", "أخرى"],
  ],
};
const TYPE_LABEL = (c: string, t: string) => TYPES[c]?.find((x) => x[0] === t)?.[1] ?? t;
const STATUS: Record<string, string> = {
  vacant: "شاغر",
  rented: "مؤجَّر",
  owner_use: "استخدام ذاتي",
  maintenance: "تحت الصيانة",
};
const STATUS_CLS: Record<string, string> = {
  vacant: "bg-amber-100 text-amber-800",
  rented: "bg-emerald-100 text-emerald-800",
  owner_use: "bg-sky-100 text-sky-800",
  maintenance: "bg-rose-100 text-rose-800",
};
const PERIOD: Record<string, string> = {
  monthly: "شهري",
  quarterly: "ربع سنوي",
  semiannual: "نصف سنوي",
  yearly: "سنوي",
};
const ACTION: Record<string, string> = {
  create: "إضافة",
  update: "تعديل",
  archive: "أرشفة",
  restore: "استعادة",
};
const money = (n: number | null) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("ar-SA-u-nu-latn", {
        maximumFractionDigits: 2,
      }).format(n) + " ر.س";
const KEY = ["pr_properties"];

export function PropertiesPage() {
  const { active } = useSession();
  const org = active?.orgId ?? null;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...KEY, org],
    enabled: !!org,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db.rpc("pr_list", { _org: org });
      if (error) throw error;
      return data as Data;
    },
  });
  const [edit, setEdit] = useState<Prop | "new" | null>(null);
  const [hist, setHist] = useState<Prop | null>(null);
  const [cat, setCat] = useState("");
  const [st, setSt] = useState("");
  const [text, setText] = useState("");
  const [showArch, setShowArch] = useState(false);
  const archive = useMutation({
    mutationFn: async (p: Prop) => {
      const { error } = await db.rpc("pr_archive", {
        _id: p.id,
        _archived: !p.archived,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      toast.success("تم الحفظ");
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const rows = useMemo(
    () =>
      (q.data?.rows ?? []).filter(
        (r) =>
          r.archived === showArch &&
          (!cat || r.category === cat) &&
          (!st || r.status === st) &&
          (!text ||
            [r.name, r.code, r.city, r.district, r.tenant_name, r.deed_no].some((v) =>
              v?.includes(text.trim()),
            )),
      ),
    [q.data, cat, st, text, showArch],
  );
  if (!org) return null;
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return (q.error as { code?: string }).code === "42501" ? (
      <ForbiddenState />
    ) : (
      <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />
    );
  const all = (q.data?.rows ?? []).filter((r) => !r.archived);
  const can = !!q.data?.can_edit;
  const kpis: [string, number][] = [
    ["إجمالي العقارات", all.length],
    ["سكنية", all.filter((r) => r.category === "residential").length],
    ["تجارية", all.filter((r) => r.category === "commercial").length],
    ["مؤجَّرة", all.filter((r) => r.status === "rented").length],
    ["شاغرة", all.filter((r) => r.status === "vacant").length],
  ];
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="إدارة العقارات وصيانة المباني"
        title="العقارات"
        desc="سجل العقارات السكنية والتجارية وحالتها وبيانات الإيجار."
        action={
          can ? (
            <Button onClick={() => setEdit("new")}>
              <Plus className="size-4" />
              إضافة عقار
            </Button>
          ) : undefined
        }
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {kpis.map(([l, v]) => (
          <div key={l} className="rounded-xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="mt-1 text-xl font-bold">{v}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute start-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="بحث"
            className="ps-8"
            placeholder="بحث بالاسم أو الرقم أو المدينة أو المستأجر"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <select
          aria-label="التصنيف"
          className={selectCls("w-36")}
          value={cat}
          onChange={(e) => setCat(e.target.value)}
        >
          <option value="">كل التصنيفات</option>
          {Object.entries(CAT).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="الحالة"
          className={selectCls("w-36")}
          value={st}
          onChange={(e) => setSt(e.target.value)}
        >
          <option value="">كل الحالات</option>
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showArch}
            onChange={(e) => setShowArch(e.target.checked)}
          />
          المؤرشفة
        </label>
      </div>
      {!rows.length ? (
        <EmptyState
          title={all.length || showArch ? "لا توجد عقارات مطابقة" : "لا توجد عقارات مسجلة بعد"}
          hint={can && !all.length ? "ابدأ بإضافة أول عقار." : undefined}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {r.category === "residential" ? (
                      <Building className="size-3.5" />
                    ) : (
                      <Building2 className="size-3.5" />
                    )}
                    {CAT[r.category]} · {TYPE_LABEL(r.category, r.ptype)} · {r.code}
                  </div>
                  <h3 className="mt-1 truncate font-bold">{r.name}</h3>
                </div>
                <span
                  className={
                    "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold " +
                    (STATUS_CLS[r.status] ?? "")
                  }
                >
                  {STATUS[r.status] ?? r.status}
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">الموقع</dt>
                <dd className="truncate">
                  {[r.city, r.district].filter(Boolean).join(" · ") || "—"}
                </dd>
                <dt className="text-muted-foreground">المساحة</dt>
                <dd>
                  {r.area_m2 ? `${r.area_m2} م²` : "—"}
                  {r.rooms != null ? ` · ${r.rooms} غرف` : ""}
                </dd>
                {r.status === "rented" && (
                  <>
                    <dt className="text-muted-foreground">المستأجر</dt>
                    <dd className="truncate">{r.tenant_name || "—"}</dd>
                    <dt className="text-muted-foreground">الإيجار</dt>
                    <dd>
                      {money(r.rent_amount)}
                      {r.rent_period ? ` / ${PERIOD[r.rent_period]}` : ""}
                    </dd>
                  </>
                )}
                {r.school_name && (
                  <>
                    <dt className="text-muted-foreground">المدرسة</dt>
                    <dd className="truncate">{r.school_name}</dd>
                  </>
                )}
              </dl>
              <div className="mt-auto flex flex-wrap gap-2 border-t pt-3">
                {can && !r.archived && (
                  <Button size="sm" variant="outline" onClick={() => setEdit(r)}>
                    تعديل
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setHist(r)}>
                  <History className="size-4" />
                  السجل
                </Button>
                {can && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={archive.isPending}
                    onClick={async () => {
                      if (
                        await ask(
                          r.archived
                            ? "استعادة هذا العقار؟"
                            : "أرشفة هذا العقار؟ يبقى في السجلات ويمكن استعادته.",
                          { destructive: !r.archived },
                        )
                      )
                        archive.mutate(r);
                    }}
                  >
                    {r.archived ? "استعادة" : "أرشفة"}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <PropertyForm org={org} value={edit} onClose={() => setEdit(null)} />
      <HistorySheet p={hist} onClose={() => setHist(null)} />
    </div>
  );
}

function Field({
  label,
  children,
  wide,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={"grid gap-1 text-sm" + (wide ? " sm:col-span-2" : "")}>
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

function PropertyForm({
  org,
  value,
  onClose,
}: {
  org: string;
  value: Prop | "new" | null;
  onClose: () => void;
}) {
  const open = value !== null;
  const init = value && value !== "new" ? value : null;
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent side="left" dir="rtl" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{init ? `تعديل عقار ${init.code}` : "إضافة عقار"}</SheetTitle>
        </SheetHeader>
        {open && <FormBody key={init?.id ?? "new"} org={org} init={init} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function FormBody({ org, init, onClose }: { org: string; init: Prop | null; onClose: () => void }) {
  const qc = useQueryClient();
  const schools = useQuery({
    queryKey: ["pr_schools", org],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id,name")
        .eq("org_id", org)
        .order("name");
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });
  const s = (v: unknown) => (v == null ? "" : String(v));
  const [f, setF] = useState<Record<string, string>>({
    name: s(init?.name),
    category: init?.category ?? "residential",
    ptype: init?.ptype ?? "apartment",
    status: init?.status ?? "vacant",
    city: s(init?.city),
    district: s(init?.district),
    address: s(init?.address),
    area_m2: s(init?.area_m2),
    rooms: s(init?.rooms),
    tenant_name: s(init?.tenant_name),
    tenant_phone: s(init?.tenant_phone),
    rent_amount: s(init?.rent_amount),
    rent_period: init?.rent_period ?? "yearly",
    deed_no: s(init?.deed_no),
    school_id: s(init?.school_id),
    notes: s(init?.notes),
  });
  const set =
    (k: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setF((p) => ({ ...p, [k]: e.target.value }));
  const rented = f["status"] === "rented";
  const save = useMutation({
    mutationFn: async () => {
      const d = {
        ...f,
        ...(rented
          ? {}
          : {
              tenant_name: "",
              tenant_phone: "",
              rent_amount: "",
              rent_period: "",
            }),
      };
      const { data, error } = await db.rpc("pr_save", {
        _org: org,
        _id: init?.id ?? null,
        _d: d,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      toast.success(init ? "تم حفظ التعديلات" : "تمت إضافة العقار");
      onClose();
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const err =
    (f["name"] ?? "").trim().length < 2
      ? "اكتب اسم العقار"
      : f["area_m2"] && !(Number(f["area_m2"]) > 0)
        ? "المساحة يجب أن تكون رقمًا موجبًا"
        : f["rent_amount"] && rented && !(Number(f["rent_amount"]) >= 0)
          ? "قيمة الإيجار غير صحيحة"
          : null;
  return (
    <form
      className="mt-4 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!err) save.mutate();
      }}
    >
      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold">التصنيف</legend>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(CAT).map(([k, v]) => (
            <button
              type="button"
              key={k}
              onClick={() => setF((p) => ({ ...p, category: k, ptype: TYPES[k]![0]![0] }))}
              className={
                "rounded-xl border p-3 text-sm font-semibold " +
                (f["category"] === k
                  ? "border-primary bg-primary/10 text-primary"
                  : "hover:bg-muted")
              }
            >
              {v}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="نوع العقار">
            <select className={selectCls()} value={f["ptype"]} onChange={set("ptype")}>
              {TYPES[f["category"]!]!.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="الحالة">
            <select className={selectCls()} value={f["status"]} onChange={set("status")}>
              {Object.entries(STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">البيانات الأساسية</legend>
        <Field label="اسم العقار *" wide>
          <Input value={f["name"]} onChange={set("name")} maxLength={160} required />
        </Field>
        <Field label="المدينة">
          <Input value={f["city"]} onChange={set("city")} />
        </Field>
        <Field label="الحي">
          <Input value={f["district"]} onChange={set("district")} />
        </Field>
        <Field label="العنوان التفصيلي" wide>
          <Input value={f["address"]} onChange={set("address")} />
        </Field>
        <Field label="المساحة (م²)">
          <Input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={f["area_m2"]}
            onChange={set("area_m2")}
          />
        </Field>
        {f["category"] === "residential" && (
          <Field label="عدد الغرف">
            <Input type="number" min="0" max="500" value={f["rooms"]} onChange={set("rooms")} />
          </Field>
        )}
        <Field label="رقم الصك">
          <Input value={f["deed_no"]} onChange={set("deed_no")} />
        </Field>
        <Field label="المدرسة المرتبطة (اختياري)">
          <select className={selectCls()} value={f["school_id"]} onChange={set("school_id")}>
            <option value="">بدون</option>
            {(schools.data ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
      </fieldset>
      {rented && (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-semibold">بيانات الإيجار</legend>
          <Field label="اسم المستأجر">
            <Input value={f["tenant_name"]} onChange={set("tenant_name")} />
          </Field>
          <Field label="جوال المستأجر">
            <Input
              dir="ltr"
              inputMode="tel"
              value={f["tenant_phone"]}
              onChange={set("tenant_phone")}
            />
          </Field>
          <Field label="قيمة الإيجار (ر.س)">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={f["rent_amount"]}
              onChange={set("rent_amount")}
            />
          </Field>
          <Field label="دورة السداد">
            <select className={selectCls()} value={f["rent_period"]} onChange={set("rent_period")}>
              {Object.entries(PERIOD).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </fieldset>
      )}
      <Field label="ملاحظات">
        <textarea
          className="min-h-20 rounded-md border border-input bg-background p-2 text-sm"
          value={f["notes"]}
          onChange={set("notes")}
        />
      </Field>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={!!err || save.isPending}>
          {save.isPending ? "جارٍ الحفظ…" : "حفظ"}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          إلغاء
        </Button>
      </div>
    </form>
  );
}

function HistorySheet({ p, onClose }: { p: Prop | null; onClose: () => void }) {
  const q = useQuery({
    queryKey: [...KEY, "hist", p?.id],
    enabled: !!p,
    queryFn: async () => {
      const { data, error } = await db.rpc("pr_history", { _id: p!.id });
      if (error) throw error;
      return data as { action: string; at: string; actor: string }[];
    },
  });
  return (
    <Sheet
      open={!!p}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent side="left" dir="rtl" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>سجل العقار {p?.code}</SheetTitle>
        </SheetHeader>
        {q.isLoading ? (
          <LoadingState />
        ) : (
          <ul className="mt-4 space-y-2">
            {(q.data ?? []).map((e, i) => (
              <li key={i} className="rounded-lg border p-3 text-sm">
                <span className="font-semibold">{ACTION[e.action] ?? e.action}</span> ·{" "}
                {e.actor || "—"}
                <div className="text-xs text-muted-foreground">
                  {new Date(e.at).toLocaleString("ar-SA-u-nu-latn")}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
