// Isolated production-bundle probe: no application session, API, or database.
import { getLang, setLanguage, t } from "../index";
import { OWNER_SECTION_LABELS, ROLE_LABELS } from "../../lib/roles";

export function snapshot(lang: "ar" | "en", keys: string[]) {
  setLanguage(lang);
  return {
    language: getLang(),
    entries: keys.map((key) => [key, t(key)]),
    owner: ROLE_LABELS.org_owner,
    schools: OWNER_SECTION_LABELS.school_admin,
  };
}
