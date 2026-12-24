import { useCallback, useSyncExternalStore } from "react";

// أساس المظهر للويب: افتراضي فاتح، «داكن» يفعّل صنف .dark على <html> فتسري رموز CSS الداكنة
// الموجودة في styles.css (.dark و .dark .school-workspace). نفس فكرة theme في تطبيق الجوال.
export type Theme = "light" | "dark";
export const DEFAULT_THEME: Theme = "light";
const KEY = "rikaz.theme";

let current: Theme = DEFAULT_THEME;
const listeners = new Set<() => void>();

export const getTheme = (): Theme => current;
export const isTheme = (v: unknown): v is Theme => v === "light" || v === "dark";

function applyTheme(t: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", t === "dark");
  document.documentElement.style.colorScheme = t;
}

function setThemeMemory(t: Theme) {
  if (t === current) return;
  current = t;
  applyTheme(t);
  listeners.forEach((f) => f());
}

export const subscribeTheme = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

/** يُنادى مرة عند الإقلاع: يقرأ التفضيل المحفوظ ويطبّق الصنف قبل أول رسم تفاعلي. */
export function initTheme(): Theme {
  let t: Theme = DEFAULT_THEME;
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (isTheme(v)) t = v;
  } catch {
    /* الفاتح افتراضيًا */
  }
  current = t;
  applyTheme(t);
  return t;
}

export function setTheme(t: Theme): void {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* يبقى في الذاكرة لهذه الجلسة */
  }
  setThemeMemory(t);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, getTheme, () => DEFAULT_THEME);
}

export function useToggleTheme() {
  const theme = useTheme();
  return useCallback(() => setTheme(theme === "dark" ? "light" : "dark"), [theme]);
}
