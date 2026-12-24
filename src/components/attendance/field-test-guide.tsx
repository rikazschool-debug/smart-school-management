// In-app field test guide for real phones and barcode readers. Nothing is stored: the result is copied as text for the school's record.
import { useEffect, useState } from "react";
import { ClipboardCopy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { tr, useT, localeOf } from "@/i18n";
import { lazyT } from "@/i18n/ws27";

const STEPS = lazyT(
  () =>
    [
      { k: "camera", t: tr("w27.0345"), d: tr("w27.0346") },
      { k: "card", t: tr("w27.0347"), d: tr("w27.0348") },
      { k: "torch", t: tr("w27.0349"), d: tr("w27.0350") },
      { k: "multi", t: tr("w27.0351"), d: tr("w27.0352") },
      { k: "reader", t: tr("w27.0353"), d: tr("w27.0354") },
      { k: "leave", t: tr("w27.0355"), d: tr("w27.0356") },
    ] as const,
);
type Res = "" | "pass" | "fail" | "na";

export function FieldTestGuide({ schoolName }: { schoolName: string }) {
  useT();
  const [device, setDevice] = useState("");
  const [env, setEnv] = useState({ ua: "", bd: "…" });
  const [res, setRes] = useState<Record<string, Res>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    const BD = (
      window as unknown as {
        BarcodeDetector?: { getSupportedFormats: () => Promise<string[]> };
      }
    ).BarcodeDetector;
    const ua = navigator.userAgent;
    if (!BD) setEnv({ ua, bd: tr("w27.0357") });
    else
      void BD.getSupportedFormats()
        .then((f) =>
          setEnv({
            ua,
            bd: f.includes("code_128") ? tr("w27.0358") : tr("w27.0359"),
          }),
        )
        .catch(() => setEnv({ ua, bd: tr("w27.0360") }));
  }, []);
  const label = {
    pass: tr("w27.0361"),
    fail: tr("w27.0362"),
    na: tr("w27.0363"),
    "": "—",
  } as const;
  const copy = async () => {
    const lines = [
      tr("w27.0364", { p0: String(schoolName) }),
      tr("w27.0365", {
        p0: String(new Date().toLocaleString(localeOf(), { timeZone: "Asia/Riyadh" })),
      }),
      tr("w27.0366", { p0: String(device || "—") }),
      tr("w27.0367", { p0: String(env.ua) }),
      `BarcodeDetector: ${env.bd}`,
      "",
      ...STEPS.map(
        (s, i) =>
          `${i + 1}. ${s.t}: ${label[res[s.k] ?? ""]}${notes[s.k] ? ` — ${notes[s.k]}` : ""}`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success(tr("w27.0368"));
    } catch {
      toast.error(tr("w27.0369"));
    }
  };
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <div>
        <h2 className="font-bold">{tr("w27.0370")}</h2>
        <p className="text-sm text-muted-foreground">{tr("w27.0371")}</p>
      </div>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <label className="space-y-1">
          <span className="font-medium">{tr("w27.0372")}</span>
          <Input
            value={device}
            onChange={(e) => setDevice(e.target.value)}
            placeholder={tr("w27.0373")}
          />
        </label>
        <div className="space-y-1">
          <span className="font-medium">{tr("w27.0374")}</span>
          <p className="rounded-lg border bg-muted/40 p-2">{env.bd}</p>
        </div>
      </div>
      <ol className="space-y-3">
        {STEPS.map((s, i) => (
          <li key={s.k} className="rounded-xl border p-3 text-sm">
            <p className="font-semibold">
              {i + 1}. {s.t}
            </p>
            <p className="mt-1 text-muted-foreground">{s.d}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <select
                aria-label={tr("w27.0375", { p0: String(s.t) })}
                className={selectCls("w-44")}
                value={res[s.k] ?? ""}
                onChange={(e) => setRes({ ...res, [s.k]: e.target.value as Res })}
              >
                <option value="">{tr("w27.0376")}</option>
                <option value="pass">{tr("w27.0361")}</option>
                <option value="fail">{tr("w27.0362")}</option>
                <option value="na">{tr("w27.0363")}</option>
              </select>
              <Input
                className="min-w-48 flex-1"
                placeholder={tr("w27.0377")}
                value={notes[s.k] ?? ""}
                onChange={(e) => setNotes({ ...notes, [s.k]: e.target.value })}
              />
            </div>
          </li>
        ))}
      </ol>
      <Button onClick={copy}>
        <ClipboardCopy className="size-4" />
        {tr("w27.0378")}
      </Button>
    </section>
  );
}
