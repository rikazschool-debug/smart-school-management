import { fmtDate, getLang } from "@/i18n";

/** Range arrow that points from start to end in the current reading direction. */
export const arrow = () => (getLang() === "ar" ? "←" : "→");

/** Preserve language and calendar; display Western digits everywhere. */
export const dateShort = (d: Date | string | number) =>
  getLang() === "ar"
    ? new Date(d).toLocaleDateString("ar-SA-u-nu-latn")
    : fmtDate(d, { day: "numeric", month: "numeric", year: "numeric" });

/** Preserve language and calendar; display Western digits everywhere. */
export const monthHeading = (d: Date | string | number) =>
  new Date(d).toLocaleDateString(getLang() === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
    month: "long",
    year: "numeric",
  });
