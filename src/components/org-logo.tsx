import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/components/crud-page";
import { arabicError } from "@/lib/session";
import { tl } from "@/i18n";

/** Signed URL of the group's (organization's) logo — private bucket org-logos; read = org members. */
export function useOrgLogo(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["org-logo", orgId],
    enabled: !!orgId,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      if (!orgId) return null;
      const { data } = await supabase
        .from("organizations")
        .select("logo_path")
        .eq("id", orgId)
        .maybeSingle();
      const p = data?.logo_path as string | null;
      if (!p) return null;
      const { data: s } = await supabase.storage.from("org-logos").createSignedUrl(p, 3600);
      return s?.signedUrl ?? null;
    },
  });
}

/** The group logo as an image; the caller's fallback shows while it is missing or loading. */
export function OrgLogo({
  orgId,
  className,
  fallback,
}: {
  orgId: string | null | undefined;
  className?: string;
  fallback: React.ReactNode;
}) {
  const q = useOrgLogo(orgId);
  if (!q.data) return <>{fallback}</>;
  return (
    <img
      src={q.data}
      alt={tl("شعار المجموعة")}
      className={"object-contain bg-card " + (className ?? "")}
    />
  );
}

/** Click the square to upload / replace the group logo (org owner only; the server checks it again). */
export function OrgLogoPicker({ orgId, onDone }: { orgId: string; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  async function pick(f: File | undefined) {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type))
      return void toast.error(tl("الصيغة غير مدعومة"));
    if (f.size > 2 * 1024 * 1024) return void toast.error(tl("حجم الصورة كبير"));
    setBusy(true);
    const path = `${orgId}/${Date.now()}-${f.name.replace(/[^\w.-]/g, "_")}`;
    const up = await supabase.storage.from("org-logos").upload(path, f, { contentType: f.type });
    if (up.error) {
      setBusy(false);
      return void toast.error(arabicError(up.error));
    }
    const { error } = await db.rpc("org_set_logo" as never, { _org: orgId, _path: path } as never);
    setBusy(false);
    if (error) {
      void supabase.storage.from("org-logos").remove([path]);
      return void toast.error(arabicError(error));
    }
    toast.success(tl("حُدِّث شعار المجموعة"));
    onDone?.();
  }
  return (
    <label className="shrink-0 cursor-pointer" title={tl("رفع شعار المجموعة")}>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        disabled={busy}
        aria-label={tl("شعار المجموعة")}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <OrgLogo
        orgId={orgId}
        className="size-12 rounded-xl border"
        fallback={
          <span className="grid size-12 place-items-center rounded-xl border border-dashed text-[10px] text-muted-foreground">
            {busy ? tl("جارٍ الرفع…") : tl("شعار المجموعة")}
          </span>
        }
      />
    </label>
  );
}
