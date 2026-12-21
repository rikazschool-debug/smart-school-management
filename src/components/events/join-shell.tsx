import { RikazLogo } from "@/components/logo";
import { useT } from "@/i18n";

export function JoinShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <div dir="rtl" className="min-h-screen bg-background px-4 py-8">
      <main className="relative mx-auto max-w-2xl rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <p className="mb-4 flex items-center gap-2 font-display text-lg text-primary">
          <RikazLogo className="size-8" /> {t("w28.1542")}
        </p>
        {children}
      </main>
    </div>
  );
}
