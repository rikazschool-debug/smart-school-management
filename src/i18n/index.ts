import { useCallback, useSyncExternalStore } from "react";
import "./dict";
import {
  DEFAULT_LANG,
  getLang,
  isLang,
  isRtlLang,
  setLangMemory,
  subscribeLang,
  translate,
  type Lang,
  type Params,
} from "./core";

export * from "./core";

const KEY = "rikaz.lang";

/** يُنادى مرة عند الإقلاع قبل رسم الواجهة: يقرأ التفضيل المحفوظ ويضبط اتجاه المستند. */
export function initLanguage(): Lang {
  let l: Lang = DEFAULT_LANG;
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (isLang(v)) l = v;
  } catch {
    /* العربية افتراضيًا */
  }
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
  syncHardcodedDir(rtl);
}

let dirObserver: MutationObserver | null = null;
/** Many components hardcode dir="rtl" (dialogs, sheets, popovers). In English they must follow the document, so
 *  flip them to ltr as they mount. Elements that must stay RTL can carry data-keep-dir. */
function syncHardcodedDir(rtl: boolean): void {
  dirObserver?.disconnect();
  dirObserver = null;
  if (rtl) {
    document.querySelectorAll('[dir="ltr"][data-was-rtl]').forEach((e) => {
      e.setAttribute("dir", "rtl");
      e.removeAttribute("data-was-rtl");
    });
    return;
  }
  const run = (root: ParentNode) =>
    root.querySelectorAll('[dir="rtl"]:not([data-keep-dir])').forEach((e) => {
      e.setAttribute("data-was-rtl", "");
      e.setAttribute("dir", "ltr");
    });
  run(document.body ?? document);
  dirObserver = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "attributes") {
        const e = m.target as Element;
        if (e.getAttribute("dir") === "rtl" && !e.hasAttribute("data-keep-dir")) {
          e.setAttribute("data-was-rtl", "");
          e.setAttribute("dir", "ltr");
        }
      } else
        m.addedNodes.forEach((n) => {
          if (n instanceof Element) {
            if (n.getAttribute("dir") === "rtl" && !n.hasAttribute("data-keep-dir")) {
              n.setAttribute("data-was-rtl", "");
              n.setAttribute("dir", "ltr");
            }
            run(n);
          }
        });
    }
  });
  dirObserver.observe(document.body ?? document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["dir"],
  });
}

/** يحفظ التفضيل ويغيّر اللغة فورًا. */
export function setLanguage(l: Lang): void {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* يبقى في الذاكرة لهذه الجلسة */
  }
  setLangMemory(l);
  applyDirection(l);
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, () => DEFAULT_LANG);
}

/** const t = useT(); t("auth.welcome"). يعيد الرسم عند تغيّر اللغة. */
export function useT() {
  const lang = useLang();
  return useCallback((key: string, params?: Params) => translate(key, params, lang), [lang]);
}

/** t بلا hook للاستعمال خارج المكوّنات (ثوابت داخل دوال، رسائل). لا يعيد الرسم وحده. */
export const t = (key: string, params?: Params) => translate(key, params);
/** اسم بديل مطابق لتطبيق الجوال. */
export const tr = t;

/** Literal-key translate: pass the Arabic source string; English comes from the dictionary, Arabic stays as is. Safe where `t` is shadowed. */
export const tl = (s: string) => translate(s);
/** Wraps a record of Arabic labels so reads are translated at access time (the app remounts on language change). */
export function trLabels<T extends object>(o: T): T {
  return new Proxy(o, {
    get: (target, k, r) => {
      const v = Reflect.get(target, k, r);
      return typeof v === "string" ? translate(v) : v;
    },
  });
}
