import { useEffect, useId, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { wafeqOAuthRedirectUri } from "@/lib/wafeq-oauth";

export function WafeqOAuthRedirectField() {
  const labelId = useId();
  const [redirectUri, setRedirectUri] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    setRedirectUri(wafeqOAuthRedirectUri(window.location.origin));
  }, []);

  async function copyRedirectUri() {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  }

  return (
    <div className="grid min-w-0 gap-1 text-sm sm:col-span-2">
      <span id={labelId}>رابط إعادة التوجيه OAuth – Redirect URI</span>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
        <Input
          aria-labelledby={labelId}
          readOnly
          dir="ltr"
          className="min-w-0 flex-1"
          value={redirectUri}
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button
          type="button"
          variant="outline"
          disabled={!redirectUri}
          onClick={() => void copyRedirectUri()}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "تم النسخ" : "نسخ الرابط"}
        </Button>
      </div>
      <p className="text-muted-foreground">
        انسخ هذا الرابط وأضفه إلى Redirect URIs في بوابة مطوري وافق
      </p>
      {copyFailed && (
        <p role="alert" className="text-destructive">
          تعذر النسخ؛ حدد الرابط وانسخه يدويًا.
        </p>
      )}
    </div>
  );
}
