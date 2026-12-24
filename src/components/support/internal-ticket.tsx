import { useMemo, useState } from "react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { arabicError, type AppContext } from "@/lib/session";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { PRIO, useCategories } from "@/components/support/support";
import { AssigneePicker, type Assignee } from "@/components/support/assignee-picker";
import { DraftFiles, type DraftFile } from "@/components/support/draft-files";
import type { Branch } from "@/components/support/caps";
import { TicketFields } from "./ticket-fields";
import { contactSchema, EMPTY_CONTACT, topicName } from "./ticket-model";
import { tr } from "@/i18n";
import { trv } from "@/i18n/ws24";

// Internal ticket opened by the org owner / principal for one branch: branch → department (optional) → person (optional) + attachments.
// support_open re-checks branch/department/assignee/files and is idempotent by client key.
export function InternalTicket({
  ctx,
  branches: allowed,
  assignable = [],
  onDone,
  onCancel,
  onOwn,
}: {
  ctx: AppContext;
  branches: Branch[];
  assignable?: Branch[];
  onDone: (id: string) => void;
  onCancel: () => void;
  onOwn: () => void;
}) {
  const owner = ctx.role === "org_owner";
  // branches where the person holds support.create (support_caps); support_open re-checks
  const pick = allowed.length > 1;
  const [school, setSchool] = useState<string>(pick ? "" : (allowed[0]?.id ?? ""));
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [prio, setPrio] = useState("normal");
  const [cat, setCat] = useState("");
  const [contact, setContact] = useState({ ...EMPTY_CONTACT });
  const dept = "";
  const [who, setWho] = useState<Assignee | null>(null);
  const [files, setFiles] = useState<DraftFile[]>([]);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = useMemo(() => crypto.randomUUID(), []);
  const cats = useCategories("school", ctx.orgId);
  const schoolName = allowed.find((s) => s.id === school)?.name;
  const uploading = files.some((f) => f.state === "uploading"),
    failed = files.some((f) => f.state === "failed");

  async function changeSchool(v: string) {
    for (const f of files) if (f.id) await db.rpc("support_release_file", { _file: f.id });
    setSchool(v);
    setWho(null);
    setFiles([]);
    if (who) toast.message(tr("ws24.internaltick.977"));
  }
  function check() {
    const checked = contactSchema.safeParse(contact);
    if (!checked.success) return void toast.error(checked.error.issues[0]?.message);
    if (!school) return void toast.error(tr("ws24.internaltick.978"));
    if (title.trim().length < 3) return void toast.error(tr("ws24.internaltick.979"));
    if (body.trim().length < 5) return void toast.error(tr("ws24.internaltick.980"));
    if (uploading || failed) return void toast.error(tr("ws24.internaltick.981"));
    setReview(true);
  }
  async function submit() {
    setBusy(true);
    const { data, error } = await db.rpc("support_submit", {
      _data: {
        mode: "internal",
        school,
        title,
        body,
        priority: prio,
        category: cat || null,
        assignee: who?.user_id ?? null,
        client_key: key,
        dept: dept || null,
        files: files.flatMap((f) => (f.id ? [f.id] : [])),
        ...contactSchema.parse(contact),
      },
    });
    setBusy(false);
    if (error) {
      setReview(false);
      return void toast.error(arabicError(error));
    }
    toast.success(
      who ? tr("ws24.internaltick.982", { name: who.name }) : tr("ws24.internaltick.983"),
    );
    onDone(data as unknown as string);
  }
  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 font-semibold">{tr("ws24.internaltick.991")}</p>
        <Button size="sm" variant="ghost" onClick={onOwn}>
          {owner ? tr("ws24.internaltick.984") : tr("ws24.internaltick.985")}
        </Button>
      </div>
      <div className="space-y-1">
        <Label htmlFor="it-school">{tr("ws24.internaltick.992")}</Label>
        {pick ? (
          <select
            id="it-school"
            className={selectCls()}
            value={school}
            disabled={review}
            onChange={(e) => void changeSchool(e.target.value)}
          >
            <option value="">{tr("ws24.calls.846")}</option>
            {allowed.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <Input id="it-school" readOnly value={schoolName ?? ""} />
        )}
      </div>
      <fieldset disabled={review} className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="it-title">{tr("ws24.platformnoti.583")}</Label>
          <Input
            id="it-title"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="it-body">{tr("ws24.keys.92")}</Label>
          <Textarea
            id="it-body"
            rows={4}
            maxLength={8000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <TicketFields prefix="it" value={contact} onChange={setContact} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="it-cat">{tr("ws24.internaltick.993")}</Label>
            <select
              id="it-cat"
              className={selectCls()}
              value={cat}
              onChange={(e) => setCat(e.target.value)}
            >
              <option value="">{tr("ws24.calls.848")}</option>
              {(cats.data ?? [])
                .filter((c) => c.is_active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="it-prio">{tr("ws24.calls.695")}</Label>
            <select
              id="it-prio"
              className={selectCls()}
              value={prio}
              onChange={(e) => setPrio(e.target.value)}
            >
              {Object.entries(PRIO).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
        <AssigneePicker
          school={school}
          canAssign={assignable.some((b) => b.id === school)}
          who={who}
          onWho={setWho}
        />
      </fieldset>
      {!review && <DraftFiles school={school} files={files} setFiles={setFiles} />}
      {review ? (
        <div
          className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm"
          aria-label={tr("ws24.internaltick.986")}
        >
          <p className="font-semibold">{tr("ws24.internaltick.994")}</p>
          <p>
            {tr("ws24.internaltick.995")} <b>{schoolName ?? "—"}</b>
          </p>
          <p>
            {tr("ws24.internaltick.996")}{" "}
            <b>
              {contact.topic
                ? `${topicName(contact.topic)} — ${trv(contact.subtopic)}`
                : tr("ws24.internaltick.987")}
            </b>
          </p>
          <p>
            {tr("ws24.internaltick.997")} <b>{contact.contact_name || "—"}</b>{" "}
            {tr("ws24.internaltick.998")} <b dir="ltr">{contact.contact_phone || "—"}</b>
          </p>
          <p>
            {tr("ws24.internaltick.999")}{" "}
            <b>
              {who
                ? `${who.name} · ${ROLE_LABELS[who.role as Role] ?? who.role}`
                : tr("ws24.internaltick.988")}
            </b>
          </p>
          <p>
            {tr("ws24.internaltick.1000")}{" "}
            <b>
              {files.length
                ? files.map((f) => f.file.name).join(tr("ws24.panels.201"))
                : tr("ws24.permperson.470")}
            </b>
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button disabled={busy} onClick={submit}>
              {tr("ws24.internaltick.1001")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setReview(false)}>
              {tr("ws24.keys.27")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={uploading || failed} onClick={check}>
            {tr("ws24.internaltick.1002")}
          </Button>
          <Button variant="outline" onClick={onCancel}>
            {tr("ws24.keys.31")}
          </Button>
          {(uploading || failed) && (
            <span className="text-xs text-muted-foreground">
              {uploading ? tr("ws24.internaltick.989") : tr("ws24.internaltick.990")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
