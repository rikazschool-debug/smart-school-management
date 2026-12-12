# Production SNB configuration, execution closed

The configuration permission is separate from bank transport approval. The VPS-only
forward migration adds `production_configuration=false`; it does not enable a bank,
create an account, claim a job, or change finance scopes. Cloud retains its original
test RPCs and credentials. Production can configure only the documented SNB API/RSA/
mTLS profile. Editing configuration invalidates any prior connection test.

## Reviewed installation

1. Require successful exact-source GitHub Release Checks, fresh encrypted full backup,
   isolated Auth/Storage/Vault restore and authenticated offhost archive. Review the
   one VPS migration, eight new function grants and root-only native TLS operation.
2. Root runs `prepare.py --apply --review-proof <root-only-proof.json>`. It verifies
   the configured production database identity, creates separate NOINHERIT worker
   identities, seals their credentials, and enables private PostgreSQL TLS by reload.
   Existing passwords, HBA, listeners, public ports and running sessions are unchanged.
   Test the correct CA/name and reject wrong CA/name; record the postmaster identity.
3. Run `install.py --package <verified-package> --proof <proof> --apply`. Use dedicated
   UID, code root, credentials, STOP, Unix socket, services, DNS and free ACME lineage.
   UID egress allows only the private database. No bank/DNS Internet access is allowed.
   Existing app/test vhosts and service definitions are preserved.
4. Install the additive `upgrade-backup.py` extension, create/verify a new encrypted
   archive and offhost copy. It includes independent production bank configuration,
   private database TLS, and recoverable credentials inside the encrypted archive.
5. Deploy the approved application/migration through the existing release workflow.
   After local paused health/HTTPS/egress proof, a separately recorded administrative
   transaction may set **only** `production_configuration=true`. The existing
   `production_connections` permission remains false; no financial fixture is enabled.

## Identity and certificates

The gateway login is `rikaz_bank_prod_login`, limited to membership of NOLOGIN role
`rikaz_bank_worker`, and exactly eight typed banking RPCs. No service key, relation
grant, financial RPC, inherited broad membership or public PostgreSQL port is used.
TLS verifies the independent CA and `bank-db.kalmalki.internal` identity. Monitor the
private database certificate expiry; renew its leaf with the sealed internal CA,
stage the files atomically, reload PostgreSQL, and repeat positive/negative TLS tests.
No change to the existing bank-test CA or credentials is needed.

Public HTTPS is `https://banking.kalmalki.com`. The UI generates the connection-specific
notification URL after saving. Do not publish its token in reports. Nginx proves
client-key possession; production ingress additionally pins the exact enrolled bank
leaf certificate, its validity, RSA strength where applicable and clientAuth purpose when EKU is declared. It never trusts
caller-provided peer headers. Outgoing reads require official bank host, server TLS,
mTLS, RSA signature, current profile revision and strict read-only MT940/MT942 schema.

The existing UI generates separate signing/mTLS CSR keys inside Vault and installs
matching certificates atomically. Private keys are never downloaded to the browser.
Certificate replacement invalidates the connection test. Missing enrollment fields
and unconfirmed protocol evidence cannot pass the connection completeness checks.

## Future activation and recovery

This release approves configuration only. Real bank operation needs a later explicit
approval, bank-issued credentials/endpoints/CA and client certificate, exact bank IP
allowlists, agreed signature vectors/identities, production operational flags on the
app and gateway, current read-only connection test, and reviewed production finance
readiness. Do not enable fixture-only financial scopes or infer enrollment rules.
No real bank UAT or real financial collection is claimed by isolated acceptance.

To roll back the compatible app, retain the forward migration/audit. First set the
configuration flag false and keep all transport flags false, STOP present; stop only
the new bank gateway/worker if necessary. Never reverse financial rows or restore an
old backup over newer data. Native TLS can be reverted to the recorded original
settings by reload if required, after stopping the new bank services. Keep the new
login NOLOGIN on an aborted installation. Remove only this vhost/nft table after a
verified Nginx config test; leave existing app/test services untouched.

On disaster recovery, decrypt the full archive in memory using its independent
offhost key, restore into an isolated target first, and validate Auth, Vault and
Storage hashes. Re-seal the three production credential values using systemd-creds
on the replacement host; original `.cred` files alone are host-bound. Recreate the
limited login from the recovered database URI, restore its exact eight grants and
NOINHERIT membership, install the TLS files and verify CA/name before any restart.
Re-establish the Docker private-IP host alias/nft rule for the replacement container.
All bank execution stays closed throughout recovery. Daily backup is not PITR; its
recovery point is the last verified offhost copy. Full-host recovery time is not
inferred from a successful database/API restore.

Code directories are explicitly chmod 0755 after creation under umask 077. Credentials remain 0700/0600. Both services retain their own RuntimeDirectory group; nginx receives a named search-only ACL and access to the socket only. This prevents a restart of one unit from re-owning the other unit’s socket. Initial installation waits for actual paused socket readiness and stops only the new units on failure.

The Unix socket also retains the bank service group and grants nginx a named read/write ACL, pinned by inode to reject symlinks and non-sockets. The ACME webroot alone is public-readable; Certbot manages challenge-file permissions and secrets remain below the private configuration root. HTTPS checks wait for the new SNI workers after a graceful reload, with normal CA/hostname verification.

Gateway and worker use distinct runtime directories. The worker heartbeat is private at /run/rikaz-bank-production-worker/worker.json. Gateway ExecStartPre removes only its own stale socket after its previous process has stopped; the post-start access policy therefore targets the newly bound socket.
