// نواة الترجمة للويب: دوال نقية بلا اعتماد على React (قابلة للاختبار بـ vitest).
// نفس عقد تطبيق الجوال (src/i18n/core.ts هناك) حتى تبقى القواميس متوافقة بين المنصتين.
export type Lang = "ar" | "en";
export const LANGS: Lang[] = ["ar", "en"];
export const DEFAULT_LANG: Lang = "ar";
export type Dict = Record<string, string>;
export type Params = Record<string, string | number>;

let current: Lang = DEFAULT_LANG;
const dicts: Partial<Record<Lang, Dict>> = {};
const listeners = new Set<() => void>();

export const registerDict = (lang: Lang, d: Dict) => {
  dicts[lang] = { ...(dicts[lang] ?? {}), ...d };
};
export const getLang = (): Lang => current;
export const isLang = (v: unknown): v is Lang => v === "ar" || v === "en";
export const isRtlLang = (l: Lang = current) => l === "ar";
/** تغيير اللغة في الذاكرة وإشعار المشتركين (الحفظ وتطبيق الاتجاه في i18n/index.ts). */
export function setLangMemory(l: Lang) {
  if (l === current) return;
  current = l;
  listeners.forEach((f) => f());
}
export const subscribeLang = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

/** t("auth.welcome") أو t("auth.hello", { name }). الاحتياط: اللغة الحالية ثم العربية ثم المفتاح نفسه. */
export function translate(key: string, params?: Params, lang: Lang = current): string {
  const raw = latinDigits(dicts[lang]?.[key] ?? dicts.ar?.[key] ?? key);
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (m, k: string) =>
    k in params ? latinDigits(String(params[k])) : m,
  );
}

/** Presentation only: never rewrite stored names, amounts or identifiers. */
export const latinDigits = (text: string) =>
  text.replace(/[٠-٩۰-۹]/g, (digit) =>
    String(digit.charCodeAt(0) - (digit <= "٩" ? 0x660 : 0x6f0)),
  );

/** العزل ثنائي الاتجاه للأرقام والهواتف داخل نص عربي (U+2066 ... U+2069). */
export const isolate = (s: string | number) => `\u2066${s}\u2069`;

/** Keep the caller's calendar and language, but always render Western digits. */
export function latinNumberLocale(locale: string): string {
  return new Intl.Locale(locale, { numberingSystem: "latn" }).toString();
}

/** رمز اللغة للتنسيق. الأرقام لاتينية دائمًا (مثل تطبيق الجوال). */
export const localeOf = (l: Lang = current, gregorian = false) =>
  l === "ar" ? (gregorian ? "ar-SA-u-ca-gregory-nu-latn" : "ar-SA-u-nu-latn") : "en-GB";
const TZ = "Asia/Riyadh";
export const fmtDate = (
  d: Date | string | number,
  o: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "long",
    year: "numeric",
  },
  l: Lang = current,
) =>
  new Intl.DateTimeFormat(localeOf(l), {
    timeZone: TZ,
    ...o,
    numberingSystem: "latn",
  }).format(new Date(d));
export const fmtTime = (d: Date | string | number, l: Lang = current) =>
  new Intl.DateTimeFormat(localeOf(l), {
    timeZone: TZ,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(d));
export const fmtWeekday = (d: Date | string | number, l: Lang = current) =>
  new Intl.DateTimeFormat(localeOf(l), {
    timeZone: TZ,
    weekday: "long",
  }).format(new Date(d));
export const fmtNumber = (n: number, o?: Intl.NumberFormatOptions, l: Lang = current) =>
  new Intl.NumberFormat(localeOf(l), { ...o, numberingSystem: "latn" }).format(n);
