# Stage three release acceptance

The approved boundary is production `4c150b60` to PR #24. No live SNB, RJHI or
Wafeq connection may be enabled. Cloud test data and credentials never migrate to
production. Existing Push, chat blocking, delivery namespace/cutoff, scheduled jobs
and service secrets remain production-specific.

Fresh acceptance on the application source `6bd69498` used the official empty VPS
replay and nine independent synthetic identities. The actual guardian UI uploaded
a PNG through the server function into private Storage; signed download matched
SHA-256. The exact claim was matched to a new MOCK transaction and confirmed through
the existing permission-bound RPCs. The accountant approved it from the actual UI.
The guardian then read the approved receipt and downloaded its PDF summary. Exactly
one collection of SAR 25 and one receipt were created; another organization could
not read the proof. Auth, PostgREST and Storage were real services in a network-none
namespace with no public ports. Realtime was not provided by this isolated harness;
this journey is not evidence of Realtime delivery or real bank UAT.

A production snapshot was encrypted and restored independently. All 20 reviewed
migrations were applied by the ordinary application migration role to that restored
copy using the unchanged guarded runner. The ledger advanced from 953 to 973.
Before/after hashes covered 561 existing public/Auth tables with zero content changes,
including 52 critical identity/financial/delivery tables. Production bank activation
remained false, with no accounts, connections, finance-ready rows or test scopes.
This rehearsal did not change the live database.

The final PR commit adds only operational backup code and this evidence to the
previously accepted application and SQL. Merge requires successful checks on that
exact head. Deployment additionally requires successful `main` checks, the exact
candidate manifest/risk approval, a fresh verified backup, and the reviewed runner
upgrade. Existing manual workflow dispatch remains the only production release path.
Private bucket provisioning is a separately guarded operational step using the
reviewed six-entry manifest; existing bucket policies and object contents are retained.

Rollback retains the former image and configurations. The additive, closed banking
schema stays in place when reverting a compatible application image. Do not reverse
financial migrations or replace newer data with an old backup automatically. Recovery
scope, measured timings and the free RPO limitations are documented in
`infrastructure/vps-app/backup/README.md`.
