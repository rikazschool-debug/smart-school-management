# Current work — Wafeq reverse-accounting completion (Dec17)
- [x] Isolated audited branch-review proposals and independent approvals installed; no provider originals, student balances or user grants changed.
- [x] Document/journal evidence resolution and separate display scope; shared student list/detail/PDF guards, all-allocation checks and stale-permission refusal.
- [x] Arabic financial/line_amount presentation, reverse document reconciliation, prior-document details, search/filter/XLSX and desktop/mobile UI checks.
- [x] Future sync-run new/updated document IDs saved after page persistence and open authorized details; old logs are not guessed/backfilled.
- [x] Existing case15 live GET and provider-PDF availability verified;115/15/50/65, one invoice and one payment, local collections/receipts/events unchanged and posting=false.
- [x] Acceptance/evidence/permission reports updated; full2410-test pass (8 existing skips) and latest focused59-test pass recorded; build OK.
- [x] Final round: seven fresh synthetic Auth identities in a separate registered org; owner-only RPC invitations/grants,14 RLS/direct-RPC refusals and35 real-browser list/detail/PDF refusals; all temporary identities/org cleaned up.
- [x] New acceptance-discovered delegation fault fixed only on test: permission validator now accepts proposal scopes and organization-only approval without changing existing user grants;25 affected tests pass.
- [x] Complete unfiltered journal GET checks prove invoice115/115 and payment50/50 balanced; cached115/50/65 and posting=false reconfirmed; eight optional provider skips and all18 acceptance rows reviewed. Final evidence/report saved.
- [x] Existing pair display approvals verified by read-only query: payment09:38:37/invoice09:38:43UTC, correct DHG school/current revision/organization; no reapproval or financial write.
- [ ] Positive role-session viewing/details/download/export and in-org child/branch refusal checks: wait for an available authorized session/evidence; user-managed Auth session issuance refused. Separate-org negative sessions and isolated46-pass tests do not satisfy this.
- [ ] Full case15 closure: await authorized PDF/export/UI and in-org child/branch refusal checks, and independent origin evidence. No new financial documents, production change, publishing or general posting; activation is not part of this task.

- [x] Current UI continuation: original-only prepare/view/download/print in details, keyed file lifecycle, compact RTL folds and freshly authorized Excel export;50 affected tests and isolated real-byte downloads/XLSX verified.
- [x] Actual unauthenticated financial link and five document server functions denied; existing approved pair115/15/50/65 and posting=false reconfirmed by read only.
- [ ] Original-org authenticated positive and child/student/branch privacy journeys remain blocked by unavailable authorized session; do not substitute administrative helper/isolated UI evidence.

- [x] Attachment continuation: direct original actions and in-app zoomable PDF preview; sticky document actions, linked-pair navigation, responsive register filters and numeric Excel; preserve prior successes.
- [x] Check affected tests, isolated actual-byte browser preview/export, actual unauthenticated refusals, and update the18-case report with each evidence level.

- [ ] Original-org session acceptance, independent origin, and complete per-action audit evidence remain open; no bypass/real-user permission changes. Current report: docs/WAFEQ-ATTACHMENT-CLOSURE-20261217.md.

## Student numbering — test database, 2026-12-17
- [x] Add an independent four-digit `student_no`, reserve existing four-digit C-Smart values, serialize allocation per group, display it in the student register, and preserve it on school transfer.
- [x] Validate concurrent allocations with synthetic students across two schools; 17 targeted tests pass and build succeeds.
- [x] Extend the existing guarded contact executor with separate «رقم ركاز», guardian and placement fields, same-contact updates, readback proof, and original-obligation academic-year invoice previews; 61 affected tests pass.
- [x] Let the existing protected scheduler wake for pending contact work and requeue placement/guardian changes; direct signed-in access to the status helper was refused and removed.
- [x] Create one actual Demo contact for synthetic student 1c885d90-4135-458c-a2b8-02c881114550 and verify its base C-Smart/identity/link; final scan found exactly one contact.
- [x] Inspect official invoice/PDF read-only: existing invoice115/15/65 has empty custom_fields and no visible guardian/year/term custom fields; no document edit.
- [ ] Actual expanded contact fields and same-contact update remain open: the 16:07 run used the previous published worker and verified only the old link; the private preview gateway refused the worker with401 before the app. The documented previous worker destination was restored and outbox is review/current_preview_worker_gateway_401; no bypass, publish or duplicate contact.
- [ ] Authorized student-file status journey remains untested because user-managed Auth session issuance is unavailable. Provider readback still finds one contact/four field definitions;111 affected tests and build pass, including corrected execution-fixture coverage.

## Final synchronization-blocker closure — test only, 2026-12-17
- [x] Diagnose the preview gateway: private-preview401 and stable-preview internal403 occur before the app; public routes reach the app. Add a public worker alias with the same bearer check, prove local unauthenticated401, permit both scheduler paths, and preserve the existing destination.
- [ ] Run the current public worker on the stable preview and prove it in logs before switching the scheduled destination. Commit167b4a8aa is saved, but the stable preview still reports86e452c5/404 for the new alias; local Vault access is unavailable and was not bypassed.
- [x] Replace the invalid custom-field idempotency format with a deterministic UUID and audit fixed HTTP refusal statuses; six missing CONTACTS definitions were actually created and read back without duplicating the contact.
- [ ] Update only existing Demo contact co_e2FSPpEFnhPxJLkJ8sADzo and prove all values before leaving review. Wafeq refused the eleventh definition («الصف») with403 at ten total definitions; no contact PATCH occurred and one contact/only the old student-number value remain.
- [ ] Resolve the missing SALES academic-year field after the provider capacity/permission blocker; official PDF-template settings still have no documented API read. Existing invoice115/15/65 and empty custom_fields re-read without document writes.
- [x] Rerun affected numbering/contact/retry/recovery/worker checks:113/113 pass in12 files and build OK; zero recent financial operations and posting=false. Reviewed the existing01–18 evidence without converting isolated passes into live acceptance.
- [ ] Cases15/18 and authorized student-file status remain open: original-org positive role sessions, same-org child/branch privacy, independent origin and complete action audits require authorized evidence; user-managed Auth session issuance was refused.
