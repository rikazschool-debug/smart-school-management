import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, CalendarDays, ListChecks, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ask } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import {
  ACT_TYPES,
  consentOpen,
  familyNoteIssues,
  GOAL_STATUS,
  GT_DOMAINS,
  NOTE_STATUS,
  PART_LABELS,
  PLAN_STATUS,
  PROG_STATUS,
  WORK_KIND,
  WORK_LEVEL,
  type FamilyFile,
} from "./model";
import { useT } from "@/i18n";
import { arrow } from "@/i18n/ws25-fmt";

const L = <K extends keyof typeof PART_LABELS>(k: K, v: string) =>
  (PART_LABELS[k] as Record<string, string>)[v] ?? v;

/** Student / verified guardian view of one child's gifted care (gt_family checks the link on the server; no measures, internal notes or other students). */
export function FamilyGifted({ studentId }: { studentId: string }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["gt-family", studentId],
    queryFn: async () => {
      const r = await db.rpc("gt_family", { _student: studentId });
      if (r.error) throw r.error;
      return r.data as FamilyFile;
    },
    retry: false,
  });
  const [kind, setKind] = useState("note");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const guardian = d.viewer === "guardian";
  const empty = !d.domains.length && !d.plans.length && !d.programs.length && !d.works.length;
  async function consent(pid: string, dec: "granted" | "refused" | "ack") {
    if (
      dec !== "ack" &&
      !(await ask(dec === "granted" ? t("ws25.gift.family.1") : t("ws25.gift.family.2")))
    )
      return;
    const r = await db.rpc("gt_consent", {
      _program: pid,
      _student: studentId,
      _decision: dec,
    });
    if (r.error) toast.error(arabicError(r.error));
    else {
      toast.success(dec === "ack" ? t("ws25.gift.family.3") : t("ws25.gift.family.4"));
      await q.refetch();
    }
  }
  const issues = familyNoteIssues(kind, body, url);
  async function send() {
    setTried(true);
    if (issues.length) return;
    setBusy(true);
    const r = await db.rpc("gt_family_note", {
      _student: studentId,
      _kind: kind,
      _body: body,
      _url: url,
    });
    setBusy(false);
    if (r.error) toast.error(arabicError(r.error));
    else {
      toast.success(t("ws25.gift.family.5"));
      setBody("");
      setUrl("");
      setTried(false);
      await q.refetch();
    }
  }
  if (empty && !d.notes.length)
    return <EmptyState title={t("ws25.gift.family.6")} hint={t("ws25.gift.family.7")} />;
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">
        {t("ws25.gift.family.8")}
      </p>
      {!!d.domains.length && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Sparkles className="size-4 text-primary" />
          {t("ws25.gift.family.9")}{" "}
          {d.domains.map((x) => (
            <span key={x} className="rounded-full bg-primary/10 px-3 py-1 text-primary">
              {GT_DOMAINS[x] ?? x}
            </span>
          ))}
        </div>
      )}
      <section className="space-y-2">
        <h3 className="flex items-center gap-2 font-bold">
          <ListChecks className="size-4" />
          {t("ws25.gift.family.10")}
        </h3>
        {!d.plans.length ? (
          <p className="text-sm text-muted-foreground">{t("ws25.gift.family.11")}</p>
        ) : (
          d.plans.map((p) => (
            <div key={p.id} className="space-y-2 rounded-xl border bg-card p-4">
              <p className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold">{p.title}</span>
                <span className="text-xs text-muted-foreground">
                  {PLAN_STATUS[p.status]} · {p.start_date ?? ""} {arrow()} {p.end_date ?? ""}
                </span>
              </p>
              <ol className="list-inside list-decimal space-y-1 text-sm">
                {p.goals.map((g, i) => (
                  <li key={i}>
                    {g.text}{" "}
                    <span className="text-xs text-muted-foreground">
                      · {GOAL_STATUS[g.status] ?? g.status}
                      {g.due ? t("ws25.gift.family.12", { due: g.due }) : ""}
                    </span>
                  </li>
                ))}
              </ol>
              {!!p.activities.length && (
                <ul className="flex flex-wrap gap-2 text-xs">
                  {p.activities.map((a, i) => (
                    <li
                      key={i}
                      className={`rounded-full border px-2.5 py-1 ${a.done ? "border-primary/40 text-primary" : ""}`}
                    >
                      {ACT_TYPES[a.type] ?? ""}: {a.title}
                      {a.done ? " ✓" : ""}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">{t("ws25.gift.family.13")}</p>
              {p.close_result && (
                <p className="rounded-lg bg-muted/40 p-2 text-sm">
                  {t("ws25.gift.family.14")} {p.close_result}
                </p>
              )}
            </div>
          ))
        )}
      </section>
      <section className="space-y-2">
        <h3 className="flex items-center gap-2 font-bold">
          <CalendarDays className="size-4" />
          {t("ws25.gift.family.15")}
        </h3>
        {!d.programs.length ? (
          <p className="text-sm text-muted-foreground">{t("ws25.gift.family.16")}</p>
        ) : (
          d.programs.map((p) => (
            <div key={p.id} className="space-y-2 rounded-xl border bg-card p-4 text-sm">
              <p className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold">
                  {p.title}
                  {p.kind === "external" && p.organizer ? ` · ${p.organizer}` : ""}
                </span>
                <span className="text-xs text-muted-foreground">
                  {PROG_STATUS[p.status]} {t("ws25.gift.family.17")} {p.starts_on}
                  {p.apply_by ? t("ws25.gift.family.18", { apply_by: p.apply_by }) : ""}
                </span>
              </p>
              <p className="text-xs">
                {t("ws25.gift.family.19")} {L("reg", p.reg)} {t("ws25.gift.family.20")}{" "}
                {L("att", p.att)} {t("ws25.gift.family.21")} {L("done", p.done)}
                {p.needs_consent ? t("ws25.gift.family.22", { p0: L("consent", p.consent) }) : ""}
              </p>
              {p.kind === "external" && p.source_url && (
                <p className="text-xs text-muted-foreground">
                  {t("ws25.gift.family.23")}{" "}
                  <a
                    className="text-primary underline"
                    href={p.source_url}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    {t("ws25.gift.family.24")}
                  </a>
                  {p.verified_on ? t("ws25.gift.family.25", { verified_on: p.verified_on }) : ""}{" "}
                  {t("ws25.gift.family.26")}
                </p>
              )}
              {guardian && (
                <div className="flex flex-wrap gap-2">
                  {consentOpen(p) && (
                    <>
                      <Button size="sm" onClick={() => void consent(p.id, "granted")}>
                        {t("ws25.gift.family.27")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void consent(p.id, "refused")}
                      >
                        {t("ws25.gift.family.28")}
                      </Button>
                    </>
                  )}
                  {p.status === "open" &&
                    (p.ack_at ? (
                      <span className="text-xs text-muted-foreground">
                        {t("ws25.gift.family.29")} {p.ack_at.slice(0, 10)}
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => void consent(p.id, "ack")}>
                        {t("ws25.gift.family.30")}
                      </Button>
                    ))}
                </div>
              )}
            </div>
          ))
        )}
      </section>
      <section className="space-y-2">
        <h3 className="flex items-center gap-2 font-bold">
          <Award className="size-4" />
          {t("ws25.gift.family.31")}
        </h3>
        {!d.works.length ? (
          <p className="text-sm text-muted-foreground">{t("ws25.gift.family.32")}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {d.works.map((w) => (
              <li key={w.id} className="rounded-xl border bg-card p-3 text-sm">
                <p className="font-semibold">{w.title}</p>
                <p className="text-xs text-muted-foreground">
                  {WORK_KIND[w.kind]}
                  {w.event_name ? ` · ${w.event_name}` : ""}
                  {w.event_date ? ` · ${w.event_date}` : ""}
                  {w.level ? ` · ${WORK_LEVEL[w.level]}` : ""}
                  {w.group ? t("ws25.gift.family.33") : ""}
                </p>
                {w.result && <p className="mt-1">{w.result}</p>}
                {w.role && (
                  <p className="text-xs">
                    {t("ws25.gift.family.34")} {w.role}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h3 className="flex items-center gap-2 font-bold">
          <Send className="size-4" />
          {t("ws25.gift.family.35")}
        </h3>
        {d.can_send ? (
          <>
            <p className="text-xs text-muted-foreground">{t("ws25.gift.family.36")}</p>
            <select
              aria-label={t("ws25.gift.family.37")}
              className={selectCls()}
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="note">{t("ws25.gift.family.38")}</option>
              <option value="evidence">{t("ws25.gift.family.39")}</option>
            </select>
            <Textarea
              aria-label={t("ws25.gift.family.40")}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={t("ws25.gift.family.41")}
            />
            <Input
              aria-label={t("ws25.gift.family.42")}
              dir="ltr"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
            />
            {tried &&
              issues.map((i) => (
                <p key={i} className="text-xs text-destructive">
                  {i}
                </p>
              ))}
            <Button disabled={busy} onClick={() => void send()}>
              {busy ? t("ws25.gift.family.43") : t("ws25.gift.family.44")}
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t("ws25.gift.family.45")}</p>
        )}
        {!!d.notes.length && (
          <ul className="divide-y pt-2">
            {d.notes.map((n) => (
              <li key={n.id} className="py-2 text-sm">
                <p className="text-xs text-muted-foreground">
                  {n.at.slice(0, 10)} ·{" "}
                  {n.by_role === "student" ? t("ws25.gift.family.46") : t("ws25.gift.family.47")} ·{" "}
                  {NOTE_STATUS[n.status]}
                </p>
                <p className="whitespace-pre-wrap">{n.body}</p>
                {n.review_note && (
                  <p className="text-xs text-muted-foreground">
                    {t("ws25.gift.family.48")} {n.review_note}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
