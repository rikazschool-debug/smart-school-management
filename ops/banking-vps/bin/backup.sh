#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ ${BANK_BACKUP_APPROVED:-0} == 1 ]] || { printf 'approval_required\n'; exit 4; }
out=${1:?new encrypted staging directory required}
[[ ! -e "$out" ]] || exit 2
: "${PGSERVICE:?pg_service entry required}" "${BANK_BACKUP_RECIPIENT:?age public recipient required}"
command -v age >/dev/null
mkdir -m 0700 "$out"
trap 'rm -f "$out/database.dump" "$out/roles.sql"' EXIT
# PGSERVICE/PGPASSFILE avoid connection passwords in process arguments.
pg_dump --format=custom --no-owner --file="$out/database.dump"
pg_dumpall --roles-only > "$out/roles.sql"
# Includes auth and storage metadata if the backup role can read them; verify dump manifest.
# Vault root keys and Storage binaries must be captured independently before asserting a full backup.
tar -C "$out" -cf - database.dump roles.sql | age -r "$BANK_BACKUP_RECIPIENT" -o "$out/database.tar.age"
sha256sum "$out/database.tar.age" > "$out/SHA256SUMS"
rm "$out/database.dump" "$out/roles.sql"
printf 'encrypted_database_backup_only_full_recovery_not_proven\n'
