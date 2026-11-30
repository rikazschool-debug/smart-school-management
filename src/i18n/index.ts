import { useCallback, useSyncExternalStore } from "react";
import "./dict";
import { DEFAULT_LANG, getLang, isLang, isRtlLang, setLangMemory, subscribeLang, translate, type Lang, type Params } from "./core";

export * from "./core";

const KEY = "rikaz.lang";

/** يُنادى مرة عند الإقلاع قبل رسم الواجهة: يقرأ التفضيل المحفوظ ويضبط اتجاه المستند. */
export function initLanguage(): Lang {
  let l: Lang = DEFAULT_LANG;
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (isLang(v)) l = v;
  } catch { /* العربية افتراضيًا */ }
  setLangMemory(l);
  applyDirection(l);
  return l;
}

/** يضبط RTL/LTR على عنصر <html>. يسري فورًا في المتصفح بلا إعادة تحميل. */
export function applyDirection(l: Lang): void {
  if (typeof document === "undefined") return;
  const rtl = isRtlLang(l);
  document.documentElement.dir = rtl ? "rtl" : "ltr";
  document.documentElement.lang = l;
}

/** يحفظ التفضيل ويغيّر اللغة فورًا. */
export function setLanguage(l: Lang): void {
  try { localStorage.setItem(KEY, l); } catch { /* يبقى في الذاكرة لهذه الجلسة */ }
  setLangMemory(l);
  applyDirection(l);
}

export function useLang(): Lang { return useSyncExternalStore(subscribeLang, getLang, () => DEFAULT_LANG); }

/** const t = useT(); t("auth.welcome"). يعيد الرسم عند تغيّر اللغة. */
export function useT() {
  const lang = useLang();
  return useCallback((key: string, params?: Params) => translate(key, params, lang), [lang]);
}

/** t بلا hook للاستعمال خارج المكوّنات (ثوابت داخل دوال، رسائل). لا يعيد الرسم وحده. */
export const t = (key: string, params?: Params) => translate(key, params);
/** اسم بديل مطابق لتطبيق الجوال. */
export const tr = t;
