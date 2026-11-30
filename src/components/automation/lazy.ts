import { getLang } from "@/i18n";

/**
 * Module-level tables hold translated labels. Build them lazily per language so a
 * language switch is reflected on the next render (a plain const would freeze the
 * language that was active when the module loaded).
 */
export function lazy<T extends object>(build: () => T): T {
  const shape = build();
  let lang = getLang();
  let cache: T = shape;
  const cur = (): T => {
    const l = getLang();
    if (l !== lang) { lang = l; cache = build(); }
    return cache;
  };
  return new Proxy(shape, {
    get: (_t, p) => Reflect.get(cur(), p),
    has: (_t, p) => Reflect.has(cur(), p),
    ownKeys: () => Reflect.ownKeys(cur()),
    getOwnPropertyDescriptor: (t, p) => {
      const td = Reflect.getOwnPropertyDescriptor(t, p);
      if (td && !td.configurable) return { ...td, value: Reflect.get(cur(), p) };
      const d = Reflect.getOwnPropertyDescriptor(cur(), p);
      return d ? { ...d, configurable: true } : undefined;
    },
  });
}

/** Locale for dates/numbers: Arabic keeps the exact original locale string (digits/calendar unchanged); English uses en-GB. */
export const arLoc = (arabic: string): string => (getLang() === "ar" ? arabic : "en-GB");
/** Arrow that points from the title toward its target in the current reading direction. */
export const flowArrow = (): string => (getLang() === "ar" ? "←" : "→");
