import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setLanguage, useLang, useT } from "@/i18n";
import { useTheme, useToggleTheme } from "@/theme";

/** مفتاحا المظهر واللغة: يستعمل في ترويسة التطبيق وصفحة الدخول. */
export function PrefToggles({ outline = false }: { outline?: boolean }) {
  const t = useT();
  const theme = useTheme();
  const toggleTheme = useToggleTheme();
  const lang = useLang();
  const v = outline ? ("outline" as const) : ("ghost" as const);
  return (
    <div className="flex items-center gap-1">
      <Button
        variant={v}
        size="icon"
        onClick={toggleTheme}
        aria-label={t(theme === "dark" ? "prefs.toLight" : "prefs.toDark")}
        title={t(theme === "dark" ? "prefs.toLight" : "prefs.toDark")}
      >
        {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
      </Button>
      <Button
        variant={v}
        size={outline ? "sm" : "icon"}
        onClick={() => setLanguage(lang === "ar" ? "en" : "ar")}
        aria-label={t(lang === "ar" ? "prefs.toEnglish" : "prefs.toArabic")}
        title={t(lang === "ar" ? "prefs.toEnglish" : "prefs.toArabic")}
      >
        <span className="text-xs font-bold" dir="ltr">
          {lang === "ar" ? "EN" : "AR"}
        </span>
      </Button>
    </div>
  );
}
