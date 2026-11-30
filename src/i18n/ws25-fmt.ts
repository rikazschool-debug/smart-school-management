import { fmtDate, getLang } from "@/i18n";

/** Range arrow that points from start to end in the current reading direction. */
export const arrow = () => (getLang() === "ar" ? "←" : "→");

/** Arabic keeps the original `toLocaleDateString("ar-SA")` output exactly; English uses the shared formatter. */
export const dateShort = (d: Date | string | number) =>
  getLang() === "ar" ? new Date(d).toLocaleDateString("ar-SA") : fmtDate(d, { day: "numeric", month: "numeric", year: "numeric" });

/** Arabic keeps the original gregorian month heading exactly; English uses en-GB. */
export const monthHeading = (d: Date | string | number) =>
  new Date(d).toLocaleDateString(getLang() === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", { month: "long", year: "numeric" });
