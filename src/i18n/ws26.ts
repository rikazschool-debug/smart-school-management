import { registerDict } from "./core";

/** Lazy table: re-evaluates on every access so module-level label maps follow the current language. */
export const lz = <T extends object>(f: () => T): T => {
  const target = (Array.isArray(f()) ? [] : {}) as T;
  return new Proxy(target, {
    get: (_t, k) => Reflect.get(f(), k),
    has: (_t, k) => Reflect.has(f(), k),
    ownKeys: () => Reflect.ownKeys(f()),
    getOwnPropertyDescriptor: (t, k) => (Object.prototype.hasOwnProperty.call(t, k) ? Reflect.getOwnPropertyDescriptor(t, k) : { ...Reflect.getOwnPropertyDescriptor(f(), k), configurable: true }),
  });
};

registerDict("ar", {});
registerDict("en", {});
