import { latinNumberLocale, getLang } from "./core";

/** Preserve language and calendar; display Western digits everywhere. */
export const lc = (arLocale: string): string => (getLang() === "ar" ? latinNumberLocale(arLocale) : "en-GB");
