import { getLang } from "./core";

/** Arabic keeps the exact original locale string (identical output to before); English uses en-GB. */
export const lc = (arLocale: string): string => (getLang() === "ar" ? arLocale : "en-GB");
