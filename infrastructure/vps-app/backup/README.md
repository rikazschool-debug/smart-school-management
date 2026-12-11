# Production recovery

`production-backup.py` is an operational replacement for the existing root-only
`/usr/local/sbin/rikaz-supabase-backup`. It is installed only after review; application
deployment never installs it implicitly. The existing daily timer at 02:15 UTC and
its nonblocking lock remain the single scheduled backup path.

The database dump uses an exported read-only snapshot. It contains Auth, public and
private schemas and the migration ledger. Storage objects are read through the
installed Storage service using GET only and checked against snapshot metadata and
SHA-256. Vault plaintext is held only in memory inside an AES-256-GCM recovery
archive, so it can be reencrypted under a replacement server root key. Roles without
passwords, role attributes/settings, Supabase configuration, application and release
configuration, Nginx and HTTPS recovery material are included in the encrypted set.
No production credential is copied into an application image or test configuration.

Each archive has a random independent encryption key sealed with systemd-creds.
Recovery on a replacement host also requires the separately protected off-host key.
The predeployment copy on the operator's Windows machine is protected by DPAPI and
an ACL for that user and SYSTEM. Never put archives, key material or configuration
exports in Git, public artifacts, workflow logs or the public evidence report.

The snapshot is committed as COMPLETE only after encryption, file validation and
key sealing succeed. This marker does not mean that restoration has been tested:
the separate restore proof must match the archive SHA-256. The recovery procedure
uses a fresh network-none same-image PostgreSQL, disables cron, restores the dump,
reencrypts Vault against an independent root, and checks Auth API and every restored
Storage object through the actual service API. It never resets a live database.

## Measured acceptance and operational limits

The 2026-12-11 drill restored 7 Auth users, 953 migration rows, 15 objects
(7,764,368 bytes), and 6 Vault secrets. Database plus real Auth/Storage API verification
took 11.14 seconds. Repeating with all 20 pending migrations and before/after hashes
for 561 existing tables took 86.48 seconds; all existing table contents were unchanged.
These are isolated data recovery measurements, not a promise of full host recovery.

The current free recovery plan uses the existing daily snapshot and a fresh verified
off-host copy before each deployment. Local RPO is up to 24 hours after a successful
daily run; failure increases it and requires intervention. Off-host RPO is the age
of the last verified exported archive, not automatically 24 hours while the operator's
computer is offline. No paid PITR or continuous WAL archive is configured. The operator
must check `systemctl status rikaz-supabase-backup.service`, the latest COMPLETE marker,
and disk space. Keep at least the last 7 daily and 4 weekly encrypted sets; review
retention manually before deleting older sets. Existing backups are not deleted.

For full disaster recovery: provision a clean host, restore the encrypted configuration
and required roles/service credentials, restore data to a separate database, rekey
Vault, recover Storage with its version metadata, verify hashes and APIs, install
the approved application image, then test DNS/HTTPS and access before opening traffic.
The complete host RTO remains unmeasured. Never restore an older snapshot over a
database that has newer financial records. Prefer repair or an explicitly reviewed
reconciliation process. Application rollback changes only the compatible image and
leaves forward migrations in place; there is no automatic down/reset/restore.
