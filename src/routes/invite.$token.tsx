import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { arabicError } from "@/lib/session";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { useT, t } from "@/i18n";

export const Route = createFileRoute("/invite/$token")({
  head: () => ({
    meta: [
      { title: "قبول دعوة — ركاز" },
      {
        name: "description",
        content: "قبول دعوة الانضمام إلى مدرسة على منصة ركاز.",
      },
      { property: "og:title", content: "قبول دعوة — ركاز" },
      {
        property: "og:description",
        content: "قبول دعوة الانضمام إلى مدرسة على منصة ركاز.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InvitePage,
});

type Preview = {
  school_name: string | null;
  role: Role | null;
  email_hint: string | null;
  status: string;
  email_matches: boolean;
  email_confirmed: boolean;
};

const STATUS_MSG: Record<string, string> = {
  get not_found() {
    return t("w28.2260");
  },
  get accepted() {
    return t("w28.2261");
  },
  get revoked() {
    return t("w28.2262");
  },
  get expired() {
    return t("w28.2263");
  },
};

function InvitePage() {
  const t = useT();
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<"loading" | "signedout" | "ready">("loading");
  const [p, setP] = useState<Preview | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = /^[0-9a-f-]{36}$/i.test(token);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return setState("signedout");
      setEmail(data.user.email ?? "");
      if (!valid) {
        setP({
          school_name: null,
          role: null,
          email_hint: null,
          status: "not_found",
          email_matches: false,
          email_confirmed: false,
        });
        return setState("ready");
      }
      const { data: rows, error } = await supabase.rpc("invitation_preview", {
        _token: token,
      });
      if (error) toast.error(arabicError(error));
      setP((rows?.[0] as Preview) ?? null);
      setState("ready");
    })();
  }, [token, valid]);

  async function accept() {
    setBusy(true);
    const { error } = await supabase.rpc("accept_invitation", {
      _token: token,
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(t("w28.2264"));
    localStorage.removeItem("rikaz.activeContext");
    navigate({ to: "/app" });
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <div className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-6 text-center">
        <h1 className="text-2xl font-bold">{t("w28.2265")}</h1>
        {state === "loading" && <p className="text-muted-foreground">{t("w28.2266")}</p>}
        {state === "signedout" && (
          <>
            <p className="text-muted-foreground">{t("w28.2267")}</p>
            <div className="flex justify-center gap-2">
              <Button asChild>
                <Link to="/auth" search={{ invite: token }}>
                  {t("w28.1546")}
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/auth" search={{ invite: token, mode: "signup" }}>
                  {t("w28.1545")}
                </Link>
              </Button>
            </div>
          </>
        )}
        {state === "ready" &&
          p &&
          (p.status !== "pending" ? (
            <p className="text-destructive">{STATUS_MSG[p.status]}</p>
          ) : (
            <>
              <p>
                {t("w28.2268")} <b>{p.school_name}</b> {t("w28.2269")}{" "}
                <b>{p.role ? ROLE_LABELS[p.role] : ""}</b>.
              </p>
              <p className="text-sm text-muted-foreground">
                {t("w28.2270")} <span dir="ltr">{p.email_hint}</span>
              </p>
              {!p.email_matches ? (
                <p className="text-destructive">
                  {t("w28.2271")} <span dir="ltr">{email}</span>
                  {t("w28.2272")}
                </p>
              ) : !p.email_confirmed ? (
                <p className="text-destructive">{t("w28.2273")}</p>
              ) : (
                <Button onClick={accept} disabled={busy}>
                  {t("w28.193")}
                </Button>
              )}
              {!p.email_matches && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    await supabase.auth.signOut();
                    setState("signedout");
                  }}
                >
                  {t("w28.2274")}
                </Button>
              )}
            </>
          ))}
      </div>
    </main>
  );
}
