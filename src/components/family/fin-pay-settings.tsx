import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { LoadingState, Section } from "@/components/states";
import { arabicError } from "@/lib/session";
import { useT, t } from "@/i18n";

type Bank = { bank: string; holder: string; iban: string };
type PayLink = { label: string; url: string };
const ERR: Record<string, string> = {
  get invalid_iban() {
    return t("w28.731");
  },
  get invalid_url() {
    return t("w28.732");
  },
  get bank_required() {
    return t("w28.733");
  },
  get label_required() {
    return t("w28.734");
  },
  get not_allowed() {
    return t("w28.735");
  },
};
const msg = (e: unknown) => {
  const m = String((e as Error)?.message ?? "");
  const k = Object.keys(ERR).find((x) => m.includes(x));
  return k ? ERR[k]! : arabicError(e);
};

/** Branch bank accounts & payment links (owner only; fin_pay_save validates and logs). Shown to guardians per child's school. */
export function FinPaySettings({ orgId }: { orgId: string }) {
  const t = useT();
  const schools = useQuery({
    queryKey: ["org-schools", orgId],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id, name")
        .eq("org_id", orgId)
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as Row[];
    },
  });
  const [school, setSchool] = useState("");
  useEffect(() => {
    if (!school && schools.data?.[0]) setSchool(schools.data[0]["id"]);
  }, [schools.data, school]);
  return (
    <Section title={t("w28.736")} desc={t("w28.737")}>
      {schools.isLoading ? (
        <LoadingState rows={2} />
      ) : (
        <div className="space-y-4 rounded-2xl border bg-card p-5">
          <div className="space-y-1">
            <Label htmlFor="fp-school">{t("w28.307")}</Label>
            <select
              id="fp-school"
              className={selectCls("w-full max-w-sm")}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            >
              {schools.data?.map((s) => (
                <option key={s["id"]} value={s["id"]}>
                  {s["name"]}
                </option>
              ))}
            </select>
          </div>
          {school && <Editor key={school} school={school} />}
        </div>
      )}
    </Section>
  );
}

function Editor({ school }: { school: string }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["fin-pay", school],
    queryFn: async () => {
      const { data, error } = await db.rpc("fin_pay_get", { _school: school });
      if (error) throw error;
      return data as {
        banks: Bank[];
        links: PayLink[];
        note: string | null;
        updated_at: string | null;
      };
    },
  });
  const [banks, setBanks] = useState<Bank[]>([]);
  const [links, setLinks] = useState<PayLink[]>([]);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (q.data) {
      setBanks(q.data.banks);
      setLinks(q.data.links);
      setNote(q.data.note ?? "");
    }
  }, [q.data]);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("fin_pay_save", {
        _school: school,
        _p: { banks, links, note },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("w28.738"));
      qc.invalidateQueries({ queryKey: ["fin-pay", school] });
    },
    onError: (e) => toast.error(msg(e)),
  });
  if (q.isLoading) return <LoadingState rows={2} />;
  const setB = (i: number, k: keyof Bank, v: string) =>
    setBanks((b) => b.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const setL = (i: number, k: keyof PayLink, v: string) =>
    setLinks((b) => b.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="font-semibold">{t("w28.739")}</p>
        {banks.map((b, i) => (
          <div key={i} className="grid gap-2 md:grid-cols-[1fr_1fr_1.4fr_auto]">
            <Input
              aria-label={t("w28.740")}
              placeholder={t("w28.740")}
              value={b.bank}
              onChange={(e) => setB(i, "bank", e.target.value)}
            />
            <Input
              aria-label={t("w28.741")}
              placeholder={t("w28.741")}
              value={b.holder}
              onChange={(e) => setB(i, "holder", e.target.value)}
            />
            <Input
              aria-label={t("w28.742")}
              placeholder="SA…"
              dir="ltr"
              value={b.iban}
              onChange={(e) => setB(i, "iban", e.target.value)}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("w28.743")}
              onClick={() => setBanks((x) => x.filter((_, j) => j !== i))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        {banks.length < 5 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setBanks((x) => [...x, { bank: "", holder: "", iban: "" }])}
          >
            <Plus className="size-4" />
            {t("w28.744")}
          </Button>
        )}
      </div>
      <div className="space-y-2">
        <p className="font-semibold">{t("w28.745")}</p>
        {links.map((l, i) => (
          <div key={i} className="grid gap-2 md:grid-cols-[1fr_2fr_auto]">
            <Input
              aria-label={t("w28.746")}
              placeholder={t("w28.747")}
              value={l.label}
              onChange={(e) => setL(i, "label", e.target.value)}
            />
            <Input
              aria-label={t("w28.748")}
              placeholder="https://"
              dir="ltr"
              value={l.url}
              onChange={(e) => setL(i, "url", e.target.value)}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("w28.749")}
              onClick={() => setLinks((x) => x.filter((_, j) => j !== i))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        {links.length < 5 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLinks((x) => [...x, { label: "", url: "" }])}
          >
            <Plus className="size-4" />
            {t("w28.750")}
          </Button>
        )}
      </div>
      <div className="space-y-1">
        <Label htmlFor="fp-note">{t("w28.751")}</Label>
        <Textarea
          id="fp-note"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>
        {save.isPending ? t("w28.54") : t("w28.752")}
      </Button>
    </div>
  );
}
