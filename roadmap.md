# C-Pay management section — 22 Dec 2026
- [x] C-Pay card + six-section management page under connected services, Arabic/English, owner-only, Sandbox only; reuses the existing gateway store and encrypted keys. SQL+server 32/32, UI 15/15, build OK.
- [ ] Owner: enter Sandbox MerchantId/ProductId and the four keys in the page, and tick the signature confirmation only after C-Pay confirms hex HMAC; then run the connection test. Awaits C-Pay data.
- [ ] Receiver URLs on cpay.kalmalki.com: DNS now points to 2.25.3.1 but HTTPS has no certificate/virtual host (checked 22 Dec); publishing the isolated receiver awaits server access and explicit approval. Do not send the URLs to C-Pay before that.
- [ ] School activation and real payment-link creation stay closed until the connection test, a verified Sandbox payment and C-Pay's answers on the documented conflicts.
- [ ] Signed-in visual check (desktop + phone) by the owner; not available from here.

# C-Pay receiver hosting — current 22 Dec 2026
- [x] Prepared review-only independent VPS Compose/env/Nginx for cpay.kalmalki.com using existing runtime/handlers; Hostinger DNS unchanged. See infrastructure/cpay-test/README.ar.md.
- [ ] Confirm actual server/IP, free loopback port, resources and TLS compatibility: awaits authorized server access or operator report. Banking DNS alone is not hosting evidence.
- [ ] Deployment/DNS/TLS and external acceptance await final configuration approval, server access, Sandbox credentials and provider conflict resolution; no publishing or payment activation.

# C-Pay Callback and Webhook — 22 Dec 2026
- [x] Reused the existing custom gateway and canonical payment confirmation; no saved gateway exists in the test database and no C-Pay protocol was guessed.
- [x] Added a browser-only Callback bound to the saved request and gateway; it redirects without confirming payment, and POST remains assigned to the signed Webhook.
- [x] Final synthetic suite 76/76 in 5 files; local HTTP 4/4; build OK. Evidence: docs/cpay-technical-readiness-2026-12-22.md.
- [x] Reviewed https://docs.classera.com/en/C-Pay; added separate local cpay-test routes and read-only Inquiry with synthetic tests. Existing generic payment routes unchanged.
- [x] Installed service-only durable merchant-school/order bindings on the test backend, with immutable invoice/order identity, transaction uniqueness, GUID/body replay checks and canonical _pg_confirm delegation. Webhook and authenticated Inquiry use it; Callback never collects. New SQL 25/25, handler→SQL 6/6, cross-merchant invoice isolation 1/1, authority 10/10 and changed earlier cases 4/4 pass; original collector is a local test double, not real-provider acceptance.
- [x] Prepared owner-only Sandbox configuration/readiness and proposed HTTPS receiver deployment procedure in docs/cpay-sandbox-deployment-2026-12-22.md. No secrets, real merchant, real payment or external deployment added.
- [ ] Resolve exact documented conflicts: signature hex PHP vs String(44)/long samples; callback query canonicalization unspecified; status 3 absent from reference; example MessageTypeId 25/26 vs reference 17/18 and 7/8. Test credentials and separately approved isolated publication also required. app.kalmalki.com is production and is not a test URL.

# Sanad substitutes and guidance — current approved batch
- [x] Inspect native substitute and confidential guidance procedures and existing confirmation engine.
- [x] Test-only service dispatch added to durable previews; canonical procedures and permissions unchanged.
- [x] Real Gemini + execution 55/55, boundaries 9/9, browser 11/11, unit 27/27; fixture removed. Evidence: docs/sanad-services-2026-12-22.md.
- [ ] Final stage still open: base timetable edits for authorized users, student data edit, reports/export, transport/HR/finance reads; group sessions and guidance programs not added. Card wording change after the browser run not re-checked in the browser.

# Sanad final-stage continuation — 22 Dec 2026
- [x] Response fault rechecked: 24/24 real checks (real Gemini fee summary + search); no current blocking fault reproduced.
- [x] New caller-scoped reads: teacher search, a teacher's approved published timetable, guidance access, authorized referral/case lists (edu_find, year dates, minimized fields).
- [x] Evidence: 48/48 real checks twice (8 roles, foreign-school refusal, revoked counselor, real-Gemini injection refusal, zero collections/Wafeq), 48/48 unit, browser 8/8 desktop+390px. One earlier run stopped at 40 because Gemini did not complete the guidance read; cause not identified, not reproduced in two reruns.
- [ ] Not built (final stage NOT complete): timetable edits, substitutes/duties/visits, conflict detection, guidance referral/session/follow-up/program writes, student data edit, reports and Excel/PDF export, transport/HR/invoice/statement reads. Accountant role and a populated timetable were not exercised in this run.
- [ ] Production: not ready; real-student execution, signed-in acceptance on the owner's own account and publication await separate approval.

# Sanad audit-scope fault — 22 Dec 2026
- [x] Confirm screenshot sanad_log_scope against installed SQL and server RPC failures; platform authority was missing from audit only.
- [x] Apply forward test-only audit fix through existing is_org_owner, keeping caller/data permissions and unknown-school rejection.
- [x] Final 24/24 actual checks, 25/25 unit checks and 4/4 browser (real Gemini summary + search, no membership); fixture retired, temporary platform grant removed, no financial/Wafeq writes.

# Sanad academic writes — 22 Dec 2026
- [x] Inspect native intake/edit, attendance, homework/exam, grading, promotion and transfer contracts; preserve existing authority.
- [x] Add isolated durable academic previews and independent canonical execution without finance/Wafeq changes.
- [x] Exercise all exposed operations: 109/109 real Gemini, 20/20 extra boundaries, 49/49 existing-path regression, 41/41 unit and 9/9 browser.
- [x] Finalize evidence and retire fixture: zero memberships/previews/audits/provider operations; 20 shared accounts parked, no active fixture accounts. Save tested changes.
- [ ] Student creation/edit awaits original guardian-confirmed acceptance and approval for an atomic reusable edit service; no assistant direct writes/bypass. Other unexposed actions remain explicitly listed in the evidence report.

# Sanad continuation — 21 Dec 2026
- [x] Requested Gemini through the existing gateway; real-model tool and browser acceptance.
- [x] Organization/school/explicit-year boundaries and scoped academic read tools.
- [x] Durable confirmed same-school placement via student_place; execution/replay/stale/capacity/refusal evidence.
- [x] Final 49/49 isolated checks, 32/32 unit/regression checks, 8/8 real Gemini browser; scoped ESLint 0/0, build OK, fixture retired.
- Remaining academic packages are explicitly unimplemented in the report; no blanket completion claim. New finance/HR/transport writes and production wait on independent approval.

# Sanad agent — 21 Dec 2026
- [x] Scoped read tools and audit; exact student-number precedence.
- [x] Confirmed synthetic-student collection with retry identity; no Wafeq sending.
- [x] Rebuilt chat with tool progress, previews and execution result.
- [x] Real test-database execution (14/14), real-model browser journey (7/7) and targeted regression checks (31/31).
- [ ] Execution for real students remains intentionally preview-only pending a separately approved non-test rollout.
- [ ] Other academic write tools and general exports remain unimplemented; placement is implemented, attendance/homework remain read-only.

# Audit items 6 and 8 — 21 Dec 2026
- [x] Item 8: six route files export only Route; shared labels/helpers moved to components/lib.
- [x] Item 6 (test only): single Wafeq environment decision, discovery never crosses deployments, all gates kept; review in docs/wafeq-production-readiness-2026-12-21.md.
- [ ] Item 6 production closure waits on owner approval: live connection on the production backend, coordinated server+SQL gate change, per-role live read acceptance, separate approval for any financial sending.
- [ ] Signed-in journeys for the six pages unverified (external Auth cannot issue a sandbox session).
- [ ] Items 9 and 10 not started by instruction.

# Wafeq continuation —19 Dec2026
- [x] SELECT-only baseline comparison identical; connection, links, mappings and collection settings preserved.
- [x] Individual-school readiness, exact authorized source repair editors, distinct discount identities, protected drafts and scoped return links.
- [x] Final1234/1234 in131 files; browser17/17 isolated current components, desktop/mobile/keyboard, zero unseeded app/provider requests; actual protected-page check passes. Evidence and limitations in closure log.
- [ ] Live signed-in preview acceptance blocked: external user-managed Auth cannot issue a session; no credentials requested. Five live items not exercised with a real session.
- [ ] Exact historical list-scroll restoration across device histories unverified; school/connection/filter restoration verified.
- [ ] Publication waits for separate approval. No financial send or settings change.

# Wafeq complete usability attachment —19 Dec2026
- [x] Five-step setup guide with saved/verified evidence, no-connection start, true independent read/setup/posting states and numeric direct-link restoration.
- [x] Single collection editor; searchable scoped method/outlet table, preserved round-trip links, permissions, default/dated commissions and settlement tools; Wafeq base-method mapping separated from operational outlet account.
- [x] Dues setup unified with missing/bulk modes; independent branch payment links and cash sessions preserved; legacy URLs remain valid.
- [x] Compact headers, larger desktop operations area, issues first on mobile, targeted repairs and optional single-level diagnostic collapse with mounted content.
- [x] Isolated browser14/14: cash/mada exact-record round trips, no-connection fields, restricted accountant invoice/payment status, expiry/failure/invalid scope, immediate draft-leave confirmation, keyboard and390px; zero app/provider requests. Screenshots inspected.
- [x] Read-only before/after: connection/settings/links/mappings/methods/outlets unchanged; only scheduled last_sync_at advanced. No database/server/worker edits, real configuration changes, external test sync, financial send or publication.
- [x] Final full Wafeq+affected finance suite1199/1199 in129 files after last changes; new connection-form3/3 separately. Latest build OK.
- [ ] Real signed-in owner/accountant journey unavailable: external user-managed Auth refuses session issuance. No credentials requested; mock save/permissions evidence is not live acceptance.
- [ ] Publication waits for separate owner approval. Existing50-row/page-local filters, returned-event chronology, legacy unique customer manual/unlink tools and non-per-outlet mapping model remain intentionally unchanged; limitations documented in docs/closure-log.md.

# Wafeq non-accordion internal presentation —19 Dec2026
- [x] Replace Wafeq accordions with always-visible work cards: heading/description/action header, separated technical detail panels and contained scrolling for long records.
- [x] Apply to main sections, document details/filters/related records, service links, customer/supplier advanced options, collection channels, historical links, findings and synchronization records; preserve all handlers, dialogs, drafts and permissions.
- [x] Browser4/4 on real presentation components with synthetic content: zero details/summary, document evidence visible, contained long records,390px no overflow; screenshots inspected.
- [x] Final full Wafeq+collection regression1058/1058 in114 files and latest platform build OK. Presentation only; no data, provider, configuration, permission or publication change. Real signed-in account acceptance remains unavailable.

# Wafeq main-sidebar sections —19 Dec2026
- [x] Owner request: every accounting-integration panel is a child of the existing Wafeq entry in the application sidebar; no duplicate in-page destination/panel navigation.
- [x] Ten links cover Follow-up, five setup panels, Customers/suppliers and three operations/reconciliation panels. Legacy wf_tab values normalize to the same active link; connection/school/year/branch filters survive and an open operation detail closes on panel change.
- [x] Evidence: three focused sidebar tests plus the full Wafeq suite 1044/1044 in113 files; real SfNav+Router browser journey4/4 at1280×1800 and390×844, keyboard order and no overflow, zero application/provider requests; build OK. Presentation only; no permission, data, provider or publishing change. Real signed-in account acceptance remains unavailable.

# Wafeq full experience redesign —19 Dec2026
- [x] Read-only baseline before/after identical: «اختبار» b95a27b8, org «الراء» org_jCBmR86vFM3esU, demo, connected, revision1, last test OK (14 Dec), read approval fixed until 13 Jan 2027, sync enabled, general posting ON for one approved year, 4 links, 15 mappings, 259 operations. Only last_sync_at moved (scheduled read sync). Posting ON differs from the attachment's assumption; shown as-is, untouched.
- [x] One compact scope header on both workspaces (connection, school, four independent states, single cross-link); light single collapse component; safety toast/duplicate badges removed.
- [x] Follow-up: prioritized top-five issues with effect/next step/role note, then recent invoices and payments with search entries. Accounting setup: vertical desktop list, mobile selector. Customers: search and roster shown directly, filters in the URL; prior documents moved to operations/reconciliation. Operations: one compact table, URL-kept reference/status filters, side panel (desktop) / full page (mobile) with recorded-event-only chronology and next step.
- [x] Services UI: summary first, posting switch and lifecycle under «إدارة الاتصال», sync log shown directly, technical IDs under advanced diagnostics.
- [x] Tests: 10 new unit checks (experience 7, operation navigation 3) + updated control tests; isolated browser journey 16/16 on real components with synthetic cached data in owner and restricted modes, zero app/provider requests; screenshots inspected. Full Wafeq suite on the final version: 1038/1038 in 111 files.
- [ ] Not verified: real signed-in owner/accountant sessions (user-managed Auth cannot issue one); reference search and status filter act on the returned page of 50 only, because the existing list service takes no such argument; «سُجّل في ركاز»/«أُرسل» timeline steps appear only when the service returns such an event — today it returns staging, last attempt and confirmed success. Not published.

# Wafeq workspace reorganization —19 Dec2026
- [x] Read-only baseline before/after identical: «اختبار» b95a27b8 connected, org_jCBmR86vFM3esU, revision1, 4 links, 15 mappings, 259 operations (latest 18 Dec); «test» c97f7b09 pending. General posting was already ON before this work (attachment assumed OFF); left untouched, reported to the owner.
- [x] Shared connection/school context for both workspaces; explicit ID > per-user+group display preference > existing verified default; unavailable IDs never fall back.
- [x] Services UI = connection/branches + sync/log, advanced diagnostics and lifecycle collapsed; contacts/services/receipts moved to finance with their existing tools.
- [x] Finance = Follow-up / Accounting setup / Customers & suppliers / Operations & reconciliation; actionable missing list opens the filtered panel; one operations table; Excel scope stated; mobile selector; draft guard via shared confirmation.
- [x] Tests: 11 new workspace checks; isolated browser journey 10/10 on real components with synthetic cached data, zero app requests and zero provider calls; screenshots inspected. Full Wafeq suite result recorded in closure log.
- [ ] Not done/verified: signed-in owner/accountant check on real data (user-managed Auth cannot issue a session); keyboard-only traversal and expired-read-approval state were not exercised in the browser; server-side student roster and operation-status filters stay page-local because the existing services take no such argument (would need an RPC change, out of scope). Not published.

# Current work — final Wafeq closure, isolated acceptance (19 Dec 2026)

## Approved publication and isolated accounts —19 Dec2026
- [x] User approved publication; publish scheduled and expected published URL returned HTTP200. This proves availability, not deployment-version identity or latest-code scheduler execution.
- [x] Five isolated test Auth accounts:32/32 installed authorization checks; owner reads all three synthetic students, read-only accountant reads two in own branch, guardian/student read their own student only, stranger reads none. Family modification and forged helper calls refused; no operations created.
- [x] Actual app browser43/43: five identities confirmed,15 connection-scope checks,15 direct document authorization checks and8 forbidden download requests; no page/console errors or browser provider calls. Screenshots inspected. No linked provider documents: positive official document display/download remains untested, not closed by these checks.
- [x] Registered cleanup retired all three attempted synthetic groups and removed/parked test identities; protected history retained.13 download +10 invoice-batch +6 scheduler regression checks pass; build OK.
- [x] Existing synthetic student official GET proof (19 Dec09:00): invoice inv_Akdvrb5e85muWvmRWDNArr1000/balance380 + existing500 receipt pay_NjqKWZM6RUeE62UaqRijFn match the saved contact; official PDF149413 bytes, one rendered page and exact wrapped invoice reference verified. Three GETs, zero provider writes.
- [x] Owner-approved temporary student linkage: original authenticated document functions return the existing invoice+500 receipt; original official viewer mounted in browser-only test harness displays and downloads149413-byte PDF, desktop/mobile and two privacy refusals pass. Account/link removed. This is component+server acceptance, not navigation access: students deliberately have no financial section and synthetic-isolation RLS hides this test record from their directory.
- [x] Fixed actual read blocker: _wf_document_scopes previously called the write-review gate that refused posting-enabled connections; read-only scope now retains exact connected Demo/org/student/branch checks independently of posting. Review writes keep the old gate.61 affected tests pass; applied to test only.
- [ ] User subsequently approved publishing the shared accounting document read correction and the publish was requested. Availability was checked again at09:27; exact deployed server correction is not independently confirmed. Do not report that approval is missing or republish blindly.
- [ ] Independent-origin case15 (invoice/payment created directly in Wafeq), remaining exact external financial cases and eligible new financial dispatch are not closed by the existing Rikaz-created synthetic invoice. Do not call full integration100%.
- [x] Published archived-connection fixes verified by five exact implementation fingerprints in served wafeq-DqNfLOGO.js (SHA256cef6c701a158d93b715f2939edf211275cfaff0d5ed406954fb584dff2d2a230). Actual published sign-in renders without page/console errors; uncredentialed worker POST401.
- [x] Autonomous invocation of the financial path is evidenced:10/10 real scheduled HTTP200 responses in10minutes, each contains financial results; automatic read-sync succeeded08:58UTC. No manual authenticated dispatch or provider write.
- [ ] Exact deployed Git commit identity and eligible financial dispatch are not proven: no trusted commit endpoint exists; scheduled responses report processed0/deferred2. Do not turn protected blocked operations into test sends.

## Current remaining acceptance —19 Dec2026 09:30UTC
- [x]58/58 affected document-access/download/review, invoice-batch and scheduler/auth tests passed in6 files. Published sign-in renders HTTP200 without console/page errors; unauthorized worker POST returns401.
- [x] Latest10-minute scheduled evidence:10/10 HTTP200, all contain the financial path; latest response09:26UTC. This is invocation, not new financial dispatch.
- [x] Case15 existing official pair freshly read and both PDFs downloaded: invoice inv_9HeAfb37h2cqewvTJAvHk7 total115/balance65; payment pay_P2Cn4w7BG5ggwSDzjwe2H2 amount50; PDFs153415/226176 bytes, one parseable page each. Four GETs, zero provider writes. Owner-reported direct origin retained; absence of wf_operations alone does not prove origin.
- [ ] Case15 authorized in-app display/download needs an existing legitimately authorized session. Its verified linked student031e5328-55ee-4a5d-9ab3-9e558884acc2 is NOT synthetic and has no login; the earlier temporary-account approval for synthetic student1c885d90 does not permit changing this student's account or creating protected-group staff access.
- [ ] Additional external financial scenarios and eligible autonomous send require exact separate source/amount/action approval; no blanket100% request overrides the existing no-new-document restriction. Reuse completed load/lifecycle/role evidence rather than repeat financial successes.

## Wafeq acceptance rerun —18 Dec2026
- [x] Fix queued read-authority failure so only the unavailable connection is deferred; preserve unexpected errors, eight-attempt ceiling and service-only access. Four PGlite regression checks pass; forward migrations apply to test only.
- [x] Prevent a stale sync finish from crashing the scheduler;21/21 actual test-backend sync/recovery checks and39/39 security checks pass with the alternate provider.
- [x] Restore existing revoke/delete controls and connection audit in current five-tab setup, and disable archived settings; backend lifecycle33/33 previously verified. Browser lifecycle rerun remains in progress below.
- [x] Latest regression1023/1023 in109 files, plus3 import-invoice checks; isolated final55/55, foundation27/27 and financial47/47. These are separate runs, not one inflated total.
- [x] Official read-only check: backlog0 for approved2027/2028;252 successful invoice operations,252 source IDs,252 provider invoice IDs. No new financial send, no pending50 collection execution, no publication.
- [x] Lifecycle browser reproduced reads of a just-deleted connection; evict its cached overview/details and clear selection before refresh.23 affected tests pass; clean full browser rerun remains in progress.
- [x] Full alternate-provider browser journey17/17 passed: connection, sync, original pickers, scoped policies, saved preview, simulation, reload/replay identity, Excel download,390px no-overflow and audit; zero browser/runtime errors or provider calls. Screenshots inspected. This does not close real-group15/18.
- [x] Clean lifecycle browser rerun (19 Dec): backend 33/33 then browser 10/10 on a fresh fixture with zero browser errors, external calls or secrets; teardown complete. Cause of the earlier unclean run: archived connections still requested `wf_scope_status`, which refuses archived rows; the screen now hides posting/scope/bulk panels for archived connections and marks the cache archived at once.
- [x] 500-source 10/20-user load (19 Dec): after the share-lock staging fix the 20-user case completed 500 journeys and 3000 simulated documents, 0 failed, 0 duplicates, source p95=1509ms, 32 rounds, committed-lost-response recovered by read only; the 10-user case passed earlier with the same counts. Alternate provider, not live Wafeq.
- [ ] Remaining real-role acceptance15/18 needs legitimate target-group sessions; latest-code autonomous deployment and further exact live scenarios await separate approval. No impersonation, scope widening or publication.

## Selected security fixes —18 Dec 2026,22:00 UTC
- [x] Fixed only the nine requested findings: server-derived full-balance checkout, no phone disclosure, membership-derived assistant identity, bank-draft allowlists, approved webhook origins, platform-only organization activation, active-membership teacher visibility, staff approved quick replies, and server-derived staff template variables.
- [x]243 focused tests in23 files passed, including direct PGlite proof for both payment RPCs, the bank allowlist, organization activation and immediate teacher revocation. Latest build OK. All nine active finding IDs were marked fixed; no other finding was changed or ignored.
- [x] Three fixes applied to the test database; the matching VPS payment change is a forward migration only. No real student/payment/document change, provider send, production activation or publication.
- [x] Public guardian/staff sign-in browser checks passed with no runtime/console errors or phone disclosure; screenshots inspected.
- [ ] Positive signed-in owner/staff/guardian visual acceptance requires legitimate sessions; no impersonation or session issuance.
- [ ] Optional SMS fallback for ID sign-in is absent in the current implementation and awaits the owner's separate decision; WhatsApp behavior was not changed by the phone-disclosure fix.

## Final100% acceptance request —18 Dec2026
- [x] Re-run all Wafeq tests plus scheduler/import checks:1014/1014 in109 files. Includes tax/discount, partial payments, draft guard, prepayment, corrections, reciprocal journeys, duplicate recovery, transport errors, permissions and downloads; isolated proof is not live acceptance.
- [x] Repair test-only financial scheduler fallback: non-test backend pauses finance without failing unrelated successful automation;5 new gate/owner/year tests plus shared-worker regression pass.
- [x] Wake the existing scheduler for eligible staged financial work even when other queues are empty; require enabled connected demo scope, nonempty approved years, no blockers/terminal failure and a due retry. Six isolated SQL checks plus the due-filter regression pass; all Wafeq tests1018/1018 pass. Current eligible wake count0 and both legacy blocked operations remain attempts0 with no provider IDs.
- [x] Fresh official GET: first batch invoice DRAFT/balance1000; current backlog0, duplicate successful source/document references0. Four actual unsigned browser checks pass with no page errors or financial writes.
- [ ] Actual authorized owner/accountant/guardian/student display, download and same-org privacy require legitimate sessions; self-session issuance refused for external user-managed Auth. Do not impersonate or widen access.
- [ ] Latest-code autonomous scheduled execution requires an approved continuous isolated deployment and supported scheduler destination; no publication or destination change authorized this turn.
- [ ] Additional live invoice/payment/credit/POS/supplier cases require exact synthetic records, amounts and separate approvals; preserve all existing documents and balances.

## Complete remaining Wafeq integration —18 Dec Riyadh
- [x] Repair the two customer-link readback tests without weakening current payload/persistence proof (fixture now carries the required name/type/phone; 4/4 readback tests pass).
- [x] Add owner-confirmed cursor-paged DRAFT invoice batches for the exact open connection/year, with per-row results, audit and no successful-operation replay.
- [x] Review synthetic0004 and the incomplete legacy synthetic contacts without inventing identity/C-Smart data or touching genuine students (0004 remains review/held with no contact run; incomplete legacy identity remains unchanged).
- [x] Run staged financial recovery in the existing authenticated scheduler, restricted to the opener/open years; latest-code callback proof is covered by worker tests, while live scheduler execution is recorded separately.
- [ ] Close acceptance15/18 with actual isolated authorized role sessions for display/PDF/export and same-org child/branch privacy; retain independent-origin evidence limits (external user-managed Auth still prevents claiming this).
- [x] Live backlog finished: first invoice plus248 batch sends =249 new invoices; all250 pending2027/2028 sources have successful official operations, amount611300 SAR; remaining0, duplicate source/document IDs0. Older blocked operation outside this backlog preserved.
- [x] All Wafeq regression tests1002/1002 and affected checks112/112 passed; initial official DRAFT readback and final source/operation integrity verified. Signed-in browser acceptance remains blocked as above.
- [ ] Publish latest fixes only after explicit approval; autonomous latest-code scheduler and advanced live financial scenarios remain separately unverified.

## Excel student import with intake fields and automatic Wafeq invoices —18 Dec Riyadh
- [x] Expanded the student workbook with intake identity/nationality/address/guardian fields, term choice and per-term due dates; legacy blank terms retain both and blank nationality follows the owner's ID rule.
- [x] Applied term/date choices only to newly created students or placements; caller-bound edit/place/enrollment checks precede the service-only writer, which refuses paid/accounting-linked changes. Re-import skips financial writes.
- [x] Reused the saved-student Wafeq invoice path sequentially, with per-row fee/invoice outcomes and both columns in the downloaded Excel report.
- [x]33 focused tests passed. Actual isolated browser import saved one synthetic student's intake fields and one-term100SAR/due2027-09-15, downloaded the result workbook, made zero provider requests and no browser errors; re-import reused the student and skipped fee/invoice writes. Eight DB readbacks passed. Test orgs retired, no real students, provider sends or publication.

## Invoice academic and guardian fields —18 Dec Riyadh
- [x] Official GET verified12 definitions; shared original year/term mapping supports separate document/line scopes in preview and worker. Future guardian data uses independent fields without notes duplication.
- [x]182 focused tests passed; build OK. Actual read-only0002 preview proved guardian IDs and both term fields, and identified numeric year mismatch; no financial sends, prior-document edits or publication.
- [x] Owner changed the SALES line-item year to TEXT and chose the full original year. Official GET plus read-only0002 preview proved 2027/2028 in cf_M2t4Cp8vFjJkt3xPrxANYV, both term fields and separate guardian fields with no academic blockers; provider writes0, no sends or publication.

## Edit open sending scope —18 Dec Riyadh
- [x] Existing owner switch edits schools/years with saved selections prechecked, cancel and explicit confirmation/reason; one enabled update, never temporary closure.
- [x]15 focused tests passed; build OK. No actual scope change, financial send or publication.
- [ ] Actual signed-in owner editor awaits user check; user-managed Auth session issuance unavailable.

## Sending switch discoverability —18 Dec Riyadh
- [x] Mount existing owner-only posting switch in current Wafeq connection/branches tab; opening page performs reads only. Remove misleading unconditional disabled notice.
- [x]12 focused tests passed; build OK. Database read confirms «اختبار» remains closed; no actual opening, financial send or publication.
- [ ] Owner signed-in switch page awaits user check: user-managed Auth session issuance unavailable.

## Internal receipt preview —18 Dec Riyadh
- [x] Confirmed RC-000024 is the sole stored receipt for the existing500 collection; removed the register's duplicate view control and nested preview path.
- [x] Shared preview labels receipt and collection IDs; equal-amount separate receipts remain separate. No financial write, resend, posting activation or publication.
- [x]12 regression tests passed; build OK. Shared viewer opens one dialog and preserves distinct equal-amount receipts without write RPCs.
- [ ] Owner signed-in page verification unavailable: user-managed Auth refuses session issuance; no credentials requested.

## Saved500 collection for synthetic0002 —closed21:57 UTC
- [x] Confirmed exactly one500 mada collection ad5d07a0-a096-4371-8884-db2de15aa440 on student1c885d90, allocated to existing1000 obligation f301821e; not Kadi. No collection write or reversal.
- [x] Replaced RPC-only finance-table direct reads in collection handoff and original-key recovery with caller-bound sf_get; collect/bank-approve guards remain.30 focused tests passed. Actual authenticated-role read-only transaction: direct SELECT0 rows, sf_get1 matching500, sf_can collect=true.
- [x] Initial GET-only Wafeq proof: unique existing invoice inv_Akdvrb5e85muWvmRWDNArr was SENT, amount/balance1000, journal present; provider writes0. After the approved500 payment its balance is500. General posting remains false.
- [x] Issued original reconciled with both SALES fields and balanced journal; original request/plan/attempt identities unchanged. Existing500 sent once as operation78deea43, official receipt pay_NjqKWZM6RUeE62UaqRijFn; local receipt RC-000024, accounting_confirmed=true. Invoice balance500/PARTIALLY_PAID. Replay returned the same receipt with zero provider calls; official PDF226644 bytes and shared student document visibility verified. General posting stays OFF; no publication or new collection.
- [ ] Signed-in live handoff unavailable: user-managed Auth session issuance refused. Component tests cover recovery, but owner's actual page remains unverified.

## Exact student search —21:29 UTC
- [x] Combined finance search reads into one query lifecycle, restored original hook layout, restarted stale preview;16 focused tests and fresh unsigned browser check passed. Signed-in finance check unavailable.
- [x] Prefer exact Rikaz student numbers over incidental national-ID matches; display the number beside each account.
- [x] Show an RLS-readable exact synthetic match separately from report totals and open its existing finance account.
- [x]15 focused tests passed, including mounted account-screen search/open without payment writes; latest build OK. Authorized browser session unavailable for user-managed Auth; live visual acceptance awaits the owner.
- [ ] Kadi's saved500 correction waits for an explicit reversal decision; do not move it to student0002.

- [x] Existing Demo contact updated by the owner-checked executor and verified by complete GET: same contact, number0002, guardian name/identity, school, year2027/2028, stage and original C-Smart references. Replay reused it without another write.
- [x] Respect current Premium capacity: no field create/delete or upgrade request. Missing contact fields and SALES year are explicitly deferred; ten definitions preserved.
- [x] Existing synthetic outbox marked succeeded only after saved successful run and fresh verified same-contact link; old gateway-review reason replaced with deferred-field explanation.
- [x] Public worker alias reaches stable preview and returns application401 for an unauthorized request. Protected functions remain service-only; no schedule destination or token changes.
- [x]278 focused tests in27 files; legacy approved-draft correction also defers absent SALES definitions with no field writes. Original invoice/PDF and complete journal reads, unauthenticated browser refusals, build and evidence updated.
- [ ] Scheduled current worker end-to-end: protected scheduler credential/destination administration unavailable; do not bypass or run a queue-wide substitute. Current alias reachability is not authenticated dispatch proof.
- [ ] Contact grade/section/relationship/birth/gender and SALES academic-year field: defer until the other plan is connected, per owner. Existing invoice/PDF remains unchanged.
- [ ] Cases15/18: authorized positive role sessions, same-org child/student/branch privacy and complete per-action audit evidence unavailable; independent provider-origin evidence also absent. No real-user permission changes or credential requests.
- [ ] Live full accounting-cycle acceptance: new invoices/payments/journals/refunds and bank operations require separate explicit approval; isolated passes cannot close it. Existing balances/numbers/documents, production and general posting remain untouched.

## Automatic full-cycle verification —16:53UTC
- [x] Reviewed current contact, obligation preview, collection handoff, guarded financial transport and original scheduler runs; no completed financial records replayed.
- [x] Fix missing Premium SALES year/term fields as explicit deferrals; carry notices through multi-line/shared UI. Actual existing1000-source preview read still blocked by policy.D18,financial period,dates and tax identity; no source data changed. Targeted tests pass.
- [ ] Authorized new synthetic student/contact UI creation and automatic follow-up: blocked by unavailable authorized session/current scheduler callback. Do not substitute manual executor for autonomous proof.
- [ ] New Demo invoice and receipt/full-cycle proof: waits for separate explicit approval of an exact qualified synthetic preview; general posting remains false.
- [ ] Current scheduler callback repair: supported external scheduler connection needed for user-managed backend; no hand-authored pg_net HTTP callbacks or authentication bypass. Existing SQL cron kept unchanged.

## Final execution request —17:04UTC, verified17:05–17:08UTC
- [x] Reread existing Demo contact through current executor read path: one contact, ten definitions, saved0002/guardian/school/year/stage. No contact or field writes repeated.
- [x] Identified actual source blockers: obligation due_date and approved price due1/due2 are NULL; student education_tax_citizenship/verified_at/by are NULL. D18 expired2026-12-16 and explicitly covers only prior Aryam10021 operation, not this1000 source. No approved substitute dates/identity/period found; do not extend or backdate that prior approval.
- [x] SQL scheduler succeeded17:02–17:06; latest stored HTTP200 at16:58 processed a reference sync, contacts.completed=0. Current stable public alias rejects missing credential401. This does not establish scheduled latest-code contact/financial execution.
- [x] Confirmed no new financial operations or synthetic collections since17:04, posting=false, protected worker/contact RPCs inaccessible to anon/authenticated.
- [ ] Source qualification waits for authoritative due/issue-date policy, verified tax identity and a scoped approved financial period. No source values invented or balances changed.
- [ ] Positive15/18 sessions remain unavailable: platform cannot mint sessions for this user-managed Auth. Scheduler administration also unavailable through connected services; no credential extraction, impersonation, publication or destination change.
- [ ] Exact qualified invoice/payment approval and autonomous full-cycle evidence remain required; this execution order is not approval to create financial documents.

## Scheduler on latest code without publishing —17:18UTC
- [x] Checked supported options: preview (incl. stable dev link) pauses when idle; published site runs the 09:37UTC snapshot only. No continuous latest-code host exists inside this project without publishing. Scheduler destination and protections left unchanged.
- [ ] Owner decision: continuous isolated host = a separate published copy of the project on the same test database (then repoint scheduler), or publish here. Four finance questions still open (posting on Demo, due date, tax nationality, period).

## Single approved trial (invoice1000 + payment500, synthetic student0002) —17:21UTC
- [ ] Tax identity: owner said Saudi; must be recorded by the owner in-app (wf_tax_identity_set needs owner session; ID format already matches). No raw SQL/impersonation.
- [ ] Due date: owner records it in the price himself; then confirm it reaches the existing1000 obligation.
- [ ] Financial period: no general period. Determine invoice date + correct Demo «الراء» accounting period scoped to this trial only; present for approval before saving. Never reuse Aryam D18; never equate with academic year2027/2028.
- [x] 17:23UTC period review: invoice_date = invoice_due_date = obligation due_date (source date); payment date = collection date. Wafeq «الراء» payload exposes no fiscal year/lock date. D18 is per-school with effective_from/to; Aryam row 14–16 Dec untouched. Proposed trial-only window (due date → payment day, school الضاحية بنات, student0002) shown to owner; NOT saved until approved.
- [ ] After owner records due date in price: check it reaches existing obligation f301821e (due trigger fills only when the fee row is written with empty date) before preview.
- [ ] Owner records Saudi tax identity in card «توثيق أهلية الطالب للمعالجة الضريبية» (Wafeq link page).

## New-student intake wizard —18:16UTC (owner request)
- [x] Test-DB schema: student name_en/nationality/address fields, guardian nationality, service-only student_intake_challenges, RPCs student_intake_verify/_save/_due.
- [x] Wizard (basic data → guardian WhatsApp code → academic data → review → save) opened from the existing «إضافة طالب» button; searchable nationalities; English name suggested from Arabic.
- [x] Owner answers 18:24UTC: due date entered per student; one/two terms decides fees (unchosen term voided); «النوع» from student gender.
- [x] scripts/student-intake-e2e.ts on the demo school: 15/15 (code, refusals, exact-payload save, guardian link, placement, no replay). Fee rules NOT exercised there (no approved price in demo school).
- [x] 19:26UTC: both WATI templates approved; data via Utility rikaz_student_intake_confirm (10 vars, no code), code via Authentication rikaz_student_intake_otp. Real send to the owner-named test phone + verify + save: scripts/student-intake-live.ts 12/12, all four messages DELIVERED.
- [ ] Not done: full browser journey past the code step; fee/due-date rules with an approved price (demo school has none). Owner may remove the leftover «Visit us» wati.io button from the data template.
- [ ] Verify per-student due date / single-term fees on a school with an approved grade price (needs an authorized session or the owner's first real registration).
- [x] 19:32UTC intake wizard: wide layout + % progress on top; display name auto = first + last name; guardian mobile entered with fixed 966 prefix.

## 19:47UTC owner requests
- [x] Tax identity automatic from the student's nationality (owner decision).
- [x] Edit student + guardian data (new fields: nationality, English name, address) from the students page.
- [x] Explain financial period (policy D18) and where to set it.
- [ ] Publishing: owner expects automatic; confirm before publishing.
- [ ] Tests 15 and 18: blocked — need the owner signed in (journey in the preview, then verify from preview request logs).
- [x] Premium Wafeq fields: deferred by owner.

## 20:17UTC owner approved the financial period (الضاحية بنات, «اختبار»)
- [x] Verified in DB: D18 open + approved, 2026-12-14 → 2028-01-16, saved 23:17 Riyadh; audit mapping.save recorded. Note text still the old Aryam wording.
- [x] Read-only preview of obligation f301821e (student 0002): due 2026-12-17, Saudi verified, blockers = none, invoice 1000 SAR DRAFT, VATEX-SA-EDU. Nothing staged or sent.
- [ ] Owner: Wafeq operations → «معاينة المصدر المحفوظ» then «تنفيذ الاختبار المصرح» on the 1000 invoice (saved operation snapshot is still the old blocked one).
- [ ] Then: issue the invoice («اعتماد الفاتورة التجريبية الموجودة» — not verified for this student), record the 500 collection, preview and execute the payment.
- [x] Automatic invoice on student save (owner chose «تلقائي عند الحفظ»): wired, any registrar sends under the owner switch (logged by name); held while sending is closed or year not approved. Real send untested until the 0002 trial succeeds.
- [x] 20:10UTC critical finding fixed: archived gradebooks readable only via live assignment (test DB).

## 20:24UTC owner requests
- [x] Nationality by ID: starts with 1 → SA, otherwise → YE, for students without nationality (المالكي group, test DB).
- [x] Due date 17 Dec 2026: applied to 222 pending obligations of 2027/2028 (all 250 now dated) + their prices, with due_apply events. NOT applied to 128 obligations of closed year 1448/1449 (948,975 SAR): closed-year guard refused; not bypassed — needs owner decision (reopen year or leave).
- [ ] Open general posting: owner answered 20:26UTC «بعد نجاح التجربة» — stays closed (DB check constraint forces it off, no enable path exists) until the owner sends the 1000 invoice + 500 payment for student 0002 and both succeed; then build the owner-only enable path.

## 20:34UTC owner requests (after his own execute attempt failed: policy_or_dependency_missing — saved preview was stale)
- [x] Execute button refreshes the saved preview itself before resolving (unit-tested; real click by the owner still pending).
- [ ] Trial for student 0002: invoice 1000 → issue → payment 500 → show receipt (owner session sends; verify after).
- [x] Owner-only posting switch built (wf_posting_set + _wf_posting_guard + approved years + worker year filter + UI card in Wafeq connection overview); direct write refused (verified). Still OFF.
- [ ] After the trial succeeds: owner opens the switch for 2027/2028 on «اختبار», then send remaining invoices (250 dues) and verify. Switch UI not yet seen in the browser on the owner's org.
- [x] «إضافة ربط جديد» shows the chosen service's fields directly (browser check 5/5 on the demo owner; saving a real Wafeq connection not exercised).
- [ ] Intake form: automatic invoice issue (+ payment) from add-student — waiting for the owner's answer on how the invoice/payment should be triggered.

- [x] Wafeq refused the 1000 invoice (HTTP 400): cause = mapping tuition item removed in Wafeq; worker now uses the approved per-grade item, holds any invoice whose item is removed, and logs rejected field names.
- [ ] Owner: press «اعتماد إعادة إرسال واحدة» on the 1000 invoice, then «تنفيذ الاختبار المصرح»; then the 500 payment; then open the sending switch for 2027/2028.
- [x] Transport «round_trip» linked to DHG-TRN-RT-BASE for 2027/2028 (owner said yes, Dec 18 00:11 Riyadh); 2/2 transport invoices covered.
- [ ] Pre-existing: 2 failing tests in src/test/wafeq-phase2-link-readback.test.ts (unrelated to this change).

## 20 Dec 2026 — Excel student fees outside test backend
- [x] Remove only the local-fees test-URL restriction; retain caller edit/place/exact-year checks and all Wafeq sending gates.
- [x] Stage VPS parity migration with the service-only protected writer; no production application or data modification.
- [x] Backend, isolated SQL, parser and invoice regression: 56/56 across 6 files; latest build OK.
- [ ] Production activation: awaits separately approved deployment of application and VPS migration; genuine import acceptance not available here.

## 20 Dec 2026 — student role reconciliation (test only)
- [x] Display labels, attendance approval UI and role regression.
- [x] Effective approver routing for escalation/pickup/delegate/tick, isolated role tests and cleanup.
- [x] Review placement parity read-only; preserve current grants/denials.
- [x] Arabic findings, before/after matrix, evidence and limitations.
- [ ] Production definition comparison: needs a read-capable production connection; no production writes or publication authorized.
- [ ] User acceptance before any behavior/misconduct development or next phase.
- [x] Mixed vice+other role no longer opens attendance approval/gate; tick-status hidden from view-only. 38/38 isolated, 58/58 UI, vice-att 11/11, placement 24/24, perm6 20/20.
- [x] lesson-att fixture repaired; final expanded run 56/56 incl. 3 browser sessions and substitute read fix (test-only migration). Historic vice daily administrative exception documented separately, awaiting a policy decision.

## 20 Dec 2026 — daily attendance verification continuation (test only)
- [x] Repair isolated lesson-att fixture; 56/56 final, 3 browser accounts and official-row readback.
- [x] Classify 1724 security notices in Arabic report + CSV; 340 INFO/1384 WARN; 530 separate performance notices. No general fixes.
- [x] Role regressions 38/38, vice 11/11, placement 24/24, perm6 20/20, focused units 27/27; updated final report.
- [ ] Historic vice administrative daily correction/missing-student routing: waits on independent owner policy decision; diagnostic only, no policy changes.
- [x] Owner approved keeping current vice placement unchanged; no publishing or production writes.

## 20 Dec — Excel issuance / recorded settlement / official Wafeq documents
- [x] Excel import creates dues only; imported dues are held (flag + queue trigger) until «إصدار الفواتير».
- [x] «إصدار الفواتير» for selected students: preview (new/existing/stopped), draft simulation only; real issue button waits for owner approval.
- [x] Payment path uses existing invoices only; enabled worker approves a draft then pays; three separate states per collection.
- [x] Payer name (default guardian, saved payers, frozen on receipt), priority distribution, overdue row (browser 6/6 desktop+390px).
- [x] «حسابات الطلاب ← الفواتير», Rikaz-design official receipt and statement (print/PDF/Excel).
- [x] Tests: full suite 2708 passed, 1 unrelated pre-existing failure (mobile-login-cors); Wafeq read-only comparison 25/25 (46 GET, 0 writes).
- [ ] Not exercised: real draft issue / real invoice approval on payment (needs separate sending approval); bank-transfer browser journey; invoice register in the browser (no session for a Wafeq-linked school).
- [ ] Wafeq payment read returns no receipt number, customer name or payment-method name: owner decision needed on which official field is the receipt number.
- [ ] Production: migrations applied to the test backend only.

## 21 Dec — collection dialog organization
- [x] Clear summary cards, separate fee/payment panels, fixed actions and contained scrolling.
- [x] Carried fees only derive from previous-year carry records; current-year past due dates no longer receive carry priority/badge.
- [x] Payer dropdown before selected read-only field, explicit new-name entry/save; cash reference opt-in, non-cash/evidence reference visible.
- [x] Focused tests 38/38; isolated real-component browser desktop/mobile passed selection/save, carried allocation, reference visibility, excess block and fit. No actual collections/provider writes.
- [ ] Published/signed-in operational acceptance awaits separate approval/access; not published.

## 21 Dec — Wafeq-only statements and receipts
- [x] Replace shared local statement entry with a direct authorized Wafeq reader for staff/family/selected students.
- [x] Route receipt display/printing to Wafeq only; retain internal collection recording and permissions unchanged.
- [x] Resolve descriptions from exact official journal/invoice references and test missing/ambiguous cases.
- [x] Full regression1270/1270 in137 files; latest focused157/157, browser desktop/mobile and Excel download, build OK; no financial sends, production changes or publication.
- [ ] Real signed-in user navigation and production availability are unverified; test-backend reader remains test-only, no publication authorized.

# Wafeq receipt register —21 Dec2026
- [x] Verified technical-ID fallback and exact tuition/payment wording from Wafeq (13 GET, no writes).
- [x] Corrected diagnostic lookup: Jawhara has csmart_no9277 and empty student_no in Dahia girls; live Wafeq read returns one500 payment, no filtered-out payments, statement9900 matched (8 GET, no writes).
- [x] Direct authorized Wafeq receipt register, automatic bounded reads, searchable by student/guardian/receipt/student number, no student prerequisite.
- [x] Full1220/1220 in133 files and focused31/31; desktop/mobile isolated browser search/detail/long-reference passes; evidence and signed-in/printing limitations documented.

## 21 Dec — Jawhara receipt verification
- [x] Exact student/contact live comparison, no financial writes or scope widening.
- [x] Show canonical C-Smart number when legacy number is empty; direct Wafeq statement entry beside receipt.
- [ ] Verify user-visible missing receipts in the signed-in/published screen: no session available; compare missing official receipt numbers and selected school/connection.
- [x] Focused11/11; isolated desktop/mobile canonical-number search, receipt and same-connection statement checks passed; platform build OK.

## 21 Dec — Receipt-only rows and complete comparison
- [x] Remove rejected statement button from receipt rows; retain receipt-only actions and canonical number.
- [x] Live complete current-connection comparison:9 payments, all linked and readable;5 real-student payments and4 synthetic payments intentionally excluded by existing isolation. All belong to Dahia girls.23 GET, no writes.
- [ ] User screenshot discrepancy: current signed-in/published school/organization cannot be verified here; needs the two current receipt-list images or missing official references. No scope widening or test-data exposure.
- [x] Focused11/11; desktop/mobile isolated browser passes no statement button, receipt detail and four search paths; build OK.

## 21 Dec — Nasser receipt fields and cached list
- [x] Live Nasser9152 read: posted500 on21Dec; same authorized receipt visible; blank reference and customer/account IDs. Expanded GET returns actual customer/account names.
- [x] Expand customer/account/journal for authorized receipt detail, preserve exact ownership/allocation/read checks.
- [x] Session/capacity/school-scoped2-minute freshness and10-minute in-memory retention; settlement invalidation/manual refresh retained.
- [x] Focused26/26, cache remount/invalidation verified; live expanded detail and original PDF source verified. Desktop/mobile original render/download checks passed; actual signed-in navigation still unavailable.
- [x] Original authorized Wafeq PDF verifies SYS-CUS-PAY-10/customer/paid-through account116. Shared receipt viewer renders and prints that original instead of reconstructed missing fields; JSON reference stays blank, no invented legacy ID.
- [ ] Signed-in user receipt-register visibility remains unverified (no session).

## 21 Dec — Complete receipt-register loading
- [x] Advance automatic pagination whenever a new page is appended, not only when fetching flags change; discard old-format cached partial pages with a versioned key.
- [x] Discover verified links in batches of100 RLS-readable school students. Owner fast path enumerates the complete authorized Wafeq payment index and reads documents only for exact paying contacts; delegated readers keep individual-student fences.
- [x]43 focused tests passed;259-student/three-page regression returns all5 receipts including the final student; cache navigation, four searches and refresh passed in desktop/mobile isolated browser.
- [x] Renewed live GET-only comparison:9 Wafeq payments,5 real-student receipts and4 isolated synthetic receipts, no unlinked or filtered-out real payments;23 GET, no financial writes.
- [ ] Actual signed-in/published receipt screen remains unverified: user-managed Auth cannot provide a sandbox session. Not published; no additional screenshots or credentials required for the code correction.

## 21 Dec — Rikaz receipt design and stable fast reads
- [x] Render verified Wafeq receipt data in Rikaz design, retrieve official serial without substituting references.
- [x] Cache complete register and receipt reads across navigation; remove progressive list presentation and repeated detail reads.
- [x] Label SAR below amounts as ريال سعودي; standardize Western digits in formatting across pages.
- [x]123 focused tests and isolated desktop/mobile rendering, printing and actual PDF downloads passed; financial writes and scope unchanged.
- [ ] Actual signed-in screen and provider latency cannot be checked: user-managed Auth supplies no sandbox session.

# Receipt settlement supplement —21 Dec2026
- [x] Add exact linked frozen payer/payment details and per-fee description without replacing official Wafeq facts.
- [x] Add blank stamp/signature space shared by screen/print/PDF.
- [x] Focused receipt regressions and isolated desktop/mobile screen/print checks passed; no financial writes or publishing.

## Receipt layout correction —21 Dec
- [x] Remove invoice table and rejected settlement copy; rename signature while preserving verified payer/fee details.
- [x] Show explicitly current remaining Wafeq invoice balance on both receipt display/print paths; incomplete reads remain unavailable, never zero.
- [x] 46 receipt regressions passed; isolated desktop/mobile rendering and A4 print checks passed. Actual user session/live balance not checked; no financial writes or publishing.

## Receipt visual refinement —21 Dec2026
- [x] Shared Rikaz receipt template: prominent payment/current balance strip, clear student/payment panels, quieter dividers, organized fee table and signature/stamp areas; source facts and conditional supplement unchanged.
- [x] 15 receipt regression tests pass; isolated desktop/mobile rendering without horizontal overflow and A4 print checks pass. Synthetic fixture only, no live signed-in account acceptance or publication.

## Receipt formal layout —21 Dec2026
- [x] Move amount summary below student/payment/payer data and fee breakdown; restrained formal borders, white section headings and pale payment total.
- [x] 15 receipt regressions pass; desktop/mobile checks prove details and fee breakdown above amounts, no horizontal overflow, and A4 print fits one page. Synthetic fixture only; live account not exercised.

## Receipt fee statement correction —21 Dec2026
- [x] Always-visible fee statement: exact settlement lines first, otherwise exact linked Wafeq invoice descriptions and payment allocations; unknown types explicit, mixed-invoice allocations never split by guess.
- [x] Redesigned formal receipt with clearer type, flat data sections and prominent statement, totals below details.19 tests pass; two source cases on desktop/mobile and one-page A4 verified. Live user receipt not exercised; no financial writes or publication.

## Receipt table typography —21 Dec2026
- [x] Removed rejected invoice explanation; clearer fee table with15px descriptions,20px paid amounts and36px total/34px remaining; source values unchanged.
- [x]19 receipt tests pass; desktop/mobile verify removed note and15/20/36px fonts; linked and external-source receipts fit one A4 page. Synthetic fixtures only, no live receipt acceptance or publication.

## 21 Dec 08:06 — manual-invoice continuation
- [x] Receipt: caller-RLS student/guardian identity (leading zeros kept, guardian separate from payer, several/denied guardians never guessed), exact two-decimal money, matching «غير مكتملة» with named missing field. 4 new tests, isolated browser 1280/390, one A4 page.
- [x] Excess as student credit: preview (received/allocated/credit), sf_collect extension applied to the test backend only (600 = 500 allocations + 100 credit, same-key replay = one collection, bank review carries the full amount, receipt snapshot keeps credit_amount). 6 PGlite tests, isolated dialog browser check 4/4.
- [x] Contacts/discounts/credit notes: existing paths re-run unchanged inside the 1311/1311 Wafeq + student-finance suite (142 files); no new provider write.
- [ ] Credit confirmation is blocked on «اختبار»: no approved D10 (remainder mode) or D22 mapping exists; the owner must approve it in accounting setup. Not invented here.
- [ ] Wafeq-side credit display for a real 600/500 collection needs an actual send (separate approval); statement already shows Wafeq «دفعات غير مخصصة».
- [ ] Signed-in browser acceptance (Excel upload, manual issue, two-student invoices, transfer journey): user-managed Auth cannot issue a sandbox session.
- [ ] Production: db/sf-collection-excess.sql not applied; not published.

## 21 Dec — Layla9309 missing receipt
- [x] GET-only Wafeq proof: 1000 payment dated today; existing authorized student-document path returns it with no scope/error notice. No new payment sent.
- [x] Correct stale cached absence: 60-second mount/focus freshness with retained rows and immediate navigation reuse; actual refresh bypasses old student-document cache.
- [x]14 focused tests and isolated browser regression pass; actual app sign-in limitation confirmed. No publishing or financial/source changes.
- [ ] Actual signed-in screen remains unverified; requires the user's existing session.

## 21 Dec — Payer name visibility
- [x] Confirm live frozen payer names: 100.00 = ام ليلي;1000.00 = جاسم محمد رشيدان; exact successful operations and GET-only supplement verified.
- [x] Display/search frozen payer in register and account receipt list; shared model prefers verified settlement name, preserving earlier receipt names and unchanged selection.
- [x]31 focused tests and isolated browser payer cells/search/receipt-template checks pass. No payments or publication.
- [ ] Actual signed-in screen remains unverified; requires user's existing session.

## 21 Dec — Alternate student receipt detail
- [x] Correct omitted payer field in existing «عرض سند وافق» detail path; place a single clear name in top Rikaz receipt payment panel.
- [x]31 focused tests and isolated browser checks exercise both detail/template buttons for both frozen payer names.
- [ ] Actual signed-in/published screen unverified; user's current screen or session is required. No publication or financial writes.

# Receipt payer source correction —21 Dec2026
- [x] Confirm actual saved9309 names, matching operations and private-table read restrictions with SELECT-only inspection.
- [x] Replace unauthorized table reads with existing caller-authorized finance RPCs; preserve exact linkage, permissions and settled records.
- [x] Check collection save, both receipt handlers, register/search, account cards, student cards/details and screen/print/PDF template; refresh old account/register cache keys.
- [x]36 focused tests and RPC-derived isolated browser card/detail/template checks pass.
- [ ] Real signed-in/published acceptance unavailable: user-managed Auth refuses session issuance; publication still waits for separate approval.

# Project monitoring —21 Dec2026
- [x] Verify false Wafeq stops and supplier-search dirty capture in the current code.
- [x] Limit status reads to on-demand and tracked Wafeq journeys; separate filters/simulation from editor drafts, manage document proposal lifecycle.
- [x]61 regression tests (32 directly focused) and isolated browser supplier search/simulation, proposal save, on-demand neutral/tracked payment checks pass; evidence recorded.
- [ ] Actual signed-in journey unavailable; requires existing user session.
- [ ] Monitoring finding status cannot be claimed/resolved outside the Lovable editor.

# Sanad fee-summary fault —22 Dec2026 (test only)
- [x] Cause proven from preview/gateway/audit/session records: platform admin without a membership row was refused before Gemini; thrown refusal surfaced as a connection failure.
- [x] Entry mirrors is_org_owner + memberships; refusal returned as a clear reply; session/refusal/connection messages separated; Gemini and RLS unchanged.
- [x] vitest 42/42, real-Gemini read e2e 14/14 twice, local signed-in browser 4/4, fixture removed.
- [ ] Platform admin's own screen and totals on a real school need the user's session (no sandbox session for user-managed Auth; synthetic students are excluded from sf_dashboard).

# Platform-wide audit —21 Dec2026
- [x] Review latest build/runtime evidence, public desktop/mobile pages, signed-out route guards, unsigned integration endpoints, basic security, dependencies and external database advisors.
- [x] Identify the obsolete mobile-login privacy test expectation and correct it without changing the public response or weakening origin checks.
- [x] Final whole-platform rerun: 2784 passed, 0 failed, 8 skipped external-acceptance cases, 349 files; recorded in docs/platform-audit-2026-12-21.md.
- [ ] Deep security scan requires the Lovable editor; not started outside it.
- [ ] Positive role journeys and external-provider acceptance need legitimate sessions and isolated approved fixtures; no impersonation or production writes.

# Audit items 4 and 5 —21 Dec2026 (test only)
- [x] Read current year queries, installed SQL and test data; preserve historical balances and integration policies.
- [x] Shared caller-bound available/allowed years and retained explicit branch selection; Finance, home, transport, school picker, setup and multi-assignment reuse it.
- [x] Test-only read RPC applies reference/status/school/date/type filters before count/paging; all matching Excel pages, typed values, incomplete export refusal.
- [x] Isolated signed-in browser 8/8 (two synthetic branches, 2027/2028), live test-backend 15/15, real-SQL search beyond first 50 (121 rows) and typed Excel; fixture retired. Not exercised with a real owner/accountant account or on real Wafeq operations in the browser.
- [ ] Production promotion/publication requires separate approval; do not start other audit items.

# Audit items 9 and 10 —21 Dec2026 (test only)
- [x] Full ESLint first completed run: 1701 files, 76709 errors (72090 formatting / 4619 other rule violations), 320 warnings, no fatal parse errors. Profile identifies Prettier as 98.7% of rule time. Generated/cache/vendor exclusions verified; rules unchanged.
- [x] Correct four recent explicit-any violations and format only the recent audit-years script; lint 0/0, unchanged transpiled runtime AST 1/1. New lint-scope tests 17/17. Final whole-project result still being recorded below; old source debt is not silently fixed or hidden.
- [x] Reconcile v8, HR handoff/historical inventory/execution log and homework brief with approved finance/HR/transport scope; retain dated evidence and separate Demo acceptance from production activation.
- [x] HR performance 39/39: RLS-bound employee read limited to the current school and two review event keys. Legacy query returned 1000/3004 notifications (both events happened to be present this run); historical failure not literally reproduced. No runtime/SQL change.
- [x] Browser 8/8: public join/tracking invalid-link states and five signed-out guards with awaited URL assertions; no page errors. Legitimate signed-in acceptance unavailable (external Auth session issuance refused).
- [x] Final full ESLint after corrections: 1701 files, 76644 errors (72029 formatting / 4615 other), 320 warnings, 0 fatal, 0 non-format errors on lines changed on 21 Dec. HR performance rerun 39/39; build OK. Details: docs/platform-audit-items-9-10-2026-12-21.md.
- [ ] Lint still fails: legacy formatting (98.8% of rule time) and 4615 legacy rule violations need a separately approved staged cleanup; 6 rules-of-hooks, 3 constant-condition and 2 unsafe-finally cases deserve individual review first.
- [ ] Signed-in acceptance of the six reorganized pages needs a legitimate session; production/Wafeq activation and publication need separate approval.
