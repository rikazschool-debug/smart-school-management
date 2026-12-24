/**
 * يغلّف ثابتًا على مستوى الوحدة يحوي نصوصًا مترجمة: يُعاد حسابه عند كل قراءة فيتبع اللغة الحالية.
 * Wraps a module-level constant that holds translated text so it re-evaluates on each read and follows the current language.
 */
export function lz<T extends object>(f: () => T): T {
  const target = (Array.isArray(f()) ? [] : {}) as T;
  return new Proxy(target, {
    get: (_t, k) => {
      const v = (f() as Record<PropertyKey, unknown>)[k];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(f()) : v;
    },
    has: (_t, k) => k in f(),
    ownKeys: () => Reflect.ownKeys(f()),
    getOwnPropertyDescriptor: (_t, k) => {
      const d = Reflect.getOwnPropertyDescriptor(f(), k);
      if (!d) return undefined;
      return k === "length" && Array.isArray(target) ? { ...d } : { ...d, configurable: true };
    },
  });
}
