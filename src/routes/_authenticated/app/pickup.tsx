import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Uploader, FileList } from "@/components/homework/files";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState, PageHeader, Section } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { StudentTimeline } from "@/components/attendance/staff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, useSession, type AppContext } from "@/lib/session";
import { KIND, PICKUP_STATUS, hm, riyadhToday } from "@/lib/attendance";
import { useT, t as tt, localeOf } from "@/i18n";
import { lo } from "@/i18n/ws28";

export const Route = createFileRoute("/_authenticated/app/pickup")({
  head: () => ({
    meta: [
      { title: "الخروج والاستئذان — ركاز" },
      {
        name: "description",
        content: "طلبات استلام الأبناء والاستئذان ومتابعتها، وسجل الحضور.",
      },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <RequireSchool nav="pickup">
      {(ctx) => (ctx.role === "student" ? <StudentView /> : <GuardianView ctx={ctx} />)}
    </RequireSchool>
  );
}

function StudentView() {
  const tt = useT();
  const { user } = useSession();
  const me = useQuery({
    queryKey: ["att-me", user.id],
    queryFn: async () =>
      ((await db.from("students").select("id, full_name").eq("user_id", user.id).limit(1)).data ??
        [])[0] as Row | undefined,
  });
  return (
    <>
      <PageHeader title={tt("w28.2116")} desc={tt("w28.2117")} />
      {me.isLoading ? (
        <LoadingState />
      ) : !me.data ? (
        <EmptyState title={tt("w28.2118")} />
      ) : (
        <StudentTimeline studentId={me.data["id"]} />
      )}
    </>
  );
}

const sel = selectCls("w-full");
type Recip = {
  mode: "self" | "authorized" | "one_time";
  person: string;
  name: string;
  relationship: string;
  phone: string;
  id_last4: string;
  ack: boolean;
};
const emptyRecip: Recip = {
  mode: "self",
  person: "",
  name: "",
  relationship: "",
  phone: "",
  id_last4: "",
  ack: false,
};
const recipArgs = (r: Recip) => ({
  _mode: r.mode,
  _person: r.mode === "authorized" ? r.person || null : null,
  _delegate:
    r.mode === "one_time"
      ? {
          name: r.name,
          relationship: r.relationship,
          phone: r.phone,
          id_last4: r.id_last4,
          ack: r.ack,
        }
      : null,
});
function recipError(r: Recip) {
  if (r.mode === "authorized" && !r.person) return tt("w28.2119");
  if (r.mode === "one_time") {
    if (r.name.trim().split(/\s+/).length < 3) return tt("w28.2120");
    if (!r.relationship.trim()) return tt("w28.2121");
    if (!/^\+?[0-9]{9,15}$/.test(r.phone.replace(/[\s-]/g, ""))) return tt("w28.2122");
    if (!/^[0-9]{4}$/.test(r.id_last4)) return tt("w28.2123");
    if (!r.ack) return tt("w28.2124");
  }
  return null;
}
function RecipientFields({
  value: r,
  onChange,
  persons,
  childName,
}: {
  value: Recip;
  onChange: (r: Recip) => void;
  persons: Row[];
  childName: string;
}) {
  const tt = useT();
  const set = (p: Partial<Recip>) => onChange({ ...r, ...p });
  return (
    <fieldset className="space-y-2 rounded-xl border p-3">
      <legend className="px-1 text-sm font-semibold">{tt("w28.2125")}</legend>
      {(
        [
          ["self", tt("w28.2126")],
          ["authorized", tt("w28.2127")],
          ["one_time", tt("w28.2128")],
        ] as const
      ).map(([m, l]) => (
        <label key={m} className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="recip"
            checked={r.mode === m}
            onChange={() => set({ mode: m })}
            disabled={m === "authorized" && !persons.length}
          />
          {l}
          {m === "authorized" && !persons.length ? tt("w28.2129") : ""}
        </label>
      ))}
      {r.mode === "authorized" && (
        <select
          aria-label={tt("w28.2130")}
          className={sel}
          value={r.person}
          onChange={(e) => set({ person: e.target.value })}
        >
          <option value="">{tt("w28.1017")}</option>
          {persons.map((p) => (
            <option key={p["id"]} value={p["id"]}>
              {p["full_name"]}
              {p["relationship"] ? ` — ${p["relationship"]}` : ""}
            </option>
          ))}
        </select>
      )}
      {r.mode === "one_time" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="dn">{tt("w28.2131")}</Label>
            <Input id="dn" value={r.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dr">{tt("w28.2132")}</Label>
            <Input
              id="dr"
              value={r.relationship}
              onChange={(e) => set({ relationship: e.target.value })}
              placeholder={tt("w28.2133")}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp">{tt("w28.1571")}</Label>
            <Input
              id="dp"
              dir="ltr"
              inputMode="tel"
              value={r.phone}
              onChange={(e) => set({ phone: e.target.value })}
              placeholder="05xxxxxxxx"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dl">{tt("w28.2134")}</Label>
            <Input
              id="dl"
              dir="ltr"
              inputMode="numeric"
              maxLength={4}
              value={r.id_last4}
              onChange={(e) => set({ id_last4: e.target.value.replace(/\D/g, "") })}
            />
            <p className="text-xs text-muted-foreground">{tt("w28.2135")}</p>
          </div>
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={r.ack}
              onChange={(e) => set({ ack: e.target.checked })}
            />
            {tt("w28.2136")}
            {childName}
            {tt("w28.2137")}
          </label>
        </div>
      )}
    </fieldset>
  );
}
type Tab = "quick" | "permission" | "mine" | "record";

function GuardianView({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const tt = useT();
  const { user } = useSession();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("permission");
  const kids = useQuery({
    queryKey: ["att-kids", user.id, ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db
        .from("student_guardians")
        .select("student_id, can_pickup, verified, guardians!inner(user_id), students(full_name)")
        .eq("guardians.user_id", user.id)
        .eq("school_id", ctx.schoolId)
        .eq("verified", true);
      if (error) throw error;
      return data as Row[];
    },
  });
  const [kid, setKid] = useState("");
  const child = kid || kids.data?.[0]?.["student_id"] || "";
  const persons = useQuery({
    queryKey: ["att-gpersons", child],
    enabled: !!child,
    queryFn: async () =>
      ((
        await db
          .from("authorized_pickups")
          .select("id, full_name, relationship")
          .eq("student_id", child)
          .eq("active", true)
      ).data ?? []) as Row[],
  });
  const mine = useQuery({
    queryKey: ["att-mine", user.id],
    refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await db
        .from("pickup_requests")
        .select(
          "id, student_id, kind, status, reason, pickup_name, planned_at, created_at, decision_note, handed_at, delegate_mode, delegate_status, delegate_note, students(full_name)",
        )
        .eq("requested_by", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as Row[];
    },
  });
  const [recip, setRecip] = useState<Recip>(emptyRecip);
  const [editing, setEditing] = useState<Row | null>(null);
  const [editRecip, setEditRecip] = useState<Recip>(emptyRecip);
  const [reason, setReason] = useState("");
  const [time, setTime] = useState("");
  const submit = async (kind: "quick" | "permission") => {
    if (!child) return void toast.error(tt("w28.778"));
    if (kind === "permission" && !reason.trim()) return void toast.error(tt("w28.2138"));
    const planned = time ? new Date(`${riyadhToday()}T${time}:00+03:00`).toISOString() : null;
    const re = recipError(recip);
    if (re) return void toast.error(re);
    const { error } = await db.rpc("submit_pickup_request", {
      _student: child,
      _kind: kind,
      _reason: kind === "permission" ? reason : null,
      _planned_at: planned,
      ...recipArgs(recip),
    });
    if (error) return void toast.error(arabicError(error));
    setRecip(emptyRecip);
    toast.success(kind === "quick" ? tt("w28.2139") : tt("w28.2140"));
    setReason("");
    setTime("");
    qc.invalidateQueries({ queryKey: ["att-mine"] });
    setTab("mine");
  };
  const canPick = kids.data?.find((k) => k["student_id"] === child)?.["can_pickup"];
  const childName =
    kids.data?.find((k) => k["student_id"] === child)?.["students"]?.full_name ?? "";
  const picker = (
    <>
      <div className="space-y-1">
        <Label htmlFor="kid">{tt("w28.777")}</Label>
        <select
          id="kid"
          className={sel}
          value={child}
          onChange={(e) => {
            setKid(e.target.value);
            setRecip(emptyRecip);
          }}
        >
          {kids.data?.map((k) => (
            <option key={k["student_id"]} value={k["student_id"]}>
              {k["students"]?.full_name}
            </option>
          ))}
        </select>
      </div>
      <RecipientFields
        value={recip}
        onChange={setRecip}
        persons={persons.data ?? []}
        childName={childName}
      />
    </>
  );

  return (
    <>
      <PageHeader title={tt("w28.2141")} desc={tt("w28.2142")} />
      <div role="tablist" className="mb-5 flex flex-wrap gap-1 rounded-xl border bg-card p-1">
        {(
          [
            ["quick", tt("w28.2143")],
            ["permission", tt("w28.2144")],
            ["mine", tt("w28.1867")],
            ["record", tt("w28.2145")],
          ] as [Tab, string][]
        ).map(([t, l]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
          >
            {l}
          </button>
        ))}
      </div>
      {kids.isLoading ? (
        <LoadingState />
      ) : kids.error ? (
        <ErrorState message={arabicError(kids.error)} onRetry={() => kids.refetch()} />
      ) : !kids.data?.length ? (
        <EmptyState title={tt("w28.2146")} />
      ) : (
        <>
          {(tab === "quick" || tab === "permission") && !canPick && (
            <p className="mb-3 rounded-xl border border-destructive bg-destructive/5 p-3 text-sm text-destructive">
              {tt("w28.2147")}
            </p>
          )}
          {tab === "quick" && (
            <form
              className="grid max-w-xl gap-3 rounded-2xl border bg-card p-5"
              onSubmit={(e) => {
                e.preventDefault();
                void submit("quick");
              }}
            >
              <p className="text-sm text-muted-foreground">{tt("w28.2148")}</p>
              {picker}
              <Button disabled={!canPick}>{tt("w28.2149")}</Button>
            </form>
          )}
          {tab === "permission" && (
            <form
              className="grid max-w-xl gap-3 rounded-2xl border bg-card p-5"
              onSubmit={(e) => {
                e.preventDefault();
                void submit("permission");
              }}
            >
              <p className="text-sm text-muted-foreground">{tt("w28.2150")}</p>
              {picker}
              <div className="space-y-1">
                <Label htmlFor="rs">{tt("w28.829")}</Label>
                <Input
                  id="rs"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={tt("w28.2151")}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="tm">{tt("w28.2152")}</Label>
                <Input id="tm" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
              <Button disabled={!canPick}>{tt("w28.2153")}</Button>
            </form>
          )}
          {tab === "mine" && (
            <Section title={tt("w28.1867")}>
              {mine.isLoading ? (
                <LoadingState />
              ) : !mine.data?.length ? (
                <EmptyState title={tt("w28.1786")} />
              ) : (
                <ul className="space-y-2">
                  {mine.data.map((r) => (
                    <li key={r["id"]} className="rounded-xl border bg-card p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <b>{r["students"]?.full_name}</b> — {KIND[r["kind"]]}{" "}
                          <Badge
                            className="ms-1"
                            variant={
                              ["rejected", "cancelled"].includes(r["status"])
                                ? "outline"
                                : "default"
                            }
                          >
                            {PICKUP_STATUS[r["status"]]}
                          </Badge>
                        </span>
                        {["submitted", "under_review", "approved", "arrived"].includes(
                          r["status"],
                        ) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              const t = await askText(tt("w28.2154"));
                              if (t === null) return;
                              const { error } = await db.rpc("cancel_pickup", {
                                _id: r["id"],
                                _reason: t || null,
                              });
                              if (error) toast.error(arabicError(error));
                              else {
                                toast.success(tt("w28.2155"));
                                mine.refetch();
                              }
                            }}
                          >
                            {tt("w28.57")}
                          </Button>
                        )}
                      </div>
                      {r["delegate_mode"] === "one_time" && (
                        <p className="mt-1 text-xs">
                          {tt("w28.2156")}{" "}
                          <Badge variant="outline">
                            {r["delegate_status"] === "approved"
                              ? tt("w28.522")
                              : r["delegate_status"] === "rejected"
                                ? tt("w28.206")
                                : tt("w28.630")}
                          </Badge>
                          {r["delegate_note"] ? ` • ${r["delegate_note"]}` : ""}
                        </p>
                      )}
                      {["submitted", "under_review", "approved"].includes(r["status"]) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="mt-2"
                          onClick={() => {
                            setEditRecip(emptyRecip);
                            setEditing(r);
                          }}
                        >
                          {tt("w28.2157")}
                        </Button>
                      )}
                      {r["kind"] === "permission" && (
                        <PickupFiles
                          id={r["id"]}
                          open={["submitted", "under_review"].includes(r["status"])}
                        />
                      )}
                      <p className="mt-1 text-muted-foreground">
                        {tt("w28.237")}{" "}
                        {new Date(r["created_at"]).toLocaleDateString(lo("ar-SA-u-nu-latn"))}{" "}
                        {hm(r["created_at"])} {tt("w28.2158")} {r["pickup_name"]}
                        {r["reason"] ? tt("w28.2159", { p0: r["reason"] }) : ""}
                        {r["decision_note"] ? tt("w28.2160", { p0: r["decision_note"] }) : ""}
                        {r["handed_at"] ? tt("w28.2161", { p0: hm(r["handed_at"]) }) : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}
          {tab === "record" && (
            <>
              <div className="mb-3 max-w-xs space-y-1">
                <Label htmlFor="kid2">{tt("w28.777")}</Label>
                <select
                  id="kid2"
                  className={sel}
                  value={child}
                  onChange={(e) => setKid(e.target.value)}
                >
                  {kids.data.map((k) => (
                    <option key={k["student_id"]} value={k["student_id"]}>
                      {k["students"]?.full_name}
                    </option>
                  ))}
                </select>
              </div>
              {child && <StudentTimeline studentId={child} />}
            </>
          )}
        </>
      )}
      <EditRecipient
        row={editing}
        value={editRecip}
        onChange={setEditRecip}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          qc.invalidateQueries({ queryKey: ["att-mine"] });
        }}
      />
    </>
  );
}

function EditRecipient({
  row,
  value,
  onChange,
  onClose,
  onSaved,
}: {
  row: Row | null;
  value: Recip;
  onChange: (r: Recip) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const tt = useT();
  const persons = useQuery({
    queryKey: ["att-gpersons", row?.["student_id"]],
    enabled: !!row,
    queryFn: async () =>
      ((
        await db
          .from("authorized_pickups")
          .select("id, full_name, relationship")
          .eq("student_id", row!["student_id"])
          .eq("active", true)
      ).data ?? []) as Row[],
  });
  const save = async () => {
    const e = recipError(value);
    if (e) return void toast.error(e);
    const { error } = await db.rpc("update_pickup_delegate", {
      _id: row!["id"],
      ...recipArgs(value),
    });
    if (error) return void toast.error(arabicError(error));
    toast.success(
      row!["kind"] === "permission" && row!["status"] === "approved"
        ? tt("w28.2162")
        : tt("w28.2163"),
    );
    onSaved();
  };
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tt("w28.2157")}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{tt("w28.2164")}</p>
        {row && (
          <RecipientFields
            value={value}
            onChange={onChange}
            persons={persons.data ?? []}
            childName={row["students"]?.full_name ?? ""}
          />
        )}
        <Button onClick={save}>{tt("w28.985")}</Button>
      </DialogContent>
    </Dialog>
  );
}

function PickupFiles({ id, open }: { id: string; open: boolean }) {
  const tt = useT();
  const f = useQuery({
    queryKey: ["att-pfiles", id],
    queryFn: async () =>
      ((
        await db
          .from("files")
          .select("id, name, storage_path, size_bytes")
          .eq("source_type", "pickup")
          .eq("source_id", id)
      ).data ?? []) as Row[],
  });
  if (!open && !f.data?.length) return null;
  return (
    <div className="mt-2 space-y-1">
      <FileList
        files={f.data ?? []}
        onRemove={
          open
            ? async (x) => {
                const { error } = await db.rpc("remove_pickup_file", {
                  _file: x["id"],
                });
                if (error) toast.error(arabicError(error));
                else f.refetch();
              }
            : undefined
        }
      />
      {open && (f.data?.length ?? 0) < 3 && (
        <Uploader
          label={tt("w28.2165")}
          create={async (file) => {
            const { data, error } = await db.rpc("create_pickup_file", {
              _pickup: id,
              _name: file.name,
              _mime: file.type,
              _size: file.size,
            });
            if (error) throw error;
            return (data as { id: string; storage_path: string }[])[0]!;
          }}
          release={(fid) => db.rpc("remove_pickup_file", { _file: fid })}
          onDone={() => f.refetch()}
        />
      )}
      {open && <p className="text-xs text-muted-foreground">{tt("w28.2166")}</p>}
    </div>
  );
}
