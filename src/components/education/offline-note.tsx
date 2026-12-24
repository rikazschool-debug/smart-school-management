import { WifiOff } from "lucide-react";
import { useOnline } from "@/hooks/use-online";
import { useT } from "@/i18n";

/** Shown in plan forms while the device is offline: nothing is saved until the connection returns. */
export function OfflineNote() {
  const t = useT();
  const on = useOnline();
  if (on) return null;
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
    >
      <WifiOff className="size-4 shrink-0" />
      {t("ws25.edu.offline_note.1")}
    </p>
  );
}
