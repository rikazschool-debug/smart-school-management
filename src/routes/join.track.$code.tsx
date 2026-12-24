import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormFields, missingRequired } from "@/components/events/form-render";
import { APP_STATUS, fmtDT, type Answers, type Field } from "@/components/events/shared";
import {
  PUBLIC_ERR,
  publicFiles,
  trackPublicApp,
  updatePublicApp,
} from "@/lib/events-public.functions";
import { trackUploader } from "@/components/events/upload";
import { PublicFiles } from "@/components/events/public-files";
import { JoinShell } from "@/components/events/join-shell";
import { useT } from "@/i18n";

export const Route = createFileRoute("/join/track/$code")({
  head: () => ({
    meta: [
      { title: "متابعة طلب التسجيل — ركاز" },
      {
        name: "description",
        content: "تابع حالة طلب تسجيلك في الدورة واستكمل البيانات المطلوبة.",
      },
      { property: "og:title", content: "متابعة طلب التسجيل — ركاز" },
      {
        property: "og:description",
        content: "صفحة خاصة بصاحب الطلب لمتابعة حالته.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: TrackPage,
});

type Track = {
  error?: string;
  ref: string;
  status: string;
  message: string | null;
  name: string;
  created_at: string;
  updated_at: string;
  rev: number;
  item: {
    title: string;
    school: string;
    status: string;
    cancel_reason: string | null;
    sessions: { starts_at: string; title: string | null }[];
  };
  can_update: boolean;
  can_withdraw: boolean;
  fields: Field[] | null;
  answers: Answers | null;
};

function TrackPage() {
  const tt = useT();
  const { code } = Route.useParams();
  const q = useQuery({
    queryKey: ["evt-track", code],
    queryFn: () => trackPublicApp({ data: { code } }) as Promise<Track>,
  });
  const [ans, setAns] = useState<Answers>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (q.data?.answers) setAns(q.data.answers);
  }, [q.data?.answers]);
  if (q.isLoading)
    return (
      <JoinShell>
        <p className="text-muted-foreground">{tt("w28.373")}</p>
      </JoinShell>
    );
  const t = q.data;
  if (!t || t.error)
    return (
      <JoinShell>
        <p className="text-destructive">
          {t?.error === "rate" ? PUBLIC_ERR["rate"] : tt("w28.2310")}
        </p>
      </JoinShell>
    );
  const [label] = APP_STATUS[t.status] ?? [t.status];

  async function act(action: "update" | "withdraw") {
    if (!t || busy) return;
    if (action === "update" && t.fields) {
      const m = missingRequired(t.fields, ans);
      if (m) {
        setErr(tt("w28.2311", { m }));
        return;
      }
    }
    if (action === "withdraw" && !sure) {
      setSure(true);
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const r = (await updatePublicApp({
        data: { code, rev: t.rev, action, answers: ans },
      })) as Record<string, unknown>;
      if (r["ok"]) {
        toast.success(action === "withdraw" ? tt("w28.2312") : tt("w28.2313"));
        await q.refetch();
        return;
      }
      setErr(String(r["message"] ?? PUBLIC_ERR[String(r["error"])] ?? PUBLIC_ERR["server"]));
    } catch {
      setErr(PUBLIC_ERR["server"]!);
    } finally {
      setBusy(false);
    }
  }

  return (
    <JoinShell>
      <p className="text-xs text-muted-foreground">{t.item.school}</p>
      <h1 className="mt-1 text-xl font-bold">{t.item.title}</h1>
      <div className="mt-4 rounded-xl border p-4">
        <p className="text-sm">
          {tt("w28.2314")} <b>{t.name}</b> {tt("w28.2315")} <b dir="ltr">{t.ref}</b>
        </p>
        <p className="mt-2 text-lg font-bold" data-status={t.status}>
          {tt("w28.2316")} {label}
        </p>
        {t.message && <p className="mt-1 whitespace-pre-wrap text-sm">{t.message}</p>}
        <p className="mt-2 text-xs text-muted-foreground">
          {tt("w28.2317")} {fmtDT(t.created_at)} {tt("w28.2318")} {fmtDT(t.updated_at)}
        </p>
        {t.item.status === "cancelled" && (
          <p className="mt-2 text-sm text-destructive">
            {tt("w28.2319")}
            {t.item.cancel_reason ? `: ${t.item.cancel_reason}` : ""}
          </p>
        )}
      </div>
      <PublicFiles
        title={tt("w28.2320")}
        load={() => publicFiles({ data: { code } })}
        qk={["evt-track-files", code, t.rev]}
      />
      {t.can_update && t.fields && (
        <form
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act("update");
          }}
        >
          <h2 className="font-bold">{tt("w28.2321")}</h2>
          <FormFields
            fields={t.fields}
            value={ans}
            onChange={setAns}
            disabled={busy}
            upload={trackUploader(code)}
          />
          <Button type="submit" disabled={busy}>
            {busy ? tt("w28.1530") : tt("w28.2322")}
          </Button>
        </form>
      )}
      {err && (
        <p role="alert" className="mt-3 rounded-lg bg-destructive/10 p-2 text-sm text-destructive">
          {err}
        </p>
      )}
      {t.can_withdraw && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            variant={sure ? "destructive" : "outline"}
            disabled={busy}
            onClick={() => void act("withdraw")}
          >
            {sure ? tt("w28.2323") : tt("w28.2324")}
          </Button>
          {sure && (
            <Button variant="ghost" onClick={() => setSure(false)}>
              {tt("w28.2325")}
            </Button>
          )}
        </div>
      )}
    </JoinShell>
  );
}
