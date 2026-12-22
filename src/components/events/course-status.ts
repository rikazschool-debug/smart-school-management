import { t as tr } from "@/i18n";

export const COURSE_STATUS_LABEL: Record<string, string> = {
  get pending() {
    return tr("ws25.courses.4");
  },
  get approved() {
    return tr("ws25.courses.5");
  },
  get rejected() {
    return tr("ws25.courses.6");
  },
  get ended() {
    return tr("ws25.courses.7");
  },
};
