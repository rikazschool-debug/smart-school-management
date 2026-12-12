# VPS package rules
- The RJHI lab is a memory-only fixture library, not a daemon or bank transport; it never enters the live gateway. Why: absent official B2B specifications cannot be replaced by Open Banking or synthetic contracts.
- The package imports the existing notification handler and sync engine; no alternate transaction/payment path. Why: one atomic banking authority.
- SNB TLS lab transport is loopback-only and never imported by the live gateway; protocol injection is for isolated acceptance, not bank activation. Why: synthetic signing/XML tests cannot authorize an external bank endpoint.
- Hosted routes never import VPS modules; standalone Bun processes alone use OS files and systemd credentials. Hosted SNB test code uses the fixed authenticated relay and never Node HTTPS for mTLS. Why: Worker runtime boundaries.
- Production transport is default-off behind an independent operational approval; production configuration uses its own exact VPS backend, limited role, native verified TLS, UID egress boundary, credentials and STOP. Test uses the approved cloud backend or explicit loopback isolation. Why: preparation is not deployment permission.
- Roll back compatible code only, retain forward database migrations and all financial/audit rows. Why: code rollback must not destroy financial history.
- Rollback requires exact artifact checksums under COMPATIBLE-P89-LIMITED-IDENTITY, never the old P88 marker. Why: code rollback must not reintroduce the broad service-key runtime.
- Bind the gateway to a protected Unix socket; nginx overwrites peer headers and enforces bank-specific CA/IP trust. Why: forwarded IP claims are not caller identity.

- Non-isolated VPS execution uses a TLS PostgreSQL login whose only reachable membership is rikaz_bank_worker; reject broad attributes and direct/indirect NOINHERIT memberships before SET ROLE, and bind only eight typed functions. Why: SET ROLE can activate privileges hidden by NOINHERIT.

- The SNB configured test relay is separate from the loopback TLS lab: it uses the existing protected gateway socket and the same eight database RPCs. Only configured MT940/MT942 signed reads may pass; credentials are loaded at the gateway and never accepted in relay payloads. The fixed Cloudflare caller authenticates with a per-connection Vault HMAC key and revision. Actual bank UAT remains behind RIKAZ_SNB_UAT_APPROVED=0 by default; production transport also requires its independent default-off approval and bank-production profile.

- Production preparation/installation is an explicit root-only operation after exact-source CI and verified/offhost full recovery. Never run administrative role/TLS operations as application migrations. Preserve the original test services and production financial guards.
