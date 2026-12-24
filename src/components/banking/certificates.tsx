import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { bankCsrGenerate, bankCertificateInstall } from "@/lib/banking/connections.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { db } from "@/components/crud-page";
import { bankError } from "./labels";

type Pending = {
  id: string;
  purpose: "mtls" | "signing";
  csr: string;
  installed_at: string | null;
  cancelled_at: string | null;
};
export function Certificates({
  connectionId,
  refresh,
  secrets = [],
}: {
  connectionId: string;
  refresh: () => void;
  secrets?: {
    kind: string;
    metadata?: { not_after?: string; fingerprint?: string };
  }[];
}) {
  const list = useQuery({
    queryKey: ["banking", "csr", connectionId],
    queryFn: async () => {
      const r = await db.rpc("bank_certificate_requests_list", {
        _conn: connectionId,
      });
      if (r.error) throw r.error;
      return r.data as Pending[];
    },
  });
  const generate = useServerFn(bankCsrGenerate),
    install = useServerFn(bankCertificateInstall);
  const [purpose, setPurpose] = useState<"mtls" | "signing">("mtls"),
    [bits, setBits] = useState<2048 | 3072 | 4096>(3072);
  const [subject, setSubject] = useState({
    commonName: "",
    organization: "",
    organizationalUnit: "",
    country: "SA",
    city: "",
    state: "",
  });
  const [cert, setCert] = useState(""),
    [key, setKey] = useState(""),
    [manual, setManual] = useState(false),
    [busy, setBusy] = useState(false);
  const pending = list.data?.find(
    (x) => x.purpose === purpose && !x.installed_at && !x.cancelled_at,
  );
  const error = (e: unknown) =>
    toast.error(e instanceof Error && /[\u0600-\u06ff]/.test(e.message) ? e.message : bankError(e));
  const changed = () => {
    setCert("");
    setKey("");
    refresh();
    void list.refetch();
  };
  return (
    <section className="space-y-3 rounded-xl border p-3" data-testid="bank-certificates">
      <h3 className="font-semibold">إنشاء CSR وتجديد الشهادات</h3>
      {secrets
        .filter((s) => s.kind === "certificate" || s.kind === "signing_certificate")
        .map((s) => (
          <p
            key={s.kind}
            className={
              s.metadata?.not_after &&
              Date.parse(s.metadata.not_after) - Date.now() <= 30 * 86400000
                ? "text-sm text-destructive"
                : "text-xs text-muted-foreground"
            }
          >
            {s.kind === "certificate" ? "TLS" : "RSA"}: تنتهي{" "}
            {s.metadata?.not_after?.slice(0, 10) ?? "غير مسجّل"} — البصمة{" "}
            <span dir="ltr">{s.metadata?.fingerprint ?? "—"}</span>
          </p>
        ))}
      <p className="text-xs text-muted-foreground">
        المفتاح يُنشأ على الخادم ويُحفظ مشفرًا ولا يُنزّل. التجديد يحتفظ بالزوج العامل حتى رفع شهادة
        مطابقة وتثبيتها؛ التثبيت يوقف الاتصال لإعادة الاختبار. تجديد شهادة البنك يتطلب إرجاع شهادة
        جديدة منه، ولا يُفترض تجديدها تلقائيًا.
      </p>
      <Label htmlFor="csr-purpose">الغرض</Label>
      <select
        id="csr-purpose"
        className={selectCls("w-full")}
        value={purpose}
        onChange={(e) => {
          setPurpose(e.target.value as "mtls" | "signing");
          setCert("");
          setKey("");
        }}
      >
        <option value="mtls">شهادة عميل TLS</option>
        <option value="signing">شهادة توقيع رسائل RSA</option>
      </select>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ["commonName", "CN — اسم الشهادة المعتمد"],
            ["organization", "O — الاسم القانوني للمؤسسة"],
            ["organizationalUnit", "OU — الإدارة"],
            ["country", "C — رمز الدولة"],
            ["city", "L — المدينة"],
            ["state", "ST — المنطقة"],
          ] as const
        ).map(([k, label]) => (
          <div key={k}>
            <Label htmlFor={`csr-${k}`}>{label}</Label>
            <Input
              id={`csr-${k}`}
              value={subject[k]}
              onChange={(e) => setSubject({ ...subject, [k]: e.target.value })}
            />
          </div>
        ))}
      </div>
      <Label htmlFor="csr-bits">حجم RSA وفق متطلبات البنك</Label>
      <select
        id="csr-bits"
        className={selectCls()}
        value={bits}
        onChange={(e) => setBits(Number(e.target.value) as typeof bits)}
      >
        {[2048, 3072, 4096].map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      <Button
        size="sm"
        disabled={busy || !subject.commonName || !subject.organization || !subject.city}
        onClick={async () => {
          if (
            pending &&
            !(await ask(
              "استبدال طلب CSR المعلق؟ سيُحذف مفتاح الطلب المعلق فقط، وتبقى الشهادة العاملة كما هي.",
            ))
          )
            return;
          setBusy(true);
          try {
            await generate({
              data: { connection_id: connectionId, purpose, bits, subject },
            });
            changed();
            toast.success("أُنشئ CSR وحُفظ المفتاح داخل الخادم");
          } catch (e) {
            error(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        إنشاء CSR
      </Button>
      {list.error && (
        <p className="text-sm text-destructive">تعذرت قراءة طلبات الشهادة؛ أعد فتح النافذة.</p>
      )}
      {pending && (
        <div className="space-y-2">
          <Label>CSR العام الذي يُرسل للبنك</Label>
          <Textarea dir="ltr" readOnly rows={4} value={pending.csr} />
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([pending.csr], { type: "application/pkcs10" }),
              );
              const a = document.createElement("a");
              a.href = url;
              a.download = `rikaz-${purpose}.csr`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            تنزيل CSR العام
          </Button>
        </div>
      )}
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          checked={manual}
          onChange={(e) => {
            setManual(e.target.checked);
            setKey("");
          }}
        />
        استيراد شهادة ومفتاح موجودين بدل CSR
      </label>
      <Label htmlFor="csr-certificate">الشهادة التي أعادها البنك (PEM، ويمكن إرفاق سلسلتها)</Label>
      <Textarea
        id="csr-certificate"
        dir="ltr"
        rows={3}
        value={cert}
        onChange={(e) => setCert(e.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
      <Input
        type="file"
        aria-label="رفع شهادة البنك"
        accept=".pem,.crt,.cer"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f && f.size <= 20000) setCert(await f.text());
          else if (f) toast.error("الشهادة أكبر من الحد المسموح");
          e.target.value = "";
        }}
      />
      {manual && (
        <>
          <Label htmlFor="csr-import-key">المفتاح الخاص — ينتقل إلى مخزن الأسرار فقط</Label>
          <Textarea
            id="csr-import-key"
            dir="ltr"
            rows={3}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </>
      )}
      <Button
        disabled={busy || !cert.trim() || (manual ? !key.trim() : !pending)}
        onClick={async () => {
          if (
            !(await ask(
              "تثبيت الزوج الجديد وإيقاف الاتصال لإعادة الاختبار؟ لا تُبطل الشهادة لدى البنك حتى اعتماد الجديدة.",
            ))
          )
            return;
          setBusy(true);
          try {
            await install({
              data: {
                connection_id: connectionId,
                purpose,
                request_id: manual ? null : pending!.id,
                certificate: cert,
                ...(manual ? { private_key: key } : {}),
              },
            });
            changed();
            toast.success("ثُبّتت الشهادة المطابقة؛ أعد اختبار الاتصال قبل التفعيل");
          } catch (e) {
            error(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        التحقق وتثبيت الشهادة
      </Button>
    </section>
  );
}
