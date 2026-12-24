import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ask } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { CrudTable, db, type Row } from "@/components/crud-page";
import { PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { canManageStudents } from "@/lib/roles";
import { useSchoolPerms } from "@/lib/school-perms";
import { AccountButton } from "@/components/account-button";
import { guardianReadiness, localPhone, maskTail } from "@/lib/people-import";
import { CreateAccountButton, MSG_STATE, autoSummary } from "@/components/guardian-quick-add";
import { autoAccounts } from "@/lib/accounts.functions";
import { useServerFn } from "@tanstack/react-start";
import { StudentMultiPick } from "@/components/guardian-link-panel";
import { GuardianImport } from "@/components/guardian-import-dialog";
import { useT, t, localeOf } from "@/i18n";
import { lo, tw } from "@/i18n/ws28";

export const Route = createFileRoute("/_authenticated/app/guardians")({
  component: Page,
  head: () => ({
    meta: [
      { title: "أولياء الأمور — ركاز" },
      {
        name: "description",
        content: "سجلات أولياء الأمور وأبناؤهم وحالة الدخول",
      },
      { property: "og:title", content: "أولياء الأمور — ركاز" },
      {
        property: "og:description",
        content: "سجلات أولياء الأمور وأبناؤهم وحالة الدخول",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const REL: Record<string, string> = {
  get father() {
    return t("w28.864");
  },
  get mother() {
    return t("w28.865");
  },
  get brother() {
    return t("w28.866");
  },
  get sister() {
    return t("w28.867");
  },
  get other() {
    return t("w28.291");
  },
};

function Page() {
  return (
    <RequireSchool
      nav="guardians"
      peopleRead
      extra={(p) => !!p["people_family.view"] || !!p["people_family.edit"]}
    >
      {(ctx) => <Guardians schoolId={ctx.schoolId} role={ctx.role} />}
    </RequireSchool>
  );
}

function Guardians({
  schoolId,
  role,
}: {
  schoolId: string;
  role: Parameters<typeof canManageStudents>[0];
}) {
  const tt = useT();
  const t = useT();
  const sp = useSchoolPerms(schoolId);
  const w = role === "org_owner" || !!sp?.["people_family.edit"];
  const [viewing, setViewing] = useState<Row | null>(null);
  const auto = useServerFn(autoAccounts);
  const msgs = useQuery({
    queryKey: ["acct-outbox", schoolId],
    queryFn: async () => {
      const { data } = await db.rpc("acct_outbox_state" as never, { _school: schoolId } as never);
      return new Map(
        ((data ?? []) as unknown as { guardian_id: string; status: string }[]).map((m) => [
          m.guardian_id,
          m.status,
        ]),
      );
    },
  });
  // full ID/phone only for those who manage students; others see the last digits
  const full = w || canManageStudents(role);
  const id = (v: string | null) => (v ? (full ? v : maskTail(v)) : "—");
  const ph = (v: string | null) => (v ? (full ? localPhone(v) : maskTail(localPhone(v))) : "—");
  return (
    <>
      <PageHeader title={t("w28.41")} desc={t("w28.2029")} />
      <CrudTable
        person={{ kind: "guardian" }}
        title={t("w28.41")}
        table="guardians"
        schoolId={schoolId}
        canWrite={w}
        order="full_name"
        onUpdated={(gid) => {
          void auto({ data: { guardianId: gid } })
            .then((r) => {
              const g = r.guardians[0];
              if (g && (g.state !== "linked" || g.message === "queued")) toast.info(autoSummary(r));
            })
            .catch(() => undefined);
        }}
        formExtra={(_fill, close) => <HrPick schoolId={schoolId} onDone={close} />}
        toolbar={w ? <GuardianImport schoolId={schoolId} /> : undefined}
        select="*, student_guardians(id, verified)"
        searchKeys={["full_name", "display_name", "phone", "email", "national_id"]}
        filters={[
          {
            key: "kids",
            label: t("w28.2030"),
            options: [
              { value: "0", label: t("w28.2031") },
              { value: "1", label: t("w28.2032") },
              { value: "2", label: t("w28.2033") },
              { value: "3", label: t("w28.2034") },
              { value: "4", label: t("w28.2035") },
            ],
            ids: async (sid, v) => {
              const { data, error } = await db
                .from("guardians")
                .select("id, student_guardians(id)")
                .eq("school_id", sid)
                .limit(10000);
              if (error) throw error;
              const n = Number(v);
              return ((data ?? []) as Row[])
                .filter((g) => {
                  const c = (g["student_guardians"] as Row[] | null)?.length ?? 0;
                  return n >= 4 ? c >= 4 : c === n;
                })
                .map((g) => g["id"] as string);
            },
          },
        ]}
        fields={[
          { key: "full_name", label: t("w28.2036"), required: true },
          { key: "display_name", label: t("w28.2037") },
          { key: "national_id", label: t("w28.914") },
          { key: "phone", label: t("w28.2038") },
          { key: "email", label: t("w28.2039"), type: "email" },
        ]}
        columns={[
          {
            label: t("w28.970"),
            text: (r) => r["full_name"],
            render: (r) => (
              <>
                <button className="text-primary hover:underline" onClick={() => setViewing(r)}>
                  {r["display_name"] || r["full_name"]}
                </button>
                {r["display_name"] && r["display_name"] !== r["full_name"] && (
                  <span className="block text-xs text-muted-foreground">{r["full_name"]}</span>
                )}
              </>
            ),
          },
          {
            label: t("w28.862"),
            text: (r) => id(r["national_id"]),
            render: (r) => <span dir="ltr">{id(r["national_id"])}</span>,
          },
          {
            label: t("w28.387"),
            text: (r) => ph(r["phone"]),
            render: (r) => <span dir="ltr">{ph(r["phone"])}</span>,
          },
          {
            label: t("w28.2040"),
            text: (r) => String(r["student_guardians"]?.length ?? 0),
            render: (r) => {
              const l = (r["student_guardians"] ?? []) as Row[];
              const v = l.filter((x) => x["verified"]).length;
              return (
                <span>
                  {l.length}
                  {l.length > v && (
                    <span className="ms-1 text-xs text-muted-foreground">
                      ({l.length - v} {t("w28.2041")}
                    </span>
                  )}
                </span>
              );
            },
          },
          {
            label: t("w28.1047"),
            text: (r) => (r["user_id"] ? t("w28.1174") : t("w28.873")),
            render: (r) =>
              r["user_id"] ? (
                <span className="text-primary">{t("w28.1174")}</span>
              ) : (
                <span className="text-muted-foreground">{t("w28.873")}</span>
              ),
          },
          {
            label: t("w28.2042"),
            text: (r) => MSG_STATE[msgs.data?.get(r["id"]) ?? ""] ?? "—",
            render: (r) => (
              <span className="text-xs">{MSG_STATE[msgs.data?.get(r["id"]) ?? ""] ?? "—"}</span>
            ),
          },
          {
            label: t("w28.2043"),
            text: (r) => {
              const m = guardianReadiness(r).map(tw);
              return m.length ? t("w28.2044", { p0: m.join(tt("w28.443")) }) : t("w28.2045");
            },
            render: (r) => {
              const m = guardianReadiness(r).map(tw);
              return m.length ? (
                <span className="text-xs text-destructive">
                  {t("w28.2046")} {m.join(t("w28.443"))}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-xs text-primary">
                  <BadgeCheck className="size-3.5" /> {t("w28.2045")}
                </span>
              );
            },
          },
        ]}
        extraActions={(r) =>
          role === "org_owner" && !r["user_id"] ? (
            r["phone"] ? (
              <CreateAccountButton guardianId={r["id"]} name={r["full_name"]} />
            ) : r["email"] ? (
              <AccountButton
                role={role}
                kind="guardian"
                recordId={r["id"]}
                email={r["email"]}
                schoolId={schoolId}
              />
            ) : null
          ) : null
        }
      />
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent dir="rtl" className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{viewing?.["full_name"]}</DialogTitle>
          </DialogHeader>
          {viewing && <GuardianDetail g={viewing} canManage={w} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function GuardianDetail({ g, canManage }: { g: Row; canManage: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  async function approve(id: string) {
    const { error } = await supabase.rpc("verify_guardian_link", { _id: id });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(t("w28.2047"));
      qc.invalidateQueries();
    }
  }
  async function reject(id: string) {
    if (!(await ask(t("w28.2048"), { destructive: true, ok: t("w28.194") }))) return;
    const { error } = await db.from("student_guardians").delete().eq("id", id);
    if (error) toast.error(arabicError(error));
    else {
      toast.success(t("w28.2049"));
      qc.invalidateQueries();
    }
  }
  const kids = useQuery({
    queryKey: ["guardian-kids", g["id"]],
    queryFn: async () => {
      const { data, error } = await db
        .from("student_guardians")
        .select("id, relationship, verified, can_follow, students(full_name, csmart_no)")
        .eq("guardian_id", g["id"]);
      if (error) throw error;
      return data as Row[];
    },
  });
  const log = useQuery({
    enabled: canManage,
    queryKey: ["guardian-phone-log", g["id"]],
    queryFn: async () => {
      const { data, error } = await db
        .from("guardian_phone_log")
        .select("old_phone, new_phone, created_at")
        .eq("guardian_id", g["id"])
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data as Row[];
    },
  });
  return (
    <div className="space-y-4 text-sm">
      <div>
        <h3 className="mb-2 font-semibold">{t("w28.1201")}</h3>
        {!kids.data?.length && <p className="text-muted-foreground">{t("w28.1202")}</p>}
        {kids.data?.map((k) => (
          <div
            key={k["id"]}
            className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border p-3"
          >
            <span className="font-medium">{k["students"]?.full_name}</span>
            <span className="text-muted-foreground">
              ({REL[k["relationship"]] ?? k["relationship"]})
            </span>
            <span className="text-xs text-muted-foreground" dir="ltr">
              C‑Smart: {k["students"]?.csmart_no ?? "—"}
            </span>
            <span
              className={`ms-auto text-xs ${k["verified"] ? "text-primary" : "text-muted-foreground"}`}
            >
              {k["verified"] ? t("w28.2050") : t("w28.2051")}
            </span>
            {canManage && !k["verified"] && (
              <span className="flex gap-1">
                <Button size="sm" onClick={() => void approve(k["id"])}>
                  {t("w28.2052")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void reject(k["id"])}>
                  {t("w28.194")}
                </Button>
              </span>
            )}
          </div>
        ))}
        <p className="text-xs text-muted-foreground">{t("w28.2053")}</p>
      </div>
      {canManage && (
        <div>
          <h3 className="mb-2 font-semibold">{t("w28.2054")}</h3>
          {!log.data?.length ? (
            <p className="text-muted-foreground">{t("w28.2055")}</p>
          ) : (
            log.data.map((l, i) => (
              <p key={i} className="text-xs">
                <span dir="ltr">
                  {localPhone(l["old_phone"]) || "—"} ← {localPhone(l["new_phone"]) || "—"}
                </span>{" "}
                · {new Date(l["created_at"]).toLocaleString(lo("ar-SA"))}
              </p>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** «هل ولي الأمر موظف لدينا؟» — copies name/ID/mobile/email from the group's HR file (server-checked: can_edit_students, same group). */
function HrPick({ schoolId, onDone }: { schoolId: string; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<Row | null>(null);
  const [kids, setKids] = useState<{ id: string; name: string; rel: string }[]>([]);
  async function save() {
    if (!chosen) return;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("hr_guardian_from_employee", {
        _school: schoolId,
        _emp: chosen["id"],
      });
      if (error) throw error;
      const r = data as { id: string; state: string };
      let fail = 0;
      for (const k of kids) {
        const { error: e2 } = await db.from("student_guardians").insert({
          student_id: k.id,
          guardian_id: r.id,
          school_id: schoolId,
          relationship: k.rel,
          can_follow: true,
          can_pickup: false,
        });
        if (e2) {
          fail++;
          toast.error(`${k.name}: ${arabicError(e2)}`);
        }
      }
      toast.success(
        (r.state === "exists"
          ? t("w28.2056")
          : r.state === "linked"
            ? t("w28.2057")
            : t("w28.2058")) + (kids.length ? t("w28.2059", { p0: kids.length - fail }) : ""),
      );
      onDone();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  const [q, setQ] = useState("");
  const res = useQuery({
    enabled: open && q.trim().length >= 2,
    queryKey: ["hr-guardian-cand", schoolId, q.trim()],
    queryFn: async () => {
      const { data, error } = await db.rpc("hr_guardian_candidates", {
        _school: schoolId,
        _q: q.trim(),
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
      <label className="flex items-center gap-2 font-medium">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={open}
          onChange={(e) => setOpen(e.target.checked)}
        />{" "}
        {t("w28.2060")}
      </label>
      {open && chosen && (
        <div className="space-y-3">
          <div className="grid gap-2 rounded-md border bg-background p-3 sm:grid-cols-2">
            {[
              [t("w28.970"), chosen["full_name"]],
              [t("w28.1570"), chosen["employee_no"]],
              [t("w28.2061"), chosen["job_title"]],
              [t("w28.862"), chosen["national_id"]],
              [t("w28.387"), chosen["phone"]],
              [t("w28.388"), chosen["email"]],
            ].map(([k, v]) => (
              <div key={k as string}>
                <span className="block text-xs text-muted-foreground">{k}</span>
                <span
                  className="font-medium"
                  dir={k === "الاسم" || k === "الوظيفة" ? undefined : "ltr"}
                >
                  {v || "—"}
                </span>
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold">{t("w28.2062")}</p>
            <StudentMultiPick schoolId={schoolId} value={kids} onChange={setKids} />
          </div>
          <div className="flex gap-2">
            <Button type="button" disabled={busy} onClick={() => void save()}>
              {t("w28.2063")}
              {kids.length ? t("w28.2064", { length: kids.length }) : ""}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setChosen(null);
                setKids([]);
              }}
            >
              {t("w28.2065")}
            </Button>
          </div>
        </div>
      )}
      {open && !chosen && (
        <>
          <input
            className="w-full rounded-md border bg-background px-3 py-2"
            placeholder={t("w28.924")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {res.error && <p className="text-xs text-destructive">{arabicError(res.error)}</p>}
          {res.data && res.data.length === 0 && (
            <p className="text-xs text-muted-foreground">{t("w28.2066")}</p>
          )}
          <ul className="max-h-48 divide-y overflow-y-auto">
            {(res.data ?? []).map((e) => (
              <li key={e["id"]}>
                <button
                  type="button"
                  className="w-full py-1.5 text-start hover:text-primary"
                  onClick={() => setChosen(e)}
                >
                  {e["full_name"]}{" "}
                  <span className="text-xs text-muted-foreground">
                    {[e["employee_no"], e["job_title"]].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
