#!/usr/bin/env bash
set -euo pipefail
[[ ${BANK_MIGRATION_APPROVED:-0} == 1 && ${BANK_ENVIRONMENT:-} == test ]] || exit 4
[[ ${PGHOST:-} == /tmp/* && ${PGDATABASE:-} == rikaz_bank_rehearsal* ]] || { printf 'isolated_socket_database_required\n'; exit 4; }
# Base schema must already contain accepted 8.7 functions. No destructive down-migration.
psql -X -v ON_ERROR_STOP=1 -f ops/banking-vps/preflight.sql
psql -X -v ON_ERROR_STOP=1 -f migrations/banking-phase88-catchup.sql
psql -X -v ON_ERROR_STOP=1 -f ops/banking-vps/preflight.sql
