import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { supabase } from "@/integrations/supabase/client";
import { autoAccounts, provisionAccounts, type AutoResult } from "@/lib/accounts.functions";
import { normPhone } from "@/lib/people-import";
import { arabicError } from "@/lib/session";
import { useT, t, t as tt } from "@/i18n";

export const ACCOUNT_STATE: Record<string, string> = {
  get linked() {
    return t("w28.888");
  },
  get pending_phone() {
    return t("w28.889");
  },
  get pending_password() {
    return t("w28.890");
  },
  get none() {
    return t("w28.873");
  },
  get review() {
    return t("w28.891");
  },
  get missing_phone() {
    return t("w28.892");
  },
  get missing_id() {
    return t("w28.893");
  },
};

/** Stored «account ready» message state (acct_outbox.status) in plain words. */
export const MSG_STATE: Record<string, string> = {
  get queued() {
    return t("w28.894");
  },
  get sending() {
    return t("w28.894");
  },
  get waiting_template() {
    return t("w28.895");
  },
  get accepted() {
    return t("w28.896");
  },
  get failed() {
    return t("w28.897");
  },
  get unknown() {
    return t("w28.898");
  },
  get skipped() {
    return t("w28.899");
  },
};

const MSG: Record<string, string> = {
  get queued() {
    return t("w28.900");
  },
  get accepted() {
    return t("w28.901");
  },
  get waiting_template() {
    return t("w28.902");
  },
  get failed() {
    return t("w28.903");
  },
};

/** Plain-language summary of the automatic logins (student + guardians) and the WhatsApp message. */
export function autoSummary(r: AutoResult): string {
  const parts: string[] = [];
  if (r.student)
    parts.push(
      t("w28.904", {
        p0:
          r.student.state === "error"
            ? (r.student.msg ?? tt("w28.1042"))
            : (ACCOUNT_STATE[r.student.state] ?? r.student.state),
      }),
    );
  for (const g of r.guardians)
    parts.push(
      t("w28.905", {
        name: g.name,
        p1: g.state === "error" ? (g.msg ?? tt("w28.1042")) : (ACCOUNT_STATE[g.state] ?? g.state),
        p2: MSG[g.message] ? ` — ${MSG[g.message]}` : "",
      }),
    );
  return parts.join("\n");
}

/** Guardian login = mobile + WhatsApp code. Created with no access until the guardian confirms the mobile on first sign-in. */
export function CreateAccountButton({
  guardianId,
}: {
  guardianId: string;
  name?: string | undefined;
}) {
  const t = useT();
  const run = useServerFn(provisionAccounts);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const [r] = await run({
            data: { kind: "guardian", ids: [guardianId] },
          });
          if (r?.state === "error") toast.error(r.msg ?? t("w28.906"));
          else toast.success(ACCOUNT_STATE[r?.state ?? "none"]);
          qc.invalidateQueries();
        } catch (e) {
          toast.error(arabicError(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <KeyRound className="size-4" /> {t("w28.907")}
    </Button>
  );
}

/**
 * Student → guardian by name + national ID (mobile optional). Same ID or mobile in the school reuses the one guardian — never by name alone.
 * After saving, the student's and the guardian's logins are created automatically (autoAccounts); without a mobile the guardian
 * waits as «بيانات ناقصة» and gets the account + message as soon as the mobile is added.
 */
export function GuardianQuickAdd({
  studentId,
  onDone,
}: {
  studentId: string;
  studentName?: string | undefined;
  onDone: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const auto = useServerFn(autoAccounts);
  const [f, setF] = useState({ name: "", phone: "", nid: "", rel: "father" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function finish() {
    try {
      setResult(autoSummary(await auto({ data: { studentId } })));
    } catch (err) {
      setResult(t("w28.908", { p0: arabicError(err) }));
    }
    qc.invalidateQueries();
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return void toast.error(t("w28.909"));
    if (!/^[12]\d{9}$/.test(f.nid.replace(/\D/g, ""))) return void toast.error(t("w28.910"));
    const phone = f.phone.trim() ? normPhone(f.phone) : null;
    if (f.phone.trim() && !phone) return void toast.error(t("w28.911"));
    setBusy(true);
    try {
      const { error } = await supabase.rpc("upsert_student_guardian", {
        _student: studentId,
        _name: f.name,
        _phone: phone ?? "",
        _national_id: f.nid,
        _relationship: f.rel,
      });
      if (error) throw error;
      await finish();
    } catch (err) {
      toast.error(arabicError(err));
    } finally {
      setBusy(false);
    }
  }

  if (result)
    return (
      <div className="space-y-3">
        <p className="whitespace-pre-line rounded-lg bg-secondary p-3 text-sm">{result}</p>
        <Button onClick={onDone}>{t("w28.912")}</Button>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-xs text-muted-foreground">{t("w28.913")}</p>
      <div className="space-y-1.5">
        <Label htmlFor="gq-n">{t("w28.370")}</Label>
        <Input id="gq-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gq-i">{t("w28.914")}</Label>
        <Input
          id="gq-i"
          dir="ltr"
          inputMode="numeric"
          value={f.nid}
          onChange={(e) => setF({ ...f, nid: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gq-p">{t("w28.915")}</Label>
        <Input
          id="gq-p"
          dir="ltr"
          inputMode="tel"
          placeholder="05XXXXXXXX"
          value={f.phone}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gq-r">{t("w28.880")}</Label>
        <select
          id="gq-r"
          className={selectCls()}
          value={f.rel}
          onChange={(e) => setF({ ...f, rel: e.target.value })}
        >
          <option value="father">{t("w28.864")}</option>
          <option value="mother">{t("w28.865")}</option>
          <option value="brother">{t("w28.866")}</option>
          <option value="sister">{t("w28.867")}</option>
          <option value="other">{t("w28.291")}</option>
        </select>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {t("w28.916")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void finish().finally(() => setBusy(false));
          }}
        >
          {t("w28.917")}
        </Button>
      </div>
    </form>
  );
}
