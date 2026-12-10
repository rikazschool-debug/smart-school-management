# VPS package rules
- The package imports the existing notification handler and sync engine; no alternate transaction/payment path. Why: one atomic banking authority.
- Hosted routes never import VPS modules; standalone Bun processes alone use OS files and systemd credentials. Why: Worker runtime boundaries.
- Production transport remains hard-disabled; defaults are paused and only the approved test backend or explicit loopback isolation is accepted. Why: preparation is not deployment permission.
- Roll back compatible code only, retain forward database migrations and all financial/audit rows. Why: code rollback must not destroy financial history.
- Bind the gateway to a protected Unix socket; nginx overwrites peer headers and enforces bank-specific CA/IP trust. Why: forwarded IP claims are not caller identity.

- Non-isolated VPS execution uses a TLS PostgreSQL login limited to rikaz_bank_worker, rejects broad session identities, and binds only the eight named banking functions with typed parameters. Why: an HTTP function allowlist cannot restrict a stolen service-role key.
