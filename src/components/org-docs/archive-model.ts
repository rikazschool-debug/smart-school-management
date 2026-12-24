import { t } from "@/i18n";
export type Doc = {
  id: string;
  school_id: string | null;
  school: string | null;
  kind: string;
  name: string;
  doc_no: string | null;
  issuer: string | null;
  issued_on: string | null;
  expires_on: string | null;
  status: string;
  file_id: string | null;
  file_name: string | null;
  responsible_user?: string | null;
  responsible?: string | null;
};
export type Con = {
  id: string;
  name: string;
  service: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  school_ids: string[];
  schools: string[];
  starts_on: string | null;
  ends_on: string | null;
  status: string;
  notes: string | null;
  community_partner: boolean;
  files: { id: string; name: string }[];
};
type Archived = { archived_at: string; can_download: boolean };
export type ArchiveRecord = Archived &
  ((Doc & { record_type: "docs" }) | (Con & { record_type: "contractors" }));
export type ArchiveFilters = {
  type: string;
  category: string;
  from: string;
  to: string;
};

const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Riyadh",
  dateStyle: "short",
});
export const archiveDay = (record: ArchiveRecord) => day.format(new Date(record.archived_at));
export const recordCategory = (record: ArchiveRecord) =>
  record.record_type === "docs" ? record.kind : record.service;
export const recordType = (record: ArchiveRecord) =>
  record.record_type === "docs" ? t("w28.927") : t("w28.928");

export function filterArchive(records: ArchiveRecord[], filters: ArchiveFilters) {
  return records.filter(
    (record) =>
      (!filters.type || record.record_type === filters.type) &&
      (!filters.category || recordCategory(record) === filters.category) &&
      (!filters.from || archiveDay(record) >= filters.from) &&
      (!filters.to || archiveDay(record) <= filters.to),
  );
}

export function archiveDetails(r: ArchiveRecord): [string, string | null][] {
  if (r.record_type === "docs")
    return [
      [t("w28.60"), r.school ?? t("w28.929")],
      [t("w28.930"), r.doc_no],
      [t("w28.931"), r.issuer],
      [t("w28.932"), r.issued_on],
      [t("w28.933"), r.expires_on],
      [t("w28.275"), r.file_name],
    ];
  return [
    [t("w28.934"), r.schools.join(t("w28.443"))],
    [t("w28.364"), r.contact_name],
    [t("w28.387"), r.phone],
    [t("w28.388"), r.email],
    [t("w28.935"), r.starts_on],
    [t("w28.936"), r.ends_on],
    [t("w28.937"), r.community_partner ? t("w28.344") : t("w28.345")],
    [t("w28.938"), r.notes],
    [t("w28.275"), r.files.map((f) => f.name).join(t("w28.443"))],
  ];
}
