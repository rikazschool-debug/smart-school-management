# Rikaz — Closure log (packages 2 + 3 + class groups)

## 2026-12-25 — Production integration setup and controlled reads

Two VPS migrations only. The first stores revision-bound C-Pay merchant profiles with scoped encrypted credentials and audit events. The second restricts Wafeq production approvals to explicit manual reads and resets stale OAuth credentials. The cloud demo and test provider remain independent. No external receiver or finance worker is enabled. Release checks include the live-read, merchant, SQL isolation and production view tests. The live C-Pay API contract, receiver and Wafeq posting require independent validation before money movement.

## 2026-12-24 — Integrations on the VPS

Separated read-only C-Pay administration and Wafeq status from sandbox operations. A failure of the shared WATI/Maqsam status request no longer hides independently authorized service cards. Added a local wordmark fallback for missing hosted C-Pay artwork and production/sandbox regression tests. No migrations or deployment steps.

## 2026-12-24 — Fresh Axios advisory and clean-checkout verification

- The exact-head CI audit found GHSA-26pv-57r2-4g6r in Axios 1.21.0 through Agora's dependency graph. Pin the compatible 1.22.0 fix, published more than 24 hours ago, without an audit exclusion or minimum-age exception. Audit now runs before the expensive database replays; every original check remains required.
- The callback harness stages reviewed source in its disposable image filesystem, preserving the clean host checkout and using the image's frozen dependencies. It must not depend on a workstation node_modules link. All listeners remain in the network-none QA namespace, with independent synthetic credentials.

## 2026-12-24 — Independent C-Pay build preparation

- Passed the same pinned Bun 1.5.0 app-dependency build argument in the uninstalled C-Pay review template. The immutable production Dockerfile and bank package's 1.3.11 tool remain unchanged. The handoff now validates Compose quietly, avoiding resolved secret output. This prepares an isolated build only; no service, DNS, certificate, original database or provider changed.

## 2026-12-22 — C-Pay official protocol and isolated handoff
- Adopted the official single product HMAC key with lowercase hex64, signed alphabetical financial Callback JSON, Webhook 17/18 and mandatory Payment Inquiry 7/8 before collection. Status 10 alone is paid; 3 is approved without collection; 4/7/13/14 are rejection/refund/not-paid states. Refunds remain reconciliation-only, preserve the original receipt and never execute accounting or refund writes.
- Test-only merchant/order/student/invoice/school matching, amount/currency/transaction checks and replay prevention stay inside `_pg_confirm` and its existing owner/activation/revision/amount guards. No Wafeq sending, parallel ledger, real payment or school activation.
- Test database functions `_cpay_test_notification_order`, `_cpay_test_confirm` and `_cpay_workspace_read` are service_role only with explicit REVOKE. No new browser grant.
- Registration copy now emits exactly `Merchant Name`, `Email Address`, `Phone Number`, Webhook URL and Callback URL from the saved merchant, without keys or substitute contact data.
- Evidence: 145/145 focused tests; 9/9 isolated browser groups covering six sections, save/copy/test/inquiry, Arabic/English and 390px mobile; build OK. Browser correction caught and fixed the two registration labels; no page-level mobile overflow after the real Tailwind styling was applied.
- Prepared `infrastructure/cpay-test/CODEX-HANDOFF.ar.md` and runtime review files. Not closed: server inspection, approved deployment, TLS/external access, Sandbox credentials and real-provider acceptance. No DNS modification or production publication.

## 2026-12-22 — C-Pay Hostinger receiver preparation (not deployed)
- Prepared independent Compose/environment/Nginx review files reusing existing Node/Nitro runtime and C-Pay handlers; test backend pinned, no production network/env, proxy path allowlist, no signature/query logs.
- Read-only banking resolution returns 2.25.3.1, not proof of C-Pay hosting. No SSH or Hostinger connection available; server inspection, DNS destination, resource/cost approval, Docker/Nginx startup and external HTTPS remain unverified. No deployment, DNS/database changes, certificates, payments or Wafeq sending.
- New configuration checks: 12/12 static assertions (YAML, pinned test backend, loopback port, separate env, container permissions, route allowlist and TLS) pass. Docker/Nginx are unavailable here, so runtime/TLS issuance was not exercised. Latest platform build OK; previously successful payment tests not rerun.

## 2026-12-22 — Sanad native academic writing (test only; incomplete stage)
- Preserved Gemini, the existing chat, collection/payer/receipt/placement paths and original role authority. New academic writes use caller-owned persisted 15-minute previews, exact payload/snapshot, canonical procedure validation in a rolled-back subtransaction, then independent real execution and authorized readback. New writes require active synthetic test sandboxes without Wafeq connections; no direct assistant table writes, production activation, publication or financial provider send.
- Actually exercised homework create/edit/publish/published revision, grade/history; exam draft/edit/publish/preliminary/review/approve/result publication; daily attendance/approved correction; individual local promotion to 2027/2028 and two-school internal transfer/acceptance. Model-facing schemas derive from the same input validators, avoiding omitted exam count while retaining partial, reasoned published amendments.
- Evidence: previous Sanad path **49/49**; real-Gemini academic action journey **109/109**; substitute/manager/concurrent-confirmation/year-revocation/capacity/selection/private-dispatcher boundaries **20/20**; focused Vitest **41/41** in 6 files. Combined role evidence covers 9 distinct roles and two isolated schools; it is not all-platform role certification. Zero Wafeq operations. Final real Gemini browser **9/9**, desktop/mobile screenshots inspected, no page errors; scoped ESLint **0/0** and latest build OK. Cleanup readback: memberships/previews/audits/provider operations=0; 20 shared test accounts parked, active fixture accounts=0; immutable financial history retained. Details in docs/sanad-academic-writes-2026-12-22.md.
- Initial failures: full published-revision payload had to become the native partial change plus note; generic model tool omitted required count (24/2 stopped run); an erroneous fee assertion assumed no enrollment-triggered tuition. Corrected contracts/expectations, never native authority or financial behavior. Promotion now compares original fee IDs/amounts exactly before/after/replay.
- Not complete: guardian-confirmed new-student intake, atomic reusable general student edit, cross-school promotion approval journey, timetable/substitution/duty/counseling writes, general academic export, HR/transport scope and production. Substitution is tested as attendance authority, not added as a new assistant action. Details and remaining acceptance: docs/sanad-academic-writes-2026-12-22.md.

## 2026-12-21 — Sanad Gemini and academic continuation (test only)
- Extended commit 056159486 without rebuilding the chat or duplicating the successful collection path. The inspected executive agent was using GPT-6 Astra; it now uses workspace-listed Gemini 3 Flash Preview through the Gateway SDK Chat Completions stream. Automation’s separate Gemini registry-draft path is untouched.
- The server derives role labels from live memberships and restricts organization/school/explicit year. School/year overrides and unavailable years are refused. Attendance uses the selected year’s actual dates; student homework uses active targets. Family outputs omit unnecessary national ID/contact fields and children outside the selected group. Added authorized section/placement/published-active-timetable reads and existing restricted guidance statistics, never private case reads.
- Added sanad_placements guarded invoker facades/private helpers on the test database only. Independent confirmation calls canonical student_place and reads back enrollment. Synthetic active sandbox, original permission/year authority, stale state, availability, expiry and capacity are rechecked. Retries return the original enrollment. No role defaults, vice placement, student intake/WhatsApp, existing finance/Wafeq source or sending gate changed.
- Final evidence: isolated RPC/tool journey 49/49 (8 roles, 2 branches, linked guardian and other-family denial, permission and availability revocation, capacity rollback, stale/expired preview, action ownership/replay, existing 100.00 collection/payer/receipt and zero Wafeq operations). Targeted Vitest 32/32; final real Gemini browser 8/8 (explicit scope, tool search, preview, no pre-confirm write, mobile card, actual placement/readback, no duplicate button, new chat, no errors). Scoped ESLint 0/0; latest build OK. Initial failures were test assumptions/fixtures: vice already allowed, flagged synthetic student intentionally hidden from guardian, service identity unable to change owner-only year design; no policies widened to make them pass.
- Cleanup verified: final synthetic org retired, 0 memberships, 0 placement previews, 0 Sanad audit rows, 0 Wafeq operations. Immutable financial history preserved; test users released. Not published.
- Not complete: student intake/edit/promotion/inter-school transfer, attendance/homework/exam/grade/timetable/substitution/duty/counseling write tools and academic exports; comprehensive transport/HR reads. Attendance/homework/timetable fixture reads had no populated academic records, so populated-result acceptance is not claimed. Guidance small-cell and full teacher/historical-year matrices remain uncertified. New finance/HR/transport writes and any production activation require independent approval. Details: docs/sanad-continuation-2026-12-21.md.


## 2026-12-21 — Sanad scoped agent and confirmed synthetic collection (test only)
- Replaced the floating Sanad chat with the AI Elements conversation, message, prompt-input, tool and shimmer primitives. Composer focus returns after a response; the dialog stays within a 390px viewport; new chat clears transient messages; no persistent chat table was added.
- Sanad uses the AI Gateway Responses stream and explicit tools for student search/account/family/attendance/homework/school-finance reads and collection preview. Tool traces expose status and bounded summaries rather than silent execution or unrestricted record dumps. Read calls run with the caller's RLS-bound client; no admin key is used.
- Exact student_no/csmart_no matches are returned before name matches. Finance previews reuse sf_get obligations, distributeCollection, sf_my_channels/channelSelection and sf_payers_for; they retain the entered payer name separately from guardian identity and refuse excess without a credit decision. No student/attendance/homework/timetable/transport/HR write tool or general export tool was claimed.
- Added sanad_actions/sanad_audit, private prepare/execute helpers and SECURITY INVOKER public facades on the test DB. Confirmed execution is durable/idempotent and reuses sf_collect/sf_transfer_submit only for synthetic students in an active synthetic sandbox with no Wafeq connection. Replay returns the original result without duplicating payment. Real students are preview-only. Wafeq automation, mappings, documents and sending are untouched.
- Evidence: scripts/sanad-agent-e2e.ts = 14/14, including a real 100.00 cash collection, exact stored payer and receipt snapshot, same-key replay, one collection only, non-synthetic preview denial, outsider denial, persisted audits and zero Wafeq operations. Browser = 7/7 with real model tool calls, exact 100.00 preview/payer/fee lines, no real-student execute button, keyboard focus, mobile bounds and no page/console errors. Targeted Vitest = 31/31. Latest build entries OK; final private-schema migration introduced no new linter warnings.
- Not covered: execution from the browser for a synthetic student (covered by the real RPC journey), non-finance write modules, persistent conversation history, live/Wafeq sending and production activation. No production data, login flow, permission default or publication changed.


## 2026-12-19 — Wafeq usability continuation (preview only)
- Existing connection shows «جاهزية ربط المدرسة» with independent connection/read/link/mapping states. All-schools asks for individual selection, never a failed link. Selected linked-school message and action update from returned data; posting remains separate in the shared header. Full guide stays on first setup/explicit steps; step4 opens accounting and step3 opens the exact branch record.
- Exact repair links reuse the current authorized catalog and saved mappings. General extra revenue, opening receivable, bank payment and both distinct sibling-discount keys open their own scoped editor. No account default, save or approval on opening. Unavailable/ambiguous sources do not open another mapping. Duplicate same-key/school/reason rows deduplicate only in display/count; separate discount identities retain a reference description. Return preserves connection/school/filters; route updates avoid forced scroll resets, but exact prior list-scroll restoration across all device histories is not proven.

| Function | Canonical destination / existing editor | This turn evidence |
| --- | --- | --- |
| Methods/outlets/default commissions/dated settings | Finance → Setup/follow-up → Collection methods/outlets | Cash and Mada links now open exact outlet editor directly; return opens base-method Wafeq mapping |
| Payment mapping | Wafeq → Accounting setup → Collection linkage | Row displays school/method/outlet, operational account separately, mapped account and state; direct mapping link |
| General extra fees | Wafeq → Fees/services/items → mapping editor | Exact revenue.extra source, no default account/save |
| Opening receivables | Wafeq → Accounts → mapping editor | Exact receivable.opening source |
| Bank mapping | Wafeq → Collection linkage → mapping editor | Exact payment.bank source |
| Same-name sibling discounts | Wafeq → Accounts → mapping editor | discount.first/discount.second isolated keys remain distinct |
| Cash sessions / POS settlements | Existing boxes/settlements views | Existing independent tools retained; no new duplicate editor |
| Dues initialization and missing dues | Existing single initialization destination with two modes | Prior unified destination retained; branch payment links independent |

- Read-only before/after connection «اختبار» b95a27b8-6adc-4f04-b752-1b8e1d7850f5, organization «الراء» org_jCBmR86vFM3esU: Demo/connected/revision1, fixed read approval through2027-01-13, sync enabled and financial posting enabled,4 links/15 mappings/5 methods/1 outlet. All recorded fields including last_sync_at identical this turn. No secrets in report. Baseline SELECT-only; no provider calls or configuration writes.
- Final regression:1234/1234 across131 files (all Wafeq+affected finance/collection files); first full run exposed one old callback expectation, updated to include optional method/outlet identities, then full rerun passed. New exact-editor test proves opening has zero save/state-change/catalog requests with seeded authorized source.
- Browser17/17 on actual current components at localhost8080 in isolated seeded Router: all-schools/selected school, five repair keys and returns, readiness completion update, unlinked branch draft, first connection auth-specific fields, cash/Mada direct editor roundtrips, unsaved school-switch refusal, expiry/error simulation, restricted accountant unknown payment,390px RTL/no overflow and keyboard sidebar. Final screenshots inspected. Zero unseeded app requests and zero provider requests. These are component/URL acceptance, NOT live authenticated role acceptance.
- Actual protected finance page redirects unsigned caller to sign-in without page errors. Self-session issuance again refused by user-managed Auth; five live preview findings were not read or clicked through an authenticated session. No credentials requested, no live settings saves. Preview served the changed component source and rendered new readiness/editor states; exact remote deployment commit identity not claimed.
- Limits: existing page-local search/exports and returned-event-only timeline unchanged; no independent per-outlet Wafeq mapping added. First connection/branch creation and financial approvals remain isolated existing tests, not live saves. No production publication; waits for separate approval. No new editor duplication removed this turn: prior canonical channel/dues consolidation retained.

## 2026-12-18 — Final100% request verification
-1014/1014 tests passed in109 files: all current Wafeq files, shared automation authorization and student-import invoice handoff. Five new financial gates test non-test pause, owner refusal, unapproved year, missing opening owner and revoked opener; shared scheduler regression proves unrelated successful work still returns200 when financial processing is paused.
- Fixed a newly found integration fault: runScheduledWafeqFinancialWorker previously threw outside the test backend, which caused handleAutomationWorker to return503 after successful unrelated work. It now returns an explicit disabled result without database/provider calls; invoice batch writes still reject non-test execution. No production database change.
- Fresh official GET of inv_P4uvgpdYrUXSs4do4SWQ9p confirms DRAFT/balance1000; current approved-year backlog0. Connection-wide successful invoices252, duplicate source IDs0/provider IDs0, one old blocked operation unchanged. All checks this turn were read-only at Wafeq.
- Four actual Python Chromium checks pass: both protected financial pages redirect to sign-in; both public/internal worker paths reject unsigned POST401 without work. No page errors. Self-session command again refused external user-managed Auth; positive signed-in15/18 checks not claimed.
- cron.job read confirms existing rikaz-automation active each minute; this is scheduling configuration, not proof of latest-code callback completion. No scheduler secret, destination, publication, new payment or document changed.
- Full live acceptance remains BLOCKED by legitimate role sessions, approved continuous latest-code hosting and exact separate advanced financial trial approvals. Test counts are not a100% completion certificate.

## 2026-12-18 Riyadh — Wafeq remaining integration repair
- Reproduced the two customer-link readback failures: the isolated fixture omitted name/party_type/phone required by the existing exact persisted-payload comparison. Corrected the fixture only; the production readback guard was not weakened. The focused link/registry/worker/switch run passed30/30, and the expanded affected run passed56/56 across10 files.
- Added owner-confirmed `getWafeqInvoiceBacklog`/`sendWafeqInvoiceBatch` over the existing authenticated server-function boundary. Exact demo connection, owner/manage authority, approved year and school links are rechecked; cursor pages contain at most10 DRAFT invoices, official successes with provider IDs are reused, failed/incomplete sources return public review codes, and each batch is audited. Added `WafeqBulkInvoices` to operations with confirmation, reason, progress, stop-after-current-batch and no payment/finalization action.
- The existing authenticated automation worker now calls `runScheduledWafeqFinancialWorker(5)` for already-staged operations only. It rechecks the recorded opening owner and current live connection/year gates, never stages new source facts; worker authorization tests pass.
- Read-only live backlog initially returned250 pending rows /611300 SAR. The first real test-backend batch sent exactly one new invoice: operation `4513aeb6-74c0-41f0-bf5d-1c2a61096954`, Wafeq `inv_P4uvgpdYrUXSs4do4SWQ9p`, source `00090e3f-4a95-4afe-9344-160755f4b588`, amount1000, attempts1, audit recorded. Official GET readback returned DRAFT, invoice number `RZ-TEST-00090e3f-4a95-4afe-9344-160755f4b588`, balance1000. No payment, finalization, tax submission or previous-document rewrite.
- Synthetic0004 remains `review/contact_execution_review` with no contact run or customer link; no identity/C-Smart/address was invented and no retry was sent. The incomplete legacy synthetic contact remains unchanged. Acceptance15/18 signed-in role/privacy evidence is still not claimed: external user-managed Auth prevents platform session minting. Full backlog result and final regression evidence are recorded below when the bounded run finishes.


- Final bounded test-backend run completed26 pages, scanned250, sent248 additional invoices and reported0 review rows. Together with the first new invoice,249 new invoices were created; the existing successful invoice was reused. Final authoritative source-to-successful-operation join proves250 pending2027/2028 sources linked to official invoices, total611300 SAR, remaining0. The legacy sf_obligations.wafeq_id field is not the completion authority; wf_operations is.
- Independent integrity read:252 successful official invoice operations across the connection (including other-year documents), no duplicate source IDs or provider document IDs. One blocked operation c62d05b7 from14Dec remains outside the completed backlog, untouched. No payment, finalization or previous-document rewrite was performed by this run.
- Full Wafeq regression1002/1002 in107 files; affected regression112/112 in16 files. No publication. Acceptance15/18 positive role sessions, latest-code autonomous scheduled execution and advanced live financial scenarios remain unverified; synthetic missing identity records were not fabricated.

## 2026-12-18 Riyadh — Invoice academic and guardian fields
- Official fenced GET of Demo «اختبار» returned12 definitions: SALES year cf_M2t4Cp8vFjJkt3xPrxANYV is NUMBER/line-item; new term cf_SbuuPTQWaUyBGMmtgU5mYs is TEXT/line-item; existing term cf_MEFdt7JtVpYjA5DFdGLosB is SELECT/document. Guardian SALES TEXT fields remain cf_JzfDwRUn9wjTa2cAs9UciC and cf_VkJGwfCJY666E95F87Rg2s. Definitions unchanged.
- Shared invoiceAcademicFields handles document and line scopes independently from the original obligation year/calendar, preserving source amounts and other custom fields. Ordinary staging and phase-two previews use it; validated invoice line custom_fields now survive transport. Duplicate/inactive/incompatible fields block; a full year is never coerced into NUMBER. Guardian notes duplication removed from future source invoices; no prior invoice/operation snapshot edited.
-182 tests passed in7 affected files. Actual read-only preview of synthetic0002 proved guardian IDs, document term jcns9, line term «الأول», no notes, and the numeric year incompatibility; provider writes0, no staging, invoice/payment creation, posting change or publication. Actual sending/printed layout not exercised.
- Owner then changed the SALES year field to TEXT and chose the full original year. A fresh official GET confirmed cf_M2t4Cp8vFjJkt3xPrxANYV is active TEXT/line-item; the separate CONTACTS year field does not enter invoice mapping. A new read-only0002 preview mapped the exact source year2027/2028 to that line field, retained both term fields and independent guardian IDs, and returned no academic-field blockers. Provider writes0; no staging, financial sends, previous-document edits or publication.

## 2026-12-17 — Search observer preview crash
- User stack points to the added useQuery in useStudentSearch during hmr_patch_174; query-core's useBaseQuery reads its observer from React state. Combined index and RLS-bound identity reads in one versioned query, restoring the original single-query hook layout and one loading/error/refetch lifecycle across all finance search consumers. No financial or access changes.
-16 focused tests passed, including branch-change/re-render observer lifecycle and exact0002 account selection. Build OK. Restarted supervised preview once; fresh Chromium /app/finance request reached working sign-in screen with no page errors and interactive role tabs. Signed-in finance runtime acceptance remains unavailable under user-managed Auth; this unsigned check does not certify the account screen.

## 2026-12-17 — Exact Rikaz number in finance search
- Confirmed student0002 is the isolated invoice1000 source; Kadi has no student_no and her national ID contains0002. Existing finance search omitted student_no and matched substrings; sf_report intentionally excludes synthetic students.
- Caller-bound identity reads now prefer exact Rikaz-number matches (including Arabic digits, preserving zeros). Account rows display the number; an exact RLS-readable synthetic match opens its existing StudentFinance account outside report totals. No changed balances, students, collections, provider calls, posting gates or publication. Kadi's500 collection remains untouched.
-15 focused tests passed (search4, mounted account screen1, preserved collection handoff10); build OK. Mounted real StudentAccounts with isolated reads selected0002, excluded Kadi and opened the same trial identity without any collection call. Auth-session command refused token minting for user-managed Auth; signed-in live browser acceptance remains unverified. Live SELECT confirmed the synthetic student's unchanged0002 identity and school.

## 2026-12-17 — Wafeq UI workflow redesign
- Shared channel setup replaced separate add forms with one method/outlet dialog using unchanged authenticated sf_method_save and sf_outlet_save contracts. Validates both before writing, reuses identical methods, retains saved IDs after partial failure, refuses unknown-result retries, and reads both saved names/identities/relationship before success. Configuration omits employee grants.
- Separate collection-permission tab edits existing method/outlet user lists; financial authority is read-only from sf_perm_status. Both matching screens hide rosters until requested and use one portal action menu; suppliers share one functional section with independent create/link confirmations. Service, mapping and policy edits use dialogs; Wafeq-specific sections collapse by default and technical simulations are advanced.
- Tests: 70 affected isolated tests passed across11 files, including unchanged channel policy, supplier split, canceled actions, unknown-result recovery, relationship readback failure and mounted-draft retention. Browser checked actual components in an isolated synthetic bundle at desktop1280×1800 and mobile390×844, including unified POS fields, separate employee permissions and leading-zero matching. Real /app/finance redirected to /auth and session minting was refused for external Supabase: authorized live visual acceptance remains BLOCKED, not PASS. No live data writes, provider calls, financial documents, general posting, publishing, GitHub or VPS actions. Financial acceptance15 and role journeys remain independently open.


## 2026-12-17 — Owner-approved prepayment.step4 for10003 (05:20 UTC)
- GET-only preflight verified the existing final invoice230+30, its single current deduction40+6, balance184, `prepayments_editable=true`, and the paid advance's exact remaining bucket60+9=69. The demo «اختبار» connection remained bound to Al-Raa and `financial_posting_enabled=false`; its only customer receipt remained115, allocated only to the prepayment invoice.
- Official Partial Update Invoice reference states that PATCH replaces the complete `prepayments` set and is editable only before tax-authority reporting; provider `prepayments_editable=true` satisfied that gate. One PATCH to existing invoice `inv_9csopWYpX3GZmt3bW73UYo` returned200, replacing—not appending—the single deduction to100+15=115. No POST, payment, additional financial process, tax-authority action or general posting was used.
- Five GET readbacks confirmed invoice gross230/tax30/balance115, one deduction100+15, original journal `jou_fPqbNW5mEDTAgiFTobdBQf`, no remaining available prepayment rows, original receipt `pay_jTUEC5t2iyCxnzVBoWCpDc` still115 with its sole allocation to the prepayment, no final-invoice payment allocation, and Aryam unchanged at250/150. Evidence `prepayment-step4-10003.json`.

## 2026-12-16 — Owner-approved prepayment.step3 for10003 (22:27)
- Preflight proved the paid PREPAYMENT invoice/balance0, exclusive115 receipt, verified student/contact/branch, active revenue415 and sales15, complete duplicate absence, zero ineligibility reasons and sufficient deductible100+15 bucket. No tax-reporting blocker was present. Corrected only the unused step3 UUID shape before dispatch.
- Exactly one POST /invoices returned201. Official inv_9csopWYpX3GZmt3bW73UYo: CREDIT_INVOICE/PARTIALLY_PAID, net200+VAT30=gross230, one deduction40+6+rounding0=46, balance184, journal jou_fPqbNW5mEDTAgiFTobdBQf. Available prepayment remaining60+9=69 and still deductible; invoices5→6, payments3→3 and0 payment allocations to the final invoice.
- Root cause of the first readback_not_proven was only the provider's PARTIALLY_PAID representation. sameDocument now accepts it only with an official journal, exact requested deductions, internally consistent deduction totals and amount−balance=deductions; DRAFT/missing journal/wrong balance or deduction stays rejected. Focused tests3/3 and typecheck pass; GET-only recovery then returned the same ID with no new write.
- No step4/PATCH/payment/tax-authority request/operational-data write/general posting/publication/GitHub/VPS work. Aryam250/PARTIALLY_PAID/150 unchanged. Evidence prepayment-step3-10003.json; full live12 awaits separately approved step4 only.

## 2026-12-16 — Owner-approved prepayment.step2 for10003 (22:24)
- Rechecked10003 verified link/identity/contact/authorized branch, issued PREPAYMENT invoice115/balance115 and payment-enabled account116. Complete payment enumeration proved0 matching external references and0 allocations to inv_Mzb6p2k3DjTmpvapHUboVs; only the unused step2 key's UUID shape was corrected before dispatch.
- Exactly one POST /payments returned201 and the normal worker readback succeeded. Official receipt pay_jTUEC5t2iyCxnzVBoWCpDc:115 SAR on2026-12-16, contact10003, account116 acc_gsscEKbWX6kAjStPXz7rWM, journal jou_E8xeMrsHhWW3UZNZpMNFF4, exactly one115 allocation to inv_Mzb6p2k3DjTmpvapHUboVs. Invoice is PAID/balance0; available-prepayments now has0 ineligibility reasons and100+15=115 deductible. Payment count2→3, invoice count5→5, reference/linked counts1/1.
- No step3/step4, final invoice, deduction, tax-authority request, operational-data write, general posting, publication or GitHub/VPS work. Aryam250/PARTIALLY_PAID/150 unchanged. Evidence prepayment-step2-10003.json; full live12 awaits separately approved deductions.

## 2026-12-16 — Owner-approved prepayment.step1 for10003 (22:14)
- Official Wafeq documentation and the available-prepayments GET proved API support; verified10003 link, C-Smart/identity/contact/authorized branch, sales15 and complete duplicate absence were rechecked before dispatch. The first local attempt stopped on invalid_idempotency_key with0 provider writes; only the unused step1 key's UUID version was corrected.
- Exactly one POST /invoices returned201. Read-only recovery found one inv_Mzb6p2k3DjTmpvapHUboVs: PREPAYMENT, provider status SENT, net100+VAT15=gross115, balance115, contact/branch/reference/date exact, journal jou_fa6vB3PacodSA4UBcj4y2X. Wafeq assigns its Customer Prepayments account acc_FyR8j63EubYEmqu84ZdFNM. No payment/final invoice/deduction/tax-authority request or operational-data write occurred; payment count stayed2 and Aryam250/PARTIALLY_PAID/150 stayed unchanged.
- Root cause of the initial readback_not_proven was only FINALIZED→SENT representation with an official journal. sameDocument now accepts that issued representation without hiding DRAFT/missing journal or any requested-field difference. Two new focused tests pass; prior17 successful acceptance cases were not rerun. Evidence prepayment-step1-10003.json. Full live12 remains NOT TESTED and steps2–4 plus all supplier steps require separate approval. No general posting/publication/GitHub/VPS work.

## 2026-12-16 — Approved10003 preview and GET-only readiness (22:11)
- Owner approved existing10003 for the unsent prepayment preview instead of Aryam. Changed only preview contact/student metadata and unused idempotency keys; Aryam readback remains invoice250/PARTIALLY_PAID/balance150 and one payment100, with zero writes.
- Final9-GET snapshot proves verified link, C-Smart/identity/contact/authorized branch, account116 enabled, revenue415, sales15, complete duplicate absence and available-prepayments200[0]. An initial diagnostic stopped on a nonexistent student-name column; corrected only the temporary reader. Total17 GET and0 provider/operational-data writes.
- PREPAYMENT enablement remains unproven because profile403 and no existing prepayment; static readiness permits requesting step1 only, not executing it. Supplier registry/provider/link absence is complete and permits requesting supplier step1 only.
- Prepared seven independent pending approval keys: four prepayment financial writes and supplier registry/contact/verified-link steps. No create/PATCH/payment, successful acceptance rerun, general posting, publication or GitHub/VPS/Docker work. Evidence prepayment-supplier-readiness-10003.json.

## 2026-12-16 — Final remaining-gap read and separated approvals (22:00)
- Final diagnostic snapshot:7 GET/0 writes,4 invoices/2 payments,0 direct pairs,0 suppliers,0 PREPAYMENT and0 available Aryam advances; profile403 still cannot prove enablement. One diagnostic rerun normalized Wafeq rate0.15 to15% for display only; total review reads14 GET and no provider/operational-data writes.
- Found a real approval conflict: the saved prepayment preview uses Aryam10021 while the new order forbids changing her balances. Preserved it unsent and documented existing verified10003 as an optional replacement only after explicit contact approval; no silent contact switch.
- Supplier absence rechecked and its independent registry/contact approval separated. For15, documented exact direct-Wafeq UI invoice115/payment50/remainder65 steps on existing verified10000 with authorized branch, then GET-only Rikaz/PDF readback. No direct pair or supplier/prepayment was created.
- Auth-session again refused user-managed backend signing; actual owner/accountant/guardian journeys remain NOT TESTED with manual steps. Matrix unchanged17 PASS/15 NOT TESTED, final closure NOT READY. Evidence final-gap-read-2200.json; no successful acceptance rerun, GitHub/VPS/Docker/publication or old1719-advisory work.

## 2026-12-16 — Final Wafeq gap closure and prepayment repair
- Root cause of acceptance12 was the generic validator rejecting every non-DRAFT status, although the official PREPAYMENT contract creates a FINALIZED invoice. Added a narrow invoice-only exception for the official prepayment/final-deduction cycle; ordinary source invoices and unrelated resources remain DRAFT-only. Discounts/nested prepayments are refused, and no tax-authority or general-posting path opened.
- Added official available-prepayments GET transport and pre-write proof of a fully paid issued prepayment, empty ineligibility reasons, a sufficient deductible tax bucket, matching contact/branch/project/place-of-supply/currency and editable target. Missing/incomplete proof blocks the write. Isolated cycle: advance100+15, one payment115, final200+30, partial deduction40+6/balance184 then full100+15/balance115; replay retains one receipt and zero added writes. Final focused verification166/166 and typecheck pass.
- Seven current-provider GETs/zero writes found4 invoices and2 payments. Both payments have Rikaz operations; the575/1000 invoices without Rikaz operations have no payment, so acceptance15 remains NOT TESTED with no direct pair. Supplier count0 and live06 remains NOT TESTED; independent contact creation still needs its registered supplier and separate approval. PREPAYMENT count0, available count0 for Aryam's actual branch and organization-profile status403 do not prove enablement; live12 remains NOT TESTED.
- Saved exact unsent prepayment/supplier approval previews and sanitized read evidence. Final literal matrix:17 PASS (12 isolated),15 NOT TESTED; live12/06 and authorized UI journeys remain unproven. User-managed Auth session issuance was refused; exact owner/accountant/guardian manual steps are documented, with no substitute account. Final decision NOT READY, no exception claimed.
- No financial POST/PATCH, new student/document/payment/supplier, historical-operation change, general activation, GitHub/VPS/Docker/publication or old1719-advisory work. Existing Aryam100/RC-000022 was not repeated.

## 2026-12-16 — Literal Dec15 Wafeq acceptance matrix correction
- Rebuilt the final report's18 rows verbatim from the Dec15 map, with requirement/expected/actual/status/evidence columns. Corrected the substituted scenarios:07 four branches+64 base items+three terms;13 sibling transfer partial failure/retry;14 POS1000/20/3/977;15 invoice+payment created directly in Wafeq. Supplier06 is PASS in the permitted isolated scope, while its live cycle remains NOT TESTED.
- Added only missing isolated evidence: actual student_place in PGlite followed by one source-priced/branch/term DRAFT for08; isolated250 invoice payments100 then150 reaching0 with replay identity for11; explicit FINALIZED PREPAYMENT refusal before provider request for12. Three new tests pass. Strengthened only13 with5+5=10 allocation-total proof and ran that focused test; other successful cases were not rerun.
- Final evidence-backed matrix:16 PASS,12 BLOCKED (official prepayment requires FINALIZED/paid but the current guard rejects it and organization enablement is unproven),15 NOT TESTED (no proven directly-created invoice+payment pair). Signed-in full-browser journeys and physical printing remain unverified; no exception or final closure is claimed.
- No Wafeq financial document/API write, data/permission change, GitHub/VPS/publication action or old database-advisory work. Official Wafeq documentation reads were GET-only.

## 2026-12-16 — Existing payment source/receipt repair, no provider writes
- Current local refusal is proven:250 payment d286920e-72be-4245-b6cb-578a10c6b7a1 remains failed/attempts1/dead_letter after the2026-12-15 10:48 attempt; the present button is refused before a provider request. The original rejection HTTP status/body was not preserved and cannot be attributed to credentials, scope or an account without evidence. Shared RPC errors previously collapsed dependency/source refusals into a generic message; fixed public codes now reach the screen.
- Complete provider enumeration returns0 payments. Existing250 invoice inv_YCQjau2YC8SJG9u8bz7Fs3 is SENT with balance250, journal jou_MGW6KzJqu7mMPeDXnv3HdZ and the correct student contact. Payment-account GET verifies account116/acc_gsscEKbWX6kAjStPXz7rWM, «وسيط تحصيل أجهزة نقاط البيع - الراجحي», payment-enabled/posting asset. The original invoice journal is250 receivable minus217.39 revenue minus32.61 VAT. The proposed payment allocates the full250 to this invoice, with no advance or new invoice.150 payment cc0836c1-e9e9-4d81-abbf-7710758d2297 has0 attempts and an unlinked blocked invoice dependency; it is not eligible for this no-new-invoice test.
- Both source hashes are unchanged but both saved mapping snapshots differ from the current approved setup. Read-only inspection returns this real blocker and never silently refreshes the saved operation.250 additionally retains terminal failure. A separately approved narrow requalification/retry is required; no attempts, original operation, settings, mappings, sources or financial documents were altered in this turn.
- Removed fixed250/invoice special-case checks from the general payment runner. Scoped/enabled workers now prove actual source amount/date/reference/account/contact, allocations and same-connection saved invoice identity, complete GET-first duplicate absence, issued invoice status and remaining balance. Existing successful invoice operations are reused before staging a new collection; no invoice is restaged merely because the obligation mirror is empty. Same-reference receipts block another send, but different legitimate partial collections may pay the remaining balance. Unknown outcomes remain read-only recovery.
- The enabled worker now prepares ordinary collection events through the existing source DAG before claiming. General posting remains hard-disabled; no automatic or actual financial acceptance is claimed. The new service-only receipt-sync trigger saves a verified fenced success onto sf_collections atomically, preserves amount/status/local receipt history, refuses changed identities and retains bank approvals. Official payment dispatch/recovery requires its journal before success; genuine issued advances can be read for their exact student without inventing an invoice. Existing official PDF controls remain unchanged and live payment PDF/statement-update acceptance awaits a real approved send.
- Direct backend inspection of both existing operations was exercised with a transport-level Wafeq write ban: providerWrites0. Targeted unit/UI/isolated PostgreSQL checks cover source-based payments, replay, account/child/date changes, reused invoices, bank approval, receipt persistence, preview-only operation, terminal/snapshot refusals and journal proof. Browser confirmed the finance page remains sign-in protected; the user-managed Auth session could not be minted, so signed-in live-button acceptance was not exercised or bypassed. No publication, new students/items/invoices, general activation or phase three.
- Final affected verification:76 tests passed across9 focused suites; build/typecheck OK. Tests cover preparation/claim/persistence and guarded reads, not an actual issued Wafeq receipt, its official PDF or a resulting journal statement. The existing posting-worker entry was repaired, but automatic enabled production/scheduler behavior was not exercised; no new job/automation policy was added.

## 2026-12-16 — Actual 2027/2028 year, sections, fees and evidence-backed placements
- Owner delegated the year start/end and requested complete setup using existing students only. Created the group year 2027/2028 through the existing owner-only year procedure, from 2027-08-01 through 2028-06-30, with first term 2027-08-01–2028-01-17 and second term 2028-01-18–2028-06-30. Girls-school year ID is 7c8b1afe-ed01-46a8-b9c5-ce1d1ac79c05; it remains preparing and the previous current year remains current.
- Copied the two stages and nine grades actually used by the existing future structure, created one capacity-30 section per grade, and saved nine approved tuition prices through the existing finance procedure using actual prior prices: SAR 8000 per term for each elementary grade and SAR 7500 per term for each middle grade. No transport price, discount or invented fee was added.
- Used the existing promotion procedure with source-year precedence 1451/1452, 1449/1450 then 1448/1449. Placed 51 active original students into their next offered grade: 30 in second elementary and 21 in second middle. Automatic placement finance created 51 pending first-term obligations totaling SAR 397500 (240000 + 157500). No second-term obligation was claimed; its prices are configured for the later term.
- Two setup attempts failed exactly with `المرحلة «الابتدائية» مهيأة بالفعل في هذه المدرسة وهذا العام` and `column reference \"r.grade_id\" is ambiguous`; both rolled back with zero target year rows. The final guarded transaction used only stages linked to the nine grades and unambiguous projection aliases, then succeeded. Independent reads confirm two terms, nine sections/prices, 51 active placements and unchanged 258 original students/259 organization Wafeq links. No Wafeq document or production/publication change occurred.
- The remaining 195 active original students have no enrollment or other grade field and were not assigned invented grades. Full timetable setup remains unverified/uncreated: only four prior middle-school courses/assignments exist, there is no primary course plan and no active rooms. The year is structurally and financially prepared for the evidenced cohort, not fully populated or timetable-complete. Migration introduced no new linter findings; 1719 pre-existing findings remain deferred.

## 2026-12-16 — AY2728 isolated cleanup and 2027/2028 source audit
- Owner confirmed Gregorian 2027/2028 at مدارس الضاحية الأهلية للبنات and explicitly authorized deletion of only the 18 AY2728 synthetic students plus their placements, synthetic finance rows and related draft timetable. Exact school/year reads found no 2027/2028 record: the school has only 1448/1449, 1449/1450, 1451/1452 and 1452/1453. Neither future Hijri-labelled record was treated as the requested Gregorian year.
- Preflight proved 18 synthetic-marked AY2728 students with no identity/user/Wafeq references, 18 active placements, 18 pending unconfirmed tuition obligations without collections/allocations/carries/bank/payment links, 18 financial events, three isolated sections, 21 AY2728 courses/assignments, seven subjects, three rooms, three prices/versions and one draft timetable with 105 slots. No original student was enrolled in those sections and no course appeared in another timetable.
- The first migration attempt failed exactly with `sf_price_versions_price_id_fkey`; the retry failed exactly with `تكوين الشعب من صلاحية الوكيل ضمن فرعه`. Both rolled back completely. The final guarded transaction included the three AY2728 price versions and executed section deletion under the actual organization owner's authority, then completed successfully.
- Independent final reads prove zero AY2728 students, sections, subjects, rooms, prices, price versions, timetables or slots. The school retains 258 original/non-synthetic students and the two unrelated older synthetic Wafeq students; 259 organization Wafeq student links remain. No Wafeq document, original student, other financial record or production/publication state was changed.
- Full target-year setup was not fabricated: exact 2027/2028 start/end dates are not recorded, and 195 of 246 active original students have no enrollment/grade source. Creating the year, placing all students, building courses/timetables or setting ordinary fees requires those authoritative inputs; no new student, target-year section, fee or timetable was created. Migration introduced no new linter findings; 1719 pre-existing findings remain under the standing deferred review.

## 2026-12-16 — D18 audit and missing-due-date source repair
- Actual policy/source reads proved D18 is approved only for2026-12-14. The existing non-carried250-SAR uniform obligation is inside that period, retains its approved branch/item/account/tax mapping and returns a zero-blocker DRAFT preview; the real student screen showed250.00 gross,217.39 net,32.61 VAT and15% with sending disabled.
- Confirmed and fixed a source-projection defect: an obligation with no due date was overwritten with current_date. The projection now preserves null and the invoice preview adds source_due_date_required; the affected test failed before the fix and all9 tests in that suite pass afterward. Actual transport reread now has null dates and refuses simulation rather than inventing a financial date.
- No actual same-student/school/year/term pair of non-carried eligible sources exists. The only non-carried transport lacks a due date and also has D18/D05/tax-identity blockers; all126 tuition obligations are carried opening debt. A10% uniform discount correctly previews25.00 discount,195.65 net,29.35 VAT and225.00 total but remains blocked because no sales-discount account is approved. Both unqualified simulation attempts were refused without new simulation rows.
- Final independent reads retain259 verified customers,41 approved services,3 provider invoices,0 credits,0 payments,one existing isolated uniform simulation and posting=false. Temporary owner removed; no provider document, customer, item, service, policy or financial source was created or modified, and no publication/phase three occurred. Multi-source/discounted actual acceptance needs owner-approved actual source data and discount mapping, plus separate per-document financial authorization.

## 2026-12-16 — Actual eligible-source isolated DRAFT persistence
- Read-only source audit found27 non-carried uniform obligations with due dates; all126 tuition obligations are carried and both transport obligations lack due dates (one is also carried). No actual same-student/school/year/term pair of eligible non-carried sources exists, so no actual multi-source acceptance was claimed and no accounting source was changed.
- Through the real signed-in student screen, the existing linked student's250-SAR uniform obligation saved one isolated DRAFT simulation, restored after full page reload, and explicit replay returned the same synthetic document ID. Sending remained disabled and the UI showed no runtime error.
- Independent final reads proved exactly one durable simulation row/document ID,259 verified student links,41 approved service links,3 provider invoices,0 credit notes,0 payments and financial_posting_enabled=false. The temporary platform-owner/auth row was deleted. No Wafeq financial document, posting, publication or phase-three work occurred; actual provider creation and multi-source/family-DRAFT acceptance remain open pending separate authorization and eligible actual sources.

## 2026-12-16 — Actual non-carried extra-fee preview repair
- Confirmed the previously selected tuition/transport obligations are linked from sf_carries and therefore opening debt, not new-revenue invoice sources. Found27 actual non-carried approved uniform-fee obligations inside the existing approved2026-12-14 financial-period/mapping scope; no source, fee, mapping, policy or service-link data was changed.
- Fixed a phase-two defect that required an impossible workbook service binding for every extra fee. Generic extra fees now reuse the existing approved per-type revenue/account/tax/item mapping and prove the exact active provider item by scoped GET; the two course fees still require their exact workbook service binding and account417/15%VAT proof. Missing, inactive or different item IDs remain blockers.
- Actual server preview for an existing linked student/non-carried uniform obligation returned invoice.create/DRAFT with zero blockers, exact existing item/account/tax IDs and realSendAllowed=false. Actual signed-in temporary-owner browser journey through the real student screen showed «الزي المدرسي»,250.00 gross,217.39 net,32.61 VAT,250.00 total and15%, no service blocker and disabled sending. Corrected the UI's raw0.15% display and raw extra UUID label without changing calculations.
- Targeted tests cover generic-mapping reuse, exact course retention, missing/inactive/wrong-item refusal, existing tax/source behavior and the actual UI labels. The temporary platform-owner/auth row was deleted; independent final reads retain259 verified student links,41 approved service links and financial_posting_enabled=false. Zero provider writes, financial documents, new items, branch changes, publication or phase-three work.
- Phase two remains OPEN: actual DRAFT/credit/payment creation is still unauthorized/unverified, the earlier multi-source pair is carried debt, and the remaining non-carried transport source lacks an eligible period/due date. The single actual extra-fee preview is not multi-source or financial-provider creation acceptance.

## 2026-12-16 — Authorized billing-code contacts and exact service approvals
- Owner confirmed billing identifier is code and explicitly authorized eligible demo-contact creation in the existing «اختبار»/Al-Raa scope. Contact matching and create/legacy-repair now reserve and verify identical C-Smart text in code, external_id and CONTACTS field cf_hcPjTfApF8cp7TVxyhBjvo; conflicting nonempty code/external references prevent writes. Durable idempotent one-dispatch and persisted-link proof remain enforced.
- First eligible real contact was created after complete duplicate/authority checks. Independent provider GET proved code/external_id/custom-field/leading-zero/identity equality and independent database read proved the verified Rikaz link. Remaining eligible sequential execution is still running at this checkpoint; no final count or phase closure is claimed yet.
- Added one-confirmed-action exact structural service approval. Actual execution saved and independently reread41 approved links (39 tuition grade/year rows plus2 base transport choices);0 skipped among offered sources. Rikaz has no far-area source/price dimension, so FAR items were not selected. Four provider branches,64 approved items and provider prices were not changed.
- Owner resolved courses to account417 with15% VAT and per-service mixed-tax discounts. Course metadata and native own-line discount previews now reflect those decisions; the two course items remain absent and were not created. No invoice/payment/credit was created, financial posting remains disabled and no publication/phase three occurred.
- UI now exposes one bulk service-approval action and no longer disables contact actions merely because the separate invoice address is missing. Latest automatic build is OK. Affected suites passed; final all-student provider/local readback audit remains pending the running batch.

## 2026-12-15 — Latest18:03 closure continuation, still not closed
- Read the new attachment and original map03–08/acceptance requirements; Items.xlsx and Items-2.xlsx have the same68 item rows. Current exact helper GETs/read-only queries still return260 students,50 current-preview records incomplete, CONTACTS/SALES fields ready,0 provider suppliers,0 provider payments and10 system tax rates. No external POST/PATCH, branch/item/account/old250-invoice change or publication.
- Actual installed student schema/trigger definitions confirm UUID row identity, imported/normalized C-Smart (not a generator), and no standalone address. The auto-card trigger invokes card provisioning, not canonical student-number generation. Actual roster has0 missing names,2 missing student identities and2 without any complete name/identity/phone guardian;258 imported C-Smart numbers currently have no repeated nonempty group values. That uniqueness is not owner approval to use C-Smart as the accounting reference. All260 lack separately saved references/addresses; do not generate or populate guessed values.
- Completed safe student create/legacy-repair planning using exact full-collection identity/reference checks, preserving existing custom fields and never replacing nonempty conflicting references. Exposed explicit isolated execution/retrieval and retained all guardian records. Five map categories now classify incomplete-data cases as review while preserving exact missing fields; existing internal incomplete state remains available.
- Added private durable isolated simulation snapshots for student create/repair, independent supplier create, multi-source DRAFT invoice and original-linked credit. Same-source replay returns the saved result; changed payload/student/revision is rejected. These are isolated result records, never provider documents, trusted contact links or financial confirmation. Original-linked credits now read the authorized full invoice detail. Invoice/contact/supplier persistence rejects old evidence if connection identity changes.
- Completed independent registered-supplier GET/preview/verified-local-link/reload path. Stable pc_suppliers UUID external reference, complete provider GET, supplier/name proof, owner-only transactional link and per-organization uniqueness; no names-only matches, guardian fields, procurement documents or provider writes. The actual registry and provider currently contain0 suppliers, so live populated-link acceptance cannot be claimed.
- Added documented credit-notes/{id}/download and payments/{id}/download PDF paths alongside invoice download. Reuse exact student/contact/organization/consent/historical branch and payment-allocation fences around bytes; unavailable/invalid/private documents remain errors with no local replacement. Browser actual controls delivered valid isolated PDF fixtures, not live Wafeq PDFs.
- Verification:43 distinct new/affected tests pass (10 execution rules,8 exact SQL store/link boundaries,11 PDF/document gates,7 read fences,3 supplier-handler rules,1 contacts control,3 invoice controls). Unaffected prior suites not run. Actual anonymous app remains sign-in guarded; real-component isolated-network browser verifies explicit contact simulation and retrieval after reload, all guardians, supplier-link refreshed state, valid credit/payment file delivery and disabled financial sends. Auth-session explicitly refused this user-managed backend; no session or credentials fabricated. Latest build OK.
- Closure OPEN: trusted canonical student-number/address source and2 identity/guardian shortages;0 local reference/customer/service approval records; live customer creation/legacy repair remains simulation-only; actual signed-in saves/role journey and scoped official student PDFs unverified. Live draft/credit creation and service-level external recovery require independent approved financial execution; mixed-tax separate-discount-account representation and suspended-course revenue/tax remain owner decisions. Two legacy transports remain inactive. No phase three. New migration access checks have no new linter warnings;1719 older findings remain deferred.

## 2026-12-15 — Phase-two full-closure attachment, no external writes
- Read the binding Dec15 sections03–08/12–15 and Items-2.xlsx. All69 workbook rows (header+68 items) are identical in values to the previously supplied Items.xlsx. Complete current consent-fenced GETs:65 provider items,64 exact approved map identities,4 missing workbook rows retained (2 suspended courses/2 inactive transports); actual CONTACTS TEXT cf_hcPjTfApF8cp7TVxyhBjvo and SALES SELECT cf_MEFdt7JtVpYjA5DFdGLosB unchanged. Four existing approved school links unchanged. Current supplier GET0, payment GET0, tax-rates GET10; these are real GET results, not created documents.
- Actual test org counts:260 students,258 with imported C-Smart,0 wf_student_refs,0 verified student contact links,0 approved phase-two service links. Schema and csmart/ref functions establish an imported C-Smart field and separately saved immutable accounting references, not an automatic canonical-number generator; students has no address field. Show provenance and the exact missing reference/address requirements, never substitute UUID/C-Smart/transport address or create numbers. Saved scoped reference control now loads the existing value before editing and preserves leading zeros.
- Confirmed defects fixed: exact dual-reference match previously ignored a second same-identity contact with another external reference; lookup now enumerates the complete customer set in addition to exact external-ID search and flags that conflict. Native numeric invoice line.discount was emitted by preview but silently removed by validateContract; preserve it only for invoices and reject invalid percentages before transport. Credit preview refuses an original header-discount allocation that is not proven, rather than overstating eligible original lines. Separate-account/mixed-tax representation remains a specific accounting blocker, not a claimed API limitation.
- Test-only service-only SQL _wf_p2_document_branches authorizes historical approved org branches for the owner/verified own-child family and separately granted branches for staff; detail/list/PDF still require the exact verified student contact and current before/after permission/consent checks. _wf_p2_source retains historical obligation school and requires that school's preview authority; branchName now comes from that source school. No school-link changes, direct client helper grants, financial posting, old250 invoice mutation, provider contact/item/financial writes or publication.
- Added independent explicit supplier GET/search (no student fields, no automatic read/create/link). Student invoice workspace reads Wafeq payments separately from invoices/credits with distinct errors; payment branch/status are not invented. Payments need exact contact and all allocations in the already authorized invoice set; family additionally requires the provider journal, and mixed-party/private/advance blocks remain withheld. Invoice/credit/payment detail rechecks ownership, organization and visibility after retrieval. Only the previously documented invoice PDF path is presented as downloadable; other official document downloads remain unverified, never replaced by local files.
- Service coverage uses offered actual grades and recorded active transport types, exposing unlinked/draft/stale/conflicting mappings with a URL-backed filter and explicit reasons. No prices or service links are inferred or saved automatically. A real read of each school’s latest available year returned0/0/9/0 offered grades respectively, with all9 unlinked; this is selected-year evidence, not a claim that other school years lack structure. No academic year selector or structure was changed.
- Verification:29 new/affected tests pass (13 rules,5 historic SQL boundaries,7 document/PDF gates,3 invoice-control,1 explicit contact control). The earlier unrelated81 tests were not rerun. Isolated real-component browser passes supplier search, saved-reference000158 rendering, payment details, service conflict filter and pending-connection gate with zero page errors. Anonymous running app retains its sign-in guard. Auth-session explicitly refuses this user-managed backend: no user session fabricated, no authenticated live save/reload or actual student official PDF acceptance claimed. Automatic build OK.
- Closure remains OPEN: canonical student-number/address provenance and required guardian data; actual owner-session trusted contact/service saves; full seven-step live contact creation/legacy dual-reference repair and independent supplier linking are not enabled/accepted in this phase-two screen; financial draft/credit execution and recovery acceptance require independent authorization and implementation, not the existing preview/simulation result. Official per-student documents/PDF and live role/save/reload acceptance wait on trusted links/session. Courses need approved revenue/tax, mixed-tax/separate-account discounts need approved representation. No phase three.1719 pre-existing security findings unchanged; none introduced by the migration.

## 2026-12-15 — Contacts default-connection failure
- Confirmed installed wf_overview orders connections by created_at: «test» (08:54) pending/no provider organization precedes «اختبار» (09:07) connected/last_test_ok/Al-Raa. Workspace used connections[0] with no explicit wf_connection, then mounted phase-two reads solely because id existed. Both real helpers reject pending «test» before student/provider reads with test-connection-required; UI replaced the same underlying refusal with two generic student/field messages. Preview request payloads are redacted, so exact selection in the user's reported session is not independently visible.
- Same existing owner scope passes _wf_owner and _wf_connection_authorize. Actual PostgREST queries return7 org schools,260 students/50-page,50 guardian associations,0 references/0 live links, no query errors. Existing verified connection's full helpers return both actual field IDs ready and bulk-preview50 incomplete records; no provider writes or local mutation. Incomplete is missing reference/address data, not a failed read or evidence of missing provider fields.
- Implicit selection now chooses the sole verified demo connection; explicit pending/missing selections never silently fall back and multiple verified candidates require a choice. Pending contacts/services cannot mount phase-two readers and show the selected connection by name. Server owner/consent/organization checks remain untouched; four school links,64 item map and financial sources unchanged.
- Verification:4 new selector/readiness tests only, automatic build OK. Actual React workspace isolated-network Python browser verifies default verified selection/50-row preview and explicit pending preservation/no field-or-student calls, no automatic save/send. Browser fixtures use masked test display rows and real-read total; not a fabricated authenticated session. Full user's authenticated session remains unverified.

## 2026-12-15 — Actual custom fields and calendar continuation
- Complete existing-consent GET custom-fields200/count4/next=null verifies CONTACTS TEXT student number cf_hcPjTfApF8cp7TVxyhBjvo and document SALES SELECT term cf_MEFdt7JtVpYjA5DFdGLosB; first jcns9, second c8ktr, third8glzm. Existing runtime lookup resolves these definitions without static provider IDs or writes. Catalog exposes independent readiness; dual-contact payload retains000158 in external_id and custom_fields. No actual contact sent or local link saved by the agent.
- Complete GET items200/count65/next=null still verifies64/64 exact map IDs/SKUs. Two missing courses stay suspended pending approved revenue/tax; two inactive workbook transport rows stay out of activation even if returned by Wafeq. Current four approved school links unchanged. No provider financial/item/account edits, old-invoice change, general posting, publication or phase three.
- Corrected proven calendar edge: filtering available terms before numbering could map the second active calendar term as first. Read all exact school/year terms in financial start_date/name order, retain ordinals, then allow only available terms. A provider third option never activates a term. No academic-calendar data changed.
- Actual read-only counts: zero group student references, zero verified student links, zero approved service links. Authorized-save and per-student official PDF acceptance therefore remain OPEN. Official auth-session refused the user-managed Auth backend; no substitute identity/session was manufactured. Anonymous browser confirms integrations requires sign-in and staff sign-in entry renders without page errors.
- Verification:6 new actual-field/calendar/catalog/inactive-row tests and1 explicit-lookup control test passed; unrelated successful suites not repeated. Automatic build OK. Control tests are isolated, not proof of an actual authenticated save or official student PDF.

## 2026-12-15 — Items.xlsx refresh and official discount correction
- Complete existing-consent GET-only audit: Al-Raa org_jCBmR86vFM3esU, items count65/next=null,64 unique SKUs matching all64 approved service rows plus un-coded uniform. Both active filters return65 and are not relied on; actual flags inspected. Owner workbook68 rows: DHB-COURSE-ACH and DHB-COURSE-APT active but missing; DHB-TRN-FAR and DHG-TRN-FAR inactive but missing. No automatic creation or ignoring inactive rows. Updated64 item IDs in the phase-two map; persisted service links currently empty, so none silently reapproved/rekeyed.
- Existing four school links already approved against current exact organization branch IDs; replaced stale original13 branch comparison in phase-two service proof for this demo organization only. No school-link/connection/financial record writes. SQL authority and all grants unchanged; migration introduced no linter findings,1719 existing findings remain deferred.
- Two custom-field definitions returned200/count2/next=null, both SALES guardian TEXT; CONTACTS student-number TEXT and SALES term SELECT still absent. New definitions will have provider-generated cf_* IDs; original13 term ID cannot be required after manual recreation. Resolver accepts unique actual labeled choices الأول/الثاني/الثالث, respects enabled calendar terms and rejects duplicate/wrong-scope fields/choices. No field creation performed.
- Correction to prior header-only finding: fresh official https://docs.wafeq.com/accounting/reference/invoices_create.md explicitly supports line.discount as numeric percentage. Native per-line fixed/percent/eligible allocations converted to cent-verified percentages (8 decimal places), preserve original prices and separate education/transport taxes. Uniform-tax proportional discounts with separate approved account use documented header fields and zero line discounts; no double subtraction. Mixed-tax or nonproportional separate-account treatment stays blocked instead of inventing accounting. Existing issued-credit preview respects original native percentage without inheriting it. No financial sending enabled or exercised.
- Targeted18 distinct new/affected tests passed; unrelated tests deliberately skipped, covering captured GET/workbook comparison, duplicates/ID drift, generated term choices, native mixed tax, uniform header/separate account, inclusive VAT, cent limits, original credit and exact migration local approve/readback/unchanged-branch/service-only grants. Browser actual catalog component with isolated captured evidence:64/64,4 missing rows including inactive labels, search retains gaps,zero page errors. Not a signed-in live-save/PDF acceptance.

## 2026-12-15 — Phase-two continuation, no provider writes
- Read the final uploaded6663_1-2 map and pasted-4 prompt. Complete unfiltered API reads: organizations count1 (Al-Raa org_jCBmR86vFM3esU), branches count4, items count3/next=null, custom-fields count2/next=null. Items have blank SKUs and are uniform/transport/tuition generic entries;0/64 exact map matches. is_active=true/false both return the same active3 (filter not evidence of inactive items). Four representative original map item direct GETs return404; every original map branch ID absent. The attachment provides no original organization ID, so the original organization itself cannot be certified by its name. No settings/link/item/old invoice changes.
- Test-only migrations add service-only per-student permission/read checks and service draft bindings. Explicit people_family.edit enables scoped reference; student_finance.view + registration or collect enables preview, discount separately required. Owner alone configures; verified guardian/student only own issued SENT docs. No execute grants to authenticated on helpers and no direct service-table writes. Original owner APIs remain intact.
- Service configuration reuses five tabs and unsaved guard; explicit school/year offered stage/grade and source outbound/return/round_trip choose exact64 SKU and far/base option. Draft save/cancel available even when catalog missing. Approval requires original branch + exact item proof; source preview rechecks organization/revision/service. No branch rewrites or inferred price/name/address matching.
- Multi-obligation preview enforces same student/school/year/term/currency and no duplicate sources; cent-safe fixed/percentage line/invoice allocations, inclusive/exclusive VAT, no Saudi-tuition exemption propagation to transport. Quantity×source price must retain approved Rikaz gross; adjustments are preview only with explicit discount permission. Official current invoice contract exposes header discounts, not line discount fields: computed per-line discounts are preview only, stripped from proposed payload and blocked pending approved representation. Do not report executable mixed-tax discounts.
- Scoped list/detail/PDF reads reuse live consent with before/after fences and current contact/school/issued status, signature/size checks and final recheck; failed credit retrieval remains an error without hiding successful invoice reads. New student/account controls and guardian family-finance entry share one implementation. Credit simulation selects original line, strips original discount and retains original item/account/tax/branch, never edits original. Actual provider student/contact/PDF acceptance blocked by prerequisites; signed-in agent session refused by user-managed Auth.
- New/affected tests41/41 passed (completion10, SQL access6, scoped GET6, student UI3, affected map/credit11, official-file guards5); no entire81 rerun. Build OK after changes; old1719 lint findings unchanged and no new findings.
- Isolated browser exercised actual UI: multi-line quantity/price and discount controls, totals, details, synthetic PDF download bytes, service academic/far-transport choices, draft-save callback/cancel, family read-only mobile and zero page errors. This is fixture evidence only, not official live-file or signed-in saving. New/affected tests only; not rerun entire81 suite. No external financial documents, general posting, publication/production or phase three.

## 2026-12-15 — Final-map phase two03–07, partial implementation
- Read updated final attachment and detailed phase-two prompt, retained all prerequisites and user-stated completed phase one. Two official GET200 (items/custom-fields) under existing approval: Al-Raa has3 items,0/64 exact-ID/SKU matches, only2 SALES guardian TEXT fields; no CONTACTS student-number or academic-term field. No provider writes; no creation of missing products/fields or changes to prices/keys/branches.
- Added immutable/reserved org-unique text student-number/address registry without auto-population or renumbering; owner service RPC, audit and no direct authenticated writes. Existing customer links extended with verified number/org/time and unique verified student/contact per org; proof requires CONTACTS dual references and NAT/IQA identity list. Existing unverified/historical links untouched.
- Reused source/tax/worker/isolated-provider contracts: exact paginated external-ID read, independent bulk preview, mandatory7 field blockers, legacy-identity conflict handling, supplier-independent simulation, exact64 verification, calendar-constrained term values, source-priced DRAFT preview and original-tax/branch credit simulation. New student/account action shows preview only; sending disabled. Official document/PDF read path checks owner/test/verified contact, scope and live approval; returned files bounded2MB and signature-checked, no local replacement.
- New UI uses five tabs and URL filters, safe missing/conflict states, reference save/cancel joins unsaved guard. Actual Python Playwright isolated component journey verifies number000158 retained/locked, missing-field read disabled, navigation stay/cancel,64-item search/filter and mobile. This is not a signed-in live-save check.
- Targeted81/81 pass (new map/ref/match/GET fencing/immutable SQL/UI controls + reused tax/worker/credit contracts); isolated acceptance18/18, build OK. Fresh test read confirms four branch links approved by owner before this task; connection revision1/posting=false and saved250 payment failed/attempts1 unchanged. No migration linter findings introduced;1719 older findings left outside scope per owner security deferral.
- No full closure: missing real CONTACTS number/SALES term fields and64 items prevent required live link/invoice acceptance. Exact grade/transport item binding, full mixed-line discount invoice UI and authorized staff paths not complete; existing source previews and simulated discounts do not replace those requirements. Official PDF runtime and full signed-in save unavailable pending verified contacts and agent Auth access. No250 invoice/payment edits, provider financial send, general posting, production/publication or phase three.

## 2026-12-15 — Phase-one read approval refusal
- Exact test audit at 11:24:59 belongs to «test» (c97f7b09…), revision1, pending, organization null and read_approval null; refusal occurs locally before provider HTTP. Established «اختبار» (b95a27b8…) is connected to Al-Raa with matching revision1/resources and approval through 2027-01-13. No missing system-manager role evidenced and no automatic consent bypass justified.
- Moved the existing explicit read-consent panel outside technical settings beside connection test; phase-one readOnly rendering excludes Webhook setup and secrets. Replaced the raw refusal code with Arabic selected-connection/consent guidance. Loading/error grant states are distinguished; existing grants, keys and authority untouched.
- Official GET organization and complete branches both returned HTTP200, verified Al-Raa and all four mapped active branches; zero provider writes. Existing four school links retrieved, with AJY/QAN still unapproved; no implicit approval or accounting edits.
- Targeted55/55 pass: server no-grant/no-HTTP refusal and audit code, per-connection consent/confirmation/cancel, independent read approval gates, exact migration branch save/readback/history/owner gates and map identity. Real component browser verifies visible approval beside test and explicit confirmation in isolated cached workspace; no consent actually granted. User-managed Auth cannot mint an agent session, so full signed-in live-save acceptance remains unverified and phase one is not finally closed.

## 2026-12-15 — Approved map phase one, test-only configuration
- Read the binding attached Dec15 text and reused existing encrypted connections, owner read approvals, reference synchronization, school links and accounting UI. New configuration shows exactly five approved tabs; accounting dependencies remain at the existing finance screen. Technical settings/IDs are collapsed; normal branch/reference lists show safe labels.
- Direct official organization and complete branch enumeration: two GET200, zero writes, verified Al-Raa organization and DHB/DHG/AJY/QAN real branch IDs. All differ from original-map IDs; existing four school links already point to real IDs. Existing two unapproved links and accounting mappings left unchanged.
- Added resource-scoped 50-row paging/search, source-derived linked/total indicators, missing-item shortcuts, branch filter/edit/save/cancel, one unsaved-navigation/before-unload guard and advanced existing connection setup. Service-only SQL rechecks explicit owner, org/connection, current active branch and historical link identity, retains dates/cost center, audits changes; no financial send or policy change.
- Actual test-database read: branches4/4; services3/3; payment source0/1 with missing configured bank-transfer mapping. General posting remains false; saved payment failed/attempts1 unchanged. Connection identity change is already forbidden by established_organization_changed; invalid/new-org links do not fall back.
- Acceptance: 61 targeted local tests pass (including exact migration PGlite gates, existing read-only server/approval/setup tests). Real components exercised in Python Playwright isolated harness: five tabs/indicators, branch search/filter/edit, confirmed save/readback/cancel, unsaved-route stay/cancel, desktop/mobile overflow and normal hidden IDs. Full signed-in app/live saving cannot be checked: user-managed Auth refuses session minting; isolated callbacks/cache are explicitly not authenticated acceptance.
- All new migration linter findings resolved by service-only grants; earlier unrelated findings deferred per owner scope. No production changes, new report/attachment, provider document write, general posting or phase two.

## 2026-12-15 — Diagnostic retry stopped before provider dispatch
- Current operation is still failed/attempts=1/fence=1/last_error=dead_letter, updated at 10:48:14; no second worker.claim or provider-response audit exists. Installed _wf_fin_claim explicitly raises operation_terminal_failure before incrementing attempts or dispatch. Read-only service check confirms the recorded owner retains scoped test authority. The later click did not create a second provider attempt; no new Wafeq HTTP response exists to report. Original 10:48 rejection details remain unavailable.
- Root of generic message: scoped runner read only state/ID, proceeded to the terminal claim, generic RPC wrapper replaced its known code, and screen catch replaced it again. Transport diagnostics occur after claim and therefore could not record a pre-claim rejection.
- Fixed scoped preflight to read terminal evidence, durably audit worker.pre_send_refused with provider_request_sent=false/http_status=null and preserve the fixed public terminal code; screen shows the precise no-send refusal. Database terminal gate, attempts, payment/account/invoice and permissions untouched. Exact local regression tests 14/14 pass (no provider request).
- Reviewed related simulation (isolated), explicit recovery (read-only), general worker (posting-disabled, same SQL terminal gate), scoped server function, transport and operations screen; this user-limited change affects only terminal-code propagation and scoped pre-claim diagnostics, not general worker policy or authority. No external send or new document.

## 2026-12-15 — Saved 250 SAR payment rejection investigation
- GET-only official payment enumeration found zero exact-reference or invoice-allocation matches. Existing invoice remains SENT, amount/balance 250, VAT 32.61; account 116 is unlocked, posting and payment enabled. Saved operation has one claim attempt, state failed, last_error dead_letter, no provider ID and no active lease. No provider write or operation/account mutation performed in this investigation.
- The installed transport discarded non-2xx bodies; worker finish retained only dead_letter, not HTTP status or rejection code. Historical worker logs contain no matching rejection response. This confirms loss of diagnostic evidence, not a particular scope/account/validation fault. Precise historical provider cause remains unverified.
- Added safe write-response status/public-code/field-name diagnostics to transport and durable owner-scoped attempt/result audit via existing service-only _wf_audit. Never log provider prose, response bodies, private identity values or tokens. Rejection remains unchanged and no retry added. Substitute-HTTP tests plus scoped runner regressions 19/19 pass. Exact payment failure fix awaits original provider response or separately approved one-operation diagnostic attempt; no resend authorized by this request.

## 2026-12-15 — Actual issued Wafeq invoice readback repair
- Owner claim at 10:38:53 succeeded. Official GET returned SENT, amount 250, tax 32.61, balance 250 and journal jou_MGW6KzJqu7mMPeDXnv3HdZ; three journal lines balance 250 − 217.39 − 32.61 = 0. The previous strict FINALIZED-only post-write proof rejected this actual issued state. Original PATCH response logs were unavailable; no speculative permission failure asserted.
- Added SENT-with-journal acceptance in the invoice proof, service-only finish and saved-payment prerequisite, preserving actual provider status and refusing unknown/draft states. Added safe stage/status logs; no provider body or credentials logged.
- Complete unique-reference and all-field proof passed with three GET requests and zero writes. Administrative read-only recovery updated the existing finding to SENT and released the expired lease with actor=null audit, not a forged owner session. Payment remains blocked, attempts=0; general posting false, no new invoice or payment.
- Targeted tests: 30/30, including SENT recovery without PATCH, missing-journal refusal, persisted status and no repeated UI approval. Signed-in browser check unavailable on this user-managed Auth project. Independent-field printing remains open.

## 2026-12-15 — Existing Dahia girls MOCK execution scope and read-only invoice/payment preview
- Confirmed the owner's existing account link. Added private `execution_enabled` default false and enabled only account `baaeff34-897d-4f34-ac2c-9eb00d0bce61` using explicit owner-request administrative configuration, logged once as `test_execution_authorized`. Global readiness remains false; legacy scopes, account rows, Wafeq synchronization and general posting are unchanged.
- `_bank_fin_ready` and existing guarded financial capabilities admit only a current org owner for an explicitly activated owner-authorized MOCK scope. The existing bank action permission chain remains intact; direct public helper execution is revoked. Six PGlite tests exercise the exact applied migration: link-only refusal, explicit activation, accountant/anonymous/other identity refusal, legacy/real-account refusal and unlink revocation.
- Read-only service-authorized projections reuse POS-1 collection and its original obligation/receipt. Current draft invoice has no source/mapping blocker; total SAR 250 includes net 217.39 and sales VAT 32.61. Payment remains 250, remaining obligation zero; device fee 2 plus fee VAT 0.30 leaves 247.70. No recoverable input VAT is claimed without settlement evidence. One receipt per retained collection and all existing staged operation rows unchanged.
- Payment preview still requires its original official invoice ID; no provider send, new collection, historical receipt rewrite, external accounting acceptance, publication or production change. Current previews are not a browser journey or an official invoice/payment confirmation. Old saved blocked operations are deliberately not restaged by this read-only check.

## 2026-12-15 — Synthetic receipt point-in-time snapshots
- Updated only future synthetic-student collection receipts to issue immediately after allocations, preserving the existing deferred path for other collections and leaving historical receipts untouched. Per-student transaction locking and the existing unique collection link preserve ordering and idempotency.
- Verification: the migration was applied to the connected test project; the financial gate remains disabled. The affected PGlite regression now applies the exact migration and checks two collections in one transaction retain distinct balances. No collections were created in the hosted database and no Wafeq request was made.
- Phase 2/3 financial acceptance remains blocked: the approved school's organization is explicitly excluded by `_test_org_is_synthetic`, has 258 non-synthetic students, and the financial test gate is false. No gate or posting authority was widened.

## 2026-12-15 — Wafeq school policy safeguards
- The policy form only offers linked schools and accepts explicit validity dates. A school financial period requires both dates before approval. Item-specific pricing applies only to the selected item and its school; draft-only issuance produces a DRAFT preview.

## 2026-12-14 — Wafeq phase 2 mapping and POS VAT closure (test only)
- Reused the existing owner-only mapping editor for general extra fees (415 fallback), opening receivables (112, server-enforced ACCOUNTS_RECEIVABLE asset) and POS commission purchase tax through expense.pos_commission. Corrected the engine's per-type extra-fee key to the already-approved dot notation.
- Collection previews claim no input VAT without settlement evidence. The daily-settlement payload books fee+VAT to expense when unsupported; with an approved difference, recoverable flag, document reference and matching 15% purchase-tax mapping it produces a balanced journal debiting VAT account 218 by the actual input VAT. No external tax-return acceptance is claimed.
- Evidence: scripts/sf-phase2-mapping-pos-rollback.sql 18/18 and UI units 3/3; every mapping/financial fixture rolled back, no operation staged or external document sent, financial_posting_enabled stayed false. No production/publication change.

## 2026-12-14 — Wafeq final isolated acceptance assessment (NOT FINALLY ACCEPTED)
- Verified public restore 567/357743/1044; applied saved SQL only to disposable PostgreSQL after the Wafeq migration chain. New approval/tax/reference checks 55/55; actual current reference reads 111 with no failures; automatic server runs observed at roughly eleven-minute intervals.
- Fixed sync statistics for non-full resources without historical removal; hardened isolated approval null fencing and tax-verification writes. Final regression once 1910 passed/8 skipped (Wafeq 468 in 27 files), build OK; original finance five and banking 45 SHA-256 sets identical.
- Current connection/approval/school links untouched; no remote schema migration, provider write, financial/tax activation or publishing. Signed-in browser acceptance blocked by user-managed Auth; visitor guard 2/2 is not section acceptance. Three schools lack fee sources and two school links are unapproved. Full post-change financial/load/recovery acceptance not claimed.
- Final factual report: docs/RIKAZ-WAFEQ-FINAL-TECHNICAL-ACCEPTANCE.md; evidence: docs/wafeq-final-acceptance-evidence/.

## 2026-12-14 — Wafeq mapping and school-link setup (test only)
- Replaced raw Rikaz source entry with searchable actual fee/transport/discount/expense/payment/customer/obligation catalogs filtered by school and year. Added bilingual searchable Wafeq references, account/tax compatibility, Arabic tax names with original names/rates, read-only refresh and empty-resource guidance without long IDs.
- Added mapping and school-link tables, edit/explicit approval/disable/re-enable/cancel actions, duplicate and incompatibility refusals, immutable historical snapshots and owner-only audited server paths. Setup percentage lists actual missing elements and never activates financial posting.
- Actual-import reference acceptance on an isolated Rikaz source fixture: 36/36; real browser desktop/mobile 11/11 with zero failed requests, browser errors or Wafeq calls. Existing real connection/reference hash and original five-table finance fingerprints unchanged after excluding only the registered retired synthetic fixture. Full regression 1,876 passed/8 external-provider skips; typecheck/build OK. No provider writes, posting, production or publication.
- Initial new-helper linter warnings were closed by making them service-only behind authenticated server functions; final migration introduced no new findings. The 1,651 older findings remain under the standing deferred review.

## 2026-12-14 — Wafeq connection lifecycle (test only)
- Existing create/multiple connections, edit, temporary disable/re-enable, OAuth revoke and credential re-entry/reauthorization retained. Added owner-only permanent deletion for completely unused connections and read-only archive for connections with configuration, references or financial history.
- Archive clears local credentials, revokes read approval, increments the revision and stops test/sync/OAuth/Webhook/new-operation writes while preserving organization identity, references, operations and audit. Delete refuses every operational/configuration reference, removes only disposable OAuth states and keeps immutable audit rows with the deleted connection UUID.
- UI exposes status-specific actions and archived state, hides deletion when records exist, and removes cached details after deletion. Fixed two actual defects found by acceptance: OAuth begin was not audited, and OAuth client ID disappeared from the edit form after save. Switching authentication methods now requires the new method's credentials.
- Evidence: real test-Auth lifecycle 33/33; real browser 10/10 with zero external Wafeq calls/errors/secrets; isolated phase-02 27/27; RLS 96/96; full regression 1,853 passed/8 external-provider skips; typecheck/build OK. Existing connections and original financial fingerprints unchanged. Synthetic protected-history organizations retired, accounts removed/disabled, no production/publication/external posting.
- The migration linter again reported 1,651 pre-existing findings; this change introduced none and the standing deferred general review remains separate.

## 2026-12-14 — Wafeq OAuth redirect URI display (test only)
- Added a read-only current-origin Redirect URI below OAuth Client Secret, with an exact copy action and the requested Wafeq developer-portal instruction. One shared builder now supplies the displayed URL, authorization request and token exchange.
- No connection credentials, saved settings, grants, financial records or external-posting controls changed; no publication or external request occurred.
- Verification: redirect/server/callback tests 30/30, typecheck and automatic build OK. Component coverage proves read-only display and copying; a signed-in app-screen pass is unavailable because this user-managed backend cannot mint an agent session.

## 2026-12-14 — OAuth callback diagnosis (test only)
- Current owner connection c6199630-1a45-4e42-b427-8743cdd66931 remains Demo/pending, revision 2, with no access/refresh ciphertext and financial posting false. Both 07:05 and 07:08 authorization states were unconsumed; no recent published or preview OAuth logs were available. Registered published callback returned 302 without parameters. Evidence does not establish whether the browser returned or lost its cookie.
- Confirmed code defects: callback swallowed every error into an ignored search parameter and did not discover organizations after token persistence. Added safe public stage messages and logs, exact approved-origin token redirect, unchanged fenced encrypted storage, and GET-only discovery without implicitly approving any organization.
- Actual owner's live consent/token exchange remains unverified and requires a fresh attempt against updated test code; no publication or database/financial edits occurred.
- Verification: targeted regressions 115/115, including 13 new callback cases covering exact redirect/PKCE, fenced save, discovery, changed origin/revision, replay, missing cookie, provider denial, incomplete tokens, timeout and safe errors. Real running-browser failure/recovery 2/2; automatic build OK. Successful provider consent/token/storage was dependency-injected, not a real Wafeq acceptance.

## 2026-12-10 — Resumed 8.9 (test only)
- Fixed hidden direct/indirect NOINHERIT membership acceptance in the VPS identity check; local PostgreSQL membership semantics 4/4, affected units 33/33; MOCK unsupported connection types now fail permanently before page commit.
- New registered synthetic UI acceptance covers A001 creation/secret/test/reload, A005 conditional fields, A054 persistent storage scan (3/3). Previous evidence remains unchanged; updated 8.2/8.3 local restoration evidence adopted without repeating restoration or password-protection tests.
- Financial raw SHA-256 unchanged through the UI fixture and cleanup; final worker regression and package build/types are recorded in p89-resume. No production, paid resource, real VPS, bank/Wafeq connection or phase-nine activation.

## 2026-12-09 — Phase-seven final-completion continuation (isolated only; NOT ACCEPTED)
- Added a repeatable socket-only recovery/test/retirement runner and committed empty-schema metadata, preserving all previous attempts. Seven recovery parser tests cover enum arrays, overloads, named parameters, nested-default commas and numeric typmods; complete source-catalog equivalence remains unfinished.
- Existing reference approval 21/21 and affected financial scenarios 43/43 rerun. Additional completion checks 62/62 validate prior-payment non-duplication/current pending approval/multiple prior links/cash-cancelled-evidence refusals, four tuition/transport allocations, closed-year repayment, successful explicit full reversal, partial/excess-return refusal, trusted MOCK settlement approval, independently authorized reopening and immutable prior versions.
- Fixed real full-reversal defects (variable collision, cancellation order, missing financial markers and claim revision), and the missing independently gated approved→open transition. Added immutable private statement coverage with exact manifest, integer-halalah opening/closing conservation and no application-role source certification. UI approve/reopen controls now call guarded operations; authenticated financial UI/PDF/Excel journeys remain unverified.
- Detailed evidence ledger computes 97 VERIFIED, 17 PARTIAL, 46 UNVERIFIED out of 160; assertions are not acceptance items. Banking/navigation regression 56/56. Original full five-table financial fingerprints match the historical baseline; local retirement preserves sealed audit and stops PostgreSQL. No publication, original finance writes, external notification, real account use or phase-eight work.
- Phase seven remains NOT ACCEPTED: credit/partial-return processing, complete authenticated isolated backend/browser/documents, full dependency fidelity, historical tracking/export coverage, phase-six complete rerun and a proven performance remedy still need implementation/acceptance.

## 2026-12-09 — Banking phase 07 started (test only)
- Replaced the separate integrations banking strip with a shared main tab and visible central-card shortcut; named banking route function fixed stale page navigation. Signed-in browser 12/12 (desktop/mobile/deep links/back/non-owner/school route), units 80/80.
- Fresh public-data backup/isolated restore verified 530 tables, 59,660 rows and 986 FKs; account metadata 1034 and 395 Storage binaries checksum-verified. Auth password/Vault/full logic restoration/provider automatic backup coverage remains unverified and blocks financial activation.
- Fixed a real bank_match_action replay authorization bypass (permission before prior-result return); closure tests 23/23. Engine 55/55, IBAN 17/17, phase5 50/50, phase4 32/32, access 40/40. Security delta is fourteen guarded authenticated banking RPCs (1592 vs 1578), not fourteen proven vulnerabilities.
- Existing 1000×1000 full rerun: 339.516s, 100 batches, 2000 suggestions/conflicts, zero new suggestions and unfinished runs; first-run acceptance not retrospectively declared passed. Fixture retired and audit retained. Original five-table financial SHA-256 unchanged; no financial writes, publish, bank/Wafeq connection or phase8.
- Progress report carries 160 explicit rows: 7 verified, 10 partial, 143 unverified. Phase7 is not closed; full recovery coverage is the external blocker.

## 2026-12-09 — Banking phase 06 closure (test only)
- Moved central bank administration navigation under owner-only «التكاملات وواجهات API», with direct-link breadcrumb/back and desktop/mobile sidebar state; school reconciliation and its URL remain unchanged. Browser navigation journey passed 14/14.
- Closed multi-child 10,000 = 5,000+3,000+2,000, claim-without-transaction, MOCK auto-trigger, explicit principal grant/revocation, private matching notes, notification dedupe and sealed audit checks in bank-phase6-closure-e2e (20/20 after adding trusted/non-unique reference evidence).
- Tested three previous payments for one transfer, pending review status, full reversal to special handling and the existing manual bank/cash/approval/rejection cycle in one rolled-back SQL transaction; every assertion passed and no finance rows persisted. Fixed full reversal from previous_payment to special handling.
- Added resumable bank_match_run batches, deterministic next_txn pagination and supporting indexes; the UI runs batches sequentially and reports total time/batches. Final 1,000×1,000 measurements and remaining regression results are recorded in the delivered phase-06 report.
- Financial SHA-256 fingerprints remained unchanged; no production, publication, real bank/Wafeq connection, collection, receipt or student-balance change.

## 2026-12-09 — Banking phase 05: guardian transfer-proof claims (test only)
- Fresh public-data backup before migration: 520 tables, 28,700 rows, 965 foreign keys; isolated restore matched. Auth users, Storage binaries, Vault keys and database logic remain outside full public-data restore verification; Auth/Storage inventories and checksums recorded separately.
- Added structured guardian school accounts and legacy fallback, six-step claim submission with private PNG/JPG/WebP/PDF evidence, proposed child allocations, tracking/detail/completion/cancellation, and explicitly granted staff review. No payment, receipt, actual allocation, approval, matching, accounting entry or student-balance change exists.
- Fixed repeat/concurrent submission by removing PL/pgSQL alias collisions, comparing decrypted-neutral payloads, handling unique races and returning the same claim; deterministic storage paths and versioned evidence prevent duplicate attachments/allocations. Fixed dry-run simulator identity ambiguity and non-unique bank-reference handling.
- Added exactly four approved real-school account records on the test database, with four account_save audit entries, correct school/bank/beneficiary/SAR/visibility and not_connected status. Girls' matching legacy Rajhi account was linked without duplication; Ajyal's old text account remains unmigrated pending explicit approval. The eight target cells are four entered, three awaiting data and one awaiting confirmation.
- Retired organizations now disappear from central indicators/accounts/sync log, school reconciliation/transactions/imports/details, staff claims and guardian accounts/claims/detail/cancel/attachments/new submission; historical audit remains readable and sealed.
- Final evidence: phase-05 server 50/50; browser 9/9 with desktop/mobile, real PNG+PDF, one-row/double-submit readback, signed attachment and actual Excel content; phase-04 server 32/32; access 40/40; phase-04 browser 10/10; units 50/50. Financial counts and sums matched the pre-change backup for sf_collections, sf_receipts, sf_obligations, sf_credit_moves and sf_allocations.
- Synthetic fixtures retired (zero active phase-05 groups), proof objects removed, sealed bank/claim audit retained; four actual school accounts preserved with zero claims/transactions/simulator runs. No production, publish, bank/Wafeq/provider connection or external message. Existing unrelated 1,578 advisor findings remain deferred. Report: RIKAZ-BANKING-PHASE-05-PARENT-CLAIMS.md.

## 2026-12-09 — Banking phase 04: transactions, statement import, logos and simulator (test only)
- Fresh public-data backup before migration: 517 tables, 28,295 rows, 959 foreign keys; isolated restore matched all counts. Auth users, Storage binaries, Vault keys and database logic remain outside that public-data verification.
- Added year-independent school reconciliation overview, transactions, six-step XLSX/CSV import, mapping templates, import/error log, read-only source/detail, private bank logos and test-only dry-run simulator. Strong duplicate identities link additional sources; missing/ambiguous identities stay in review; reversals link their original and change only its lifecycle status.
- New explicit bank_reconciliation view/import grants have no principal/accountant default. No payment, receipt, allocation, approval, student-balance, Wafeq, production, real-bank or publish action was added. Existing sealed bank audit history is retained; protected synthetic organizations are retired rather than force-deleted.
- Evidence: bank-phase4-e2e 32/32; parser/model units 26/26; phase-02/03 access regression and real-browser journey results recorded in the delivered phase-04 report. Financial fingerprints for collections, receipts, obligations and credit moves were identical before/after. Existing unrelated advisor findings remain deferred.

## 2026-12-07 — parent-request continuation form removed (test only)
- Removed the child-continuation form and school responses tab from /app/family-requests for guardians and staff. Ordinary guardian requests, staff processing and the independent transport workspace remain unchanged; existing continuation data and RPC permissions were not deleted or altered.
- Legacy continuation query links now open the ordinary parent-request page. Component tests prove guardian self-service and staff processing remain while neither continuation component renders; navigation/continuation regression 35/35 and preview build OK. Signed-in browser verification remains **غير متحقق** because this user-managed backend cannot mint a preview session. No database, permission, production or published change.

## 2026-12-06 — transport address (test only)
- Added an optional per-semester address to manual placement/edit; the existing guarded subscription RPC stores it and audits the supplied payload. Request confirmation copies the saved address; historical accepted/confirmed requests are resolved for the exact student/school/year/semester without rewriting history. Charges, cancellation and permissions are unchanged.
- Allocated students and shared selected/full Excel/PDF/print use one address column; authorized student-account subscription details and guardian child account show the same address. Subscription request cards and the guardian request form already display the saved address and remain intact.
- Targeted export/placement/address-save tests: 11/11; preview build OK. Explicit clearing does not resurrect the historical request address. Authenticated browser readback remains **غير متحقق**: preview-session minting refused on the user-managed backend and the earlier independent fixture could not sign in. Existing advisor findings predate these migrations; no new findings introduced. No production, publication, external sending or real payment.

## 2026-12-06 — bus-roster selection/export and cancellation-rule review (test only)
- Added per-allocation and select-all checkboxes, Excel, PDF and print in «الطلاب المسكنون». Selected rows are exported when any are selected; otherwise all currently authorized rows are used. School, stage/grade/section, bus, year, semester and subscription type share the same screen/export values; shared report helpers retain active school/group branding. Allocation ordering/scope changes reset selection.
- No financial policy changed. Existing full-semester cancellation deactivates the seat and sets its unconfirmed obligation to void/zero while retaining history. With recorded payment of 0/400/1,000 against a 1,000 subscription, account readback yields respectively 0/400/1,000 credit and zero remaining; payments are retained, not automatically refunded or reversed. Accounting-confirmed obligations reject cancellation and require an approved settlement; cancellation does not calculate days used or pro-rata deductions.
- Verified 55 targeted component/export/isolated-database checks; preview build OK. Real-account browser export/cancellation remains **غير متحقق** because a user-managed backend preview session is unavailable. No production database change, migration, publication, external message, refund or real payment.

## 2026-12-06 — bus-placement edit and cancellation (test only)
- Added row actions in «الطلاب المسكنون» to change the bus/subscription or cancel the selected semester. Exact allocation ID is resolved through authorized sf_get; existing caps.transport and sf_transport_save remain the authority. Editing preserves the saved start date; cancelling deactivates the allocation and preserves financial history, with confirmed-accounting settlement guards unchanged.
- Subscription charges already originate in sf_transport_save from approved school prices. Isolated database tests verify one 1,000 charge in sf_get after repeated placement, bus changes preserving student/allocation IDs, and cancellation removing the roster seat while retaining a void financial obligation. No duplicate charge writer, SQL migration, permission change, actual payment or external message.
- Signed-in browser save/readback remains **غير متحقق**: the user-managed test backend cannot mint a preview session. Component and isolated database checks do not substitute for a real-account journey; no publication or production data changed.

## 2026-12-06 — transport subscription requests (test only)
- Moved parent requests then transport under «الطلاب والقبول». Transport includes buses, actual allocated students and subscription requests; family request saves duration term1/term2/year, requested route, district, address/building and pickup/drop details. Existing route catalog is absent: route is requested text, not a fabricated configured route.
- Verified guardian phone save/reopen, school note, refusal/reason visible to guardian, full-year browser approval readback, two actual semester subscriptions in chosen bus and desktop/mobile roster. Server checks 9 before placement + 11 after: missing address, guardian/other-school action denial, before-placement atomic refusal, full year, replay prevention, rejection/no seat and legacy bypass refusal; unit tests 29/29. Existing student placement remains separate; no real payments, external messages or publishing. Protected fixture retired through TestRun.
- Four new authenticated-definer warnings were reviewed as intentionally callable RPCs with existing authorization checks; unrelated old findings remain deferred. No accounting/Wafeq confirmation claimed.

## 2026-12-06 — school parent requests and transport navigation (test only)
- Added standalone «طلبات ولي الأمر» with «الطلبات» and «رغبات الاستمرار» in school navigation; /app/family-requests now distinguishes staff processing from guardian self-service, preserves the chosen tab in its URL, and refresh restores saved choices. Legacy admissions parent-request links remain valid; duplicate sidebar entry removed there.
- Added standalone «المواصلات ← طلبات المواصلات» pointing to the existing authorized queue, with no new requests, transport fees, seats or permission grants. Owner's opened school includes both sections; group operations remain available separately.
- Verified 21 browser checks with independent principal, owner and guardian on desktop/390px, actual guardian request and saved continuation/transport replies; existing continuation browser 14/14 and server scope/identity 19/19; navigation tests 24/24; preview build OK. TestRun retired fixture/protected history and removed test accounts; no publish or external sends. Screenshots: /mnt/documents/school-requests-navigation-2026-12-06/.

## 2026-12-06 — child continuation and transport (test only)
- Verified existing guardian /app/family-requests and staff /app/admissions?tab=family_requests before edits. Added one nested continuation tab, no new sidebar entry; school campaigns use next group-created preparing year without switching the current enrollment. School controls grades, opening and Riyadh deadline; full eligible roster includes nonrespondents and stage/grade/choice/transport filters.
- Independent child replies preserve stay/transfer/leave choices, optional leave reason, separate outbound/return points and approved per-term prices (missing is not zero). One student+org+target-year reply, revisions and attributed history; approved placement/closed source year lock continuation. Actual promotion stays in existing school flow and appears in family readback.
- Guardian internal transfers reuse ad_transfers and incoming/outgoing staff lists; receiver accepts explicit preparing-year section, execution waits for current target year/effective date. Guardian changes may cancel a pending/accepted future linked transfer, never executed transfers. Fixed real global ref collisions across groups and a new ambiguous counter variable discovered through browser failures; final retests exclude those failures.
- Pending transport reads in existing transport and finance transport pages. Confirmation uses sf_transport_save only after approved enrollment, available bus/capacity and approved frozen matching price; no seat/obligation on saving a wish. Receiving price changes require guardian reconfirmation. No separate finance ledger or Wafeq confirmation.
- Initial verified acceptance: browser 14/14, promotion/receiver browser 4/4, readback/current parent request browser 3/3; server 19/19 + lifecycle 8/8 + deadline 2/2; preference/finance units 48/48. Final post-change rerun and regression evidence recorded below before closure; no production, publication or external messages. New tables are additive and original academic/financial identities remain intact; prior advisor findings remain deferred.
- Final fresh fixture rerun: same 21 browser checks, server 29/29 (deadline tested before source-year approval and asserts the exact closure reason), existing transfers 31/31, RLS 96/96, units 48/48; preview build OK. Both synthetic groups retired and accounts returned to pool through registered TestRun, protected history not force-deleted. Evidence: /mnt/documents/child-continuation-2026-12-06/.
- Limitations: no existing route/stop catalog, sf_transport has one bus per child/term. Independent pickup/drop points are captured; selecting two separately catalogued routes/buses remains incomplete pending an approved extension of that existing transport contract. Target year is the group-created preparing year, not already-current (which would close source enrollment year). Automated future-date execution was not time-travel-tested here; existing immediate/future transfer regression passed. Not a blanket full feature closure.

## 2026-12-05 — confirmed electronic gateway receipts (test only)
- Completed attachment continuation: frozen gateway metadata on verified collections and deferred internal receipts; safe names/transactions/date/currency/allocation shown in guardian/student payment records and statements, shared receipt screen/print/PDF. New automatic gateway snapshot omits actor/payer, historical/manual snapshots unchanged. Added one issuance audit event; no parallel ledger or Wafeq confirmation.
- Found and fixed document branding mismatch: guardian active context was school B while receipt belonged to A; receipt now uses its own frozen school name and authorized school logo, without global branding mutation.
- Acceptance: original gateway browser 21/21 and server 33/33; receipt browser 12/12 and server 23/23; final settled desktop/390px captures and electronic print/PDF re-download verified; units 75/75; RLS 96/96. Both school defaults use their differently mapped providers; 400 of 1000 → 600 remaining, one unchanged receipt under five concurrent replays, failure/cancellation no collection. Accountant cash receipt keeps name; bank transfer keeps existing review; unlinked child and other-school accountant refused.
- Electronic and manual PDFs each contain exactly one page; visually reviewed rendered images without OCR. Electronic PDF/preview/print has 400 SAR, gateway A/transaction and no issuer; manual PDF/preview retains independent accountant. Evidence: /mnt/documents/gateway-electronic-receipts-2026-12-05/.
- Setup/test defects corrected: accountant is teacher-type membership plus branch finance grants; cross-school guardian links use upsert_student_guardian; JSON amount is numeric-string; authorized row-filtered direct read returns empty (not necessarily error). Initial failures are not counted as final acceptance.
- Before migration, verified 185 typed payment/receipt/allocation backup rows with counts/checksums; not a full recovery backup. Existing 1519 advisor findings predate this change, no new findings; broader review deferred by standing instruction.
- External provider sandbox remains untested (no provider account); non-simulated activation and production hard-disabled. No publication, real provider payment, external message or production changes. Fixture cleanup through registered TestRun.


## 2026-12-05 — custom payment gateway (test-only, simulated acceptance)
- Added «الخدمات المتصلة ← إضافة ربط جديد ← بوابة دفع مخصّصة», reusable request/response mappings, header/Bearer/Basic configuration, encrypted server credentials, query/HMAC verification, draft/test/school-default management and gateway status cards. Two differently configured simulated providers were created from screens; unsupported verification cannot activate.
- Guardian «ادفع الآن» creates an authorized actual-obligation intent. Hosted-page opening/return leaves balances unchanged; server verification checks exact amount/currency/reference/transaction then calls unchanged sf_collect with owner delegation and initiating guardian audit, producing one existing internal receipt. No Wafeq/accounting confirmation is asserted, and electronic payments never enter bank-transfer review.
- Acceptance: browser 21/21, gateway server 33/33 (including signed HTTP B webhook, five concurrent confirmations, mismatch/refusal cases), targeted units 73/73, RLS 96/96, preview build OK. Test child: 1000 SAR due, 400 paid, 600 remaining, exactly one 400 internal receipt; failures/cancellation add no collection. Screenshots: /mnt/documents/custom-payment-gateway-2026-12-05/.
- Fixed test-only organization lookup and inherited table grants after reproducing failures; corrected browser child selection instead of toggling an already selected child. Existing 170 payment/allocation/receipt rows were backed up and checksum/count verified before changes; this is not a full disaster-recovery backup.
- Scope limitation: provider simulator is in-process, not a real external sandbox. External provider activation is deliberately unavailable until approved host/documentation/credentials, DNS-resolution safety and external test-payment verification are supplied; current test button cannot activate non-simulated gateways. Production is hard-disabled. Test fixtures are cleaned with TestRun; immutable financial history is retired rather than forcibly removed. No publish, external messages or real payment.

## 2026-12-05 — staff own payment requests (test only)
- Fixed the empty-list regression for staff with procurement view but no review/approval rights: the shared DisbList now unions existing own and review RPC pools, deduplicates by ID and sorts newest first. Own-only users still read only their own pool; SQL, role defaults and approval rights are unchanged.
- `src/test/procurement-disb.test.ts`: 16/16. `scripts/pc-own-requests-journey.py`: 6/6 — officer submits 125 SAR through the form, sees the request once with running status on desktop/390px and reopens the same ID, another officer's request is absent and refused through RPC/direct link; owner and branch reviewer retain both records. Screenshots under `/tmp/browser/pc-own-requests/`; preview build OK. Synthetic fixture removed. No publish or external sending.

## 2026-12-05 — Internal student transfer (test DB)
- Verified `/app/admissions` and added the «النقل الداخلي» sub-section plus «نقل داخلي» in the student file. RPC-only `ad_transfers`/`ad_transfer_events` scope outgoing requests to the sending school and incoming requests to the receiving school. Creation needs source placement authority; only the receiver can accept/reject, and only the sender can cancel before execution.
- Receiver chooses an offered grade/section in its current year. Revision and idempotency checks, active-enrollment and one-open-request guards, reason requirements, same-group/active-school checks and destination capacity are enforced on the server. Due acceptance atomically ends the source enrollment, updates the same student row to the destination school and creates the new active enrollment; login and guardian links are unchanged. A daily 00:05 Riyadh reconciliation handles future effective dates, while authorized detail reads activate due requests.
- Evidence: `scripts/internal-transfer-e2e.ts` 31/31 and `scripts/internal-transfer-journey.py` 9/9. Browser evidence includes outgoing, incoming, completed same-ID detail, old-school absence and new-school presence under `/mnt/documents/internal-transfer-2026-12-05/`. Regressions: admissions 18/18, placement 24/24, RLS 96/96, typecheck OK. The placement fixture was updated to the current allocated-year API without changing its rules.
- Synthetic organizations, schools and accounts were removed. No production, publish or external messages.

## 2026-12-05 — School uniforms (test DB)
- Added «شؤون الطلاب ← الزي المدرسي» for the school principal and system manager. The form uses school_year_structure for the selected year, filters grades by stage and clears them on stage/year change; uniform_save re-checks the school/year/stage and every allocated grade, writable year, management role, revision and HTTPS map URL. Draft/edit/publish/hide are RPC-only.
- Multiple PNG/JPEG/WebP images use the existing private rikaz-files service and school file-size policy. The UI previews, reorders and chooses a primary image. can_read_file permits school management, or a guardian only when the uniform is published and a verified can_follow child's active enrollment matches school + year + stage + grade. No direct catalogue table access.
- Guardian «الزي المدرسي» lists verified children across schools and returns each child's own matching uniforms, supplier/address/map and zoomable gallery; unselected grades get «لم تُتح المدرسة زيًا لهذا الصف بعد». uniform_family_get rejects drafts, hidden records, other grades and unlinked children.
- Evidence: scripts/uniform-e2e.ts 27/27; scripts/uniform-journey.py 7/7 (principal draft + two images + reopen + publish; guardian desktop/390px, zoom, unselected grade, second school, hide). Loaded 720px images were verified after the short signed-URL wait; the map opened in a new tab. scripts/uniform-transfer-e2e.ts 6/6 used the real promo_apply_with_transfers → school_year_approve path: source uniform before approval, receiving school/year/grade and only its uniform after approval / old link refused. Model tests 3/3, typecheck/build OK, RLS regression 96/96, family-access 16/16 and family-readonly 30/30; the two older family fixtures were updated to allocate their grade through school_year_structure_add before creating sections.
- Synthetic schools, accounts and all storage objects were removed. No production, publish or external messages. Evidence folder: /mnt/documents/uniform-2026-12-05/.

## 2026-12-05 — payment-request bulk actions and report branding (test only)
- Added visible-row checkboxes/select-all and selected-only Excel, PDF and print actions. Stale or filtered-out IDs cannot enter the bulk data; original full-list exports remain unchanged. Pure selection/search/status tests 10/10 and typecheck passed.
- Corrected group letterheads to use `organizations.logo_path` rather than the signed-in user's avatar. School contexts keep `schools.logo_path`; branch-request details override the consolidated group letterhead with their school. Print/PDF waits for the school logo data URL, closing a fast-click race that initially stamped the group logo. Group logo upload is available on the schools page.
- Fresh isolated browser journey 8/8: two selected refs in Excel and print, unselected third excluded, PDF downloaded (one A4 landscape page) and rendered visually with the group logo, branch detail and school workspace showed the distinct school logo, and 390px selected actions had no horizontal overflow. Existing two-stage approval/commission/payment journey rerun 6/6. Synthetic organization/users/requests/logo objects removed; no production, publish or external sending.

## 2026-12-04 — achievement records in learning outcomes (test only)
- Added «سجلات التحصيل» under learning outcomes using only the caller-authorized record list, with source links and metadata-only Excel/PDF/print. Free-text document scores are not converted into measurements.
- Fresh isolated fixture: sv-ach-e2e 155/155. Browser: supervisor, system manager, principal and teacher saw scoped records; school B (outside availability) did not appear; supervisor opened the diagnosis source with pre-score 38 and downloaded one-row Excel and one-page PDF. Unit tests 27/27.
- Unverified: phone visual overflow; persistent measure/action-to-form linking; and the full baseline-38 → intervention → post-measure → decision journey. No publish or external sending.

## 2026-12-01 — stages/grades tab redesign: implemented and tested for this attachment
- Authorized test project only: czoaudsfbinpkwqsmhrd; migrations 20261201081612_07bf2833-3e67-42ca-ac33-b44c437d914c and 20261201082026_f4da4357-ac47-4b34-8de5-01e62a0d01f7. No production, deployment, VPS or real external messages/OTP.
- Single school/year controls, RTL expandable stage cards, atomic stage/grade additions with automatic parent and immediate counter/list updates. No duplicated catalog/allocation widgets or year creation inside this tab. Native mobile selectors use separate full-width rows.
- school_year_structure is the shared RLS-bound read source for the central tab, school read-only structure and section creation options. Links preserve selected school/year/tab. New explicit stage/year links and existing grade/year links prevent unconfigured fallback. Legacy effective allocations snapshotted once; definitions/section/history IDs not rewritten.
- year-structure-e2e 20/20: two schools/two years, reverse-insertion academic order, duplicate refusal, principal/anonymous/direct-write refusal, reuse of definition IDs, section creation, unconfigured refusal and audit count. RLS regression 96/96; offered-grade regression 8/8; pure model 3/3.
- Signed-in owner browser 10/10: stage/grade added without reload, duplicate refused, same-school/year read-only structure, grade selected and new section saved/read back, other-school empty and other-year independent, loaded desktop 1973×1204 and phone 390×844 without horizontal overflow; zero page runtime errors. Screenshots reviewed visually. Synthetic fixture cleaned via TestRun and test accounts released.
- New authenticated SECURITY DEFINER warning reviewed: intentional owner-only atomic audited RPC, anon denied, nonowner denied in tests; not an unguarded write. Existing 1,460 findings remain deferred, not fixed or claimed clean. Foreign-key indexes added.
- Hook TS2686 quotation was not a genuine reference in use-mobile.tsx; hook imports remain unchanged and preview build OK. Detailed Arabic report: docs/year-structure-results-20261201.md. Prior unrelated roadmap items remain open.

## 2026-12-01 — school/year continuation: partial acceptance, not closed
- Hook TS2686 phrase absent; original hook already imports useState/useEffect and was not changed. Preview build OK.
- Shared transient school/year selector drives student list/search/count/export builder, sections, course assignments, manager timetables, grade periods/plans, staff dashboard metrics and finance selected-year views. Explicit empty/revoked selections do not fall back; revoked content disappears after access recheck.
- Applied test-only migration 20261201053835 after saving prior functions/grants in docs/rollback/workspace-years-before-20261201.sql. First transaction rejected a nonexistent gradebooks.year_id and left no objects; corrected policy uses period_id. Isolated apply/revoke/rollback 9/9; selector rules 6/6. New linter warnings reviewed: two authenticated SECURITY DEFINER entries are intentional guarded RPC/policy boundaries, anon refused; 1,449 previous findings remain deferred.
- Live synthetic workspace server fixture 7/7; schools-e2e 14/14. Staff counter failure was a stale assertion counting memberships instead of HR employees; now asserts account-only zero then one actual teacher+administrator = two.
- Regression rerun: year-transition 23/23, withdrawal 13/13, homework 37/37; these server checks do not establish the full browser acceptance requested.
- Final RLS regression 96/96 passed after the new gates; no publication or production changes.
- Browser owner A 2026/2027: 2 students, 3 HR staff, 1 section; preparing 2027/2028: 0 students/sections/courses and staff unchanged; navigating to students retains empty selection; current-year return and closed-year search isolate rosters (5 checks). Two-account owner/principal screen grant and live revoke succeeded (2 checks); screenshot confirmed data removed.
- Exact financial browser acceptance did not complete: synthetic fixture creation failed at sf_create_tuition with fees not configured/approved; no claim of 3,600-SAR parity. The fixture was cleaned/retired through TestRun, with protected finance history retained and test accounts released. Receiving-school promotion remains unimplemented, full branch/withdrawn/student/teacher/accountant browser cycle and server finance/export year gates remain open. See docs/workspace-years-acceptance-20261201.md.

## 2026-11-24 — integrated financial system attachment: review only
- Read all 31 sections and inspected existing academic, family, finance and bus columns; finance RLS and family/finance RPC definitions/execute permissions; student detail source and existing mobile-auth documentation. Official Wafeq authentication, invoice/payment/credit-note and listing documentation reviewed. No Wafeq implementation found in inspected project source; available workspace connections are empty.
- Saved assessment, dependency-ordered execution and recovery prerequisites in .lovable/reviews/financial-system-review.md. Backup/restore, isolated Wafeq access, provider capabilities and hosted acceptance remain unverified. Financial packages and mobile financial routes remain unimplemented; no fabricated API contract generated.
- Reported hook phrase absent: current use-mobile imports React hooks explicitly, error not reproduced. Observability build/runtime logs unavailable, so no compilation claim. Documentation and scope memory only; no code, migration, data, account, membership, secret, VPS or publication changes. Database Engineering skill used for the review.

## 2026-11-17 — prompt-473 support classifications/contact
- Eight main topics and 31 requested subtopics, paired selectors in own/internal forms, contact name/phone, review/detail/list/export readback. Atomic support_submit delegates existing school/requester/assignee/file checks; validation trigger rejects invalid parent/child and phone; retry key preserves the original result. Existing categories/tickets remain unchanged; no operational finance or transport features added.
- Database linter's two new authenticated SECURITY DEFINER notices are intentional guarded RPC boundaries; anonymous execution revoked, list rechecks support_can_read. Pre-existing linter notices not changed. Verified: 12 model tests, 10 live synthetic checks (taxonomy parity, both creation paths, retained contact, idempotence, bad child/phone and anonymous rejection); browser internal creation → review → submit → hard reload confirms contact/phone/topic. Desktop and 390px screenshots reviewed, no overflow or page errors; preview build OK. Synthetic fixture retained, no cleanup, publishing or protected-group data changes. Call-specific creation screens remain unchanged.

Status values: **done** (server + browser evidence), **partial** (built, some tests missing), **open** (not built), **blocked** (external).
Updated: 2026-11-01.

## 2026-11-17 — prompt-443 supervision (acceptance still partial)
- New migration 20261117054054 adds internal-by-default followups, teacher internal_notes/event stripping, plan person/year/term scope checks, legacy DOC refusal and caller-scoped recommendation indicators. No old migration edited.
- Sequential synthetic evidence: four distinct published lesson conflicts and four adjacent allowed boundaries; second linked plan revision independently approved with record-specific owner delegation; peer documentation UI submitted and owner approved; annual/term/weekly real linkage and actual UI copy draft; out-of-scope activity person/handover refusal; internal session omitted for teacher/peer; indicators equal permitted detail counts; matched supervisor recipient reads followup, assignment ended then exact old authenticated file request replay and new open-UI download refused; five real JPEG/PNG/WebP/PDF/DOCX uploads/download byte equality; all four owner/principal/teacher/peer display-print rows equal with PDF/Excel downloads; teacher actual internal note omitted by RPC/screen/print; documentation two windows and recommendation stale retain text. 27 isolated tests pass. Remaining explicitly in unified stage3 report; camera/GitHub unverified. No Malki/production/publish/cleanup/Auth or membership edits.

## 2026-11-17 — prompt-442 supervision (partial, not acceptance closure)
- New test-only migration 20261117052219: separate approved-plan revisions and immutable approved status; published-timetable visit guard; handover handler/scope preserving author; evidence validation metadata and direct supervision Storage deny; authenticated upload/read server functions validate real bytes and digest without signed URLs. Legacy DOC explicitly unsupported; DOCX active/embedded relationships refused.
- Sequential real browser: new live supervisor assignment → plan submit/principal return/resubmit/approve; independently approved revision preserves original; visit schedule/execute/document/submit/principal approve/teacher acknowledge/PDF evidence/submit/independent verification; principal peer coordination/execute/participant reflection readback and internal-document denial; open recommendation handed to principal after new assignment ended, original author retained, old supervisor denied. Published synthetic timetable via publish_timetable, matching lesson verified (four distinct conflict cases not yet accepted). Full report form+followup display/Excel/PDF/print principal, Excel owner/teacher; two-window stale refusal retains input, canceled tab navigation retains input. 25 isolated tests pass.
- Incomplete: four published lesson conflicts live, all-role export matching, DOCX/image live upload/preview and fully parsed content validation, documentation navigation guard, independently scoped activities/people, original stage-3 indicators and linked-plan journeys. Prior signed links not retrospectively revoked; immediate absolute access-stop condition not satisfied for already-issued/cached data. Camera/GitHub separate unverified items. No Malki/production/VPS/publish/cleanup/account or membership edits. See latest table in docs/supervision-stage3-status.md.

## 2026-11-17 — prompt-441 supervision continuation (partial)
- Added year/term and teacher/course filters, plan-period date overlap, clear filters, snapshot plan report and caller-scoped visit-summary report via common Excel/PDF/Arabic print. Added visit exit warning, plan-scope dirty tracking, review-navigation confirmation, copy-goal responsible/deadline reset, and exposed the already-authorized teacher comment after approved visit.
- 21 isolated checks pass. Real sequential browser: principal incomplete draft save/leave/readback; principal full plan submit → owner reasoned return → principal correction/resubmit → owner independent approval/readback (execution not started); principal self-approval refused; schedule/reschedule/reasoned cancellation with reload; plan/visit Excel and PDF downloaded, Arabic PDF rendered and print inspected; teacher mobile comment persisted after reload with approved status; owner and both teachers scoped detail without overflow; ended supervisor direct RPC refused. No database timeout or automatic retry. Two selector mismatches corrected against the same state; do not label them database pressure.
- Previous 2a9a0e3d content verified in git tree; GitHub commit exists (200) but zero Actions runs matched. Continuation code a68a0797 absent on GitHub at read (422); report saving creates a later identifier. No publish/VPS/messages/new accounts/membership changes/cleanup/migrations or Malki writes. Full stage-3 acceptance remains open; see docs/supervision-stage3-status.md for missing implementation versus unverified journeys.

## 2026-11-16 — prompt-399 answer key + photo improvements
- Teacher bubble panel shows the per-model key (from question correct answers) and prints a model answer sheet; no key upload needed.
- Photo grading: auto clarify, brightness/contrast, rotate, auto-orientation, marked preview. Evidence: exam-model tests (dim sheet unreadable before, read after); exam-scan-journey on a rotated faded synthetic photo → 3/5, blank Q3 left for teacher. Real phone camera on paper: غير متحقق.

## 2026-11-16 — prompt-398 paper/bubble tests for students
- exam_get hides questions/models from students and guardians for paper/bubble delivery; student page explains hand-in steps (no online submission). exam-e2e 41/41, exam-journey 20/20 (desktop + phone).

## 2026-11-16 — prompt-396 tests acceptance (test DB, synthetic exx- accounts)
- New: exam_paper_grade (server-side paper/bubble scoring by model; refuses untargeted, unknown model, unresolved marks, second sheet; retry-safe). Photo screen now calls it; unclear marks must be resolved manually.
- Student solve form hidden after submission; test history/answers shown with Arabic labels.
- Evidence: scripts/exam-e2e.ts 39/39 PASS; scripts/exam-journey.py 18/18 PASS (teacher, targeted/untargeted student, guardian; 1280 + 390). Vitest exam suites 22/22.
- غير متحقق: real phone camera on a printed sheet; GitHub checks for this commit. غير مكتملة: model assignment per student, multi-section, server timer, signed QR, stored sheet image.
- Cleanup leaves empty synthetic orgs (academic_years owner guard) — existing issue.

## 2026-11-16 — Missing students in exam targeting
- Follow-up flow sweep: read ExamCreate, homework creation/edit Entry/Page, ExamPaper/PhotoReview, SubmissionsPanel/StudentReview, ExamSolve, homework detail/late-joiner/student detail, HomeworkList family/staff paths and StudentHomework. Corrected homework no-selection/loading/error/empty differentiation and roster cache scope, family lookup errors formerly shown as absent records, and bubble camera access before target loading. Other inspected panels already distinguish drafts, no targets and filter misses, or submit through server target validation. 16 targeted checks passed; no permissions or settled rows changed.
- Read live SQL definitions: save_homework/_save_homework_v0, exam_draft_save, publish_homework/_publish_homework_v0, hw_tick, _hw_join_trg, _hw_enrollment_trg, late_joiners, decide_late_joiner, student_homework, hw_state, exam_submit and record_paper_submission. Creation validates selected active section/year; publication freezes only eligible targets and rejects zero targets; scheduled/reminder jobs use those targets; join/transfer handling follows existing settings and preserves history. These paths were read, not executed. No missing-course creation query was introduced there. Existing job notification wording and settled records were deliberately left unchanged.
- Uploaded screenshot shows no course/section selected while searching for 1010. The roster query was intentionally disabled until a course was chosen; this is not evidence of an RLS rejection. Existing courses/enrollments/students policies were read without modification.
- Added explicit selection/empty-enrollment/no-match states, disabled search before selection, clear-search recovery and context-complete roster cache key. Changing stage, grade or course clears stale search. No database, accounts, notifications or publication changes.
- 13 targeted checks passed, including four synthetic component interactions: atomic save, no unscoped query, exact section/year/active filtering, no-match recovery and no fabricated empty-roster targets. Authenticated hosted readback remains unavailable for external Supabase; these are isolated tests, not account acceptance. React is explicitly imported in use-mobile.tsx; reported TS2686 text is absent from the current hook.

## 2026-11-16 — prompt-394 examinations (partial, not full acceptance)
- User explicitly changed tests only to preliminary result → review → approval → publication; homework remains immediate. New test-only migrations add delivery/duration, persisted A/B/C variants, remapped keys, revision-bound review/approval, atomic exam_draft_save and electronic exam_submit over existing attempts/grades. Old correction path also routes tests back into review. No data/account/provider/production changes or site publication.
- New five-step ExamCreate: delivery, date/instructions, permitted stage/grade/course-section, roster search/individual/all-visible selection, explicit missing C-Smart, question reorder/options/model answers, A/B/C, student preview, atomic draft save. ExamSolve handles MCQ/truefalse/text; manual text marking uses existing grading panel. Test result panel has review/approve/publish and filtered Excel/PDF/print controls.
- Bubble QR now includes form; wrong form/student/test refused in model checks. Re-upload for an already received student is rejected by UI, with correction routed to existing grading. Manual camera answers show the correct option before initial save. This is NOT signed QR verification or durable scan-image/hash history.
- Verification: 46 targeted checks plus one mocked creation interaction passed. Actual migration function bodies tested in PGlite with synthetic dependencies: remapped keys, nonteacher key stripping, student denial, test hidden/homework immediate, approval-before-review refusal, stale revision, change resets approval/history. Not a full hosted SQL acceptance or complete schema replay.
- Live browser desktop/mobile returned /auth, zero runtime errors/overflow; screenshot shows login, not exam interface. Hosted account journeys, answer submission/readback and guardian result visibility remain unverified. Phone camera device, perspective/blur image suite, multi-section targeting, enforced duration timer, incomplete draft saving, answer-detail disclosure settings and durable signed scan audit remain incomplete.
- GitHub: base c0b77d0d2db720daf0ac9cbd11c1312b5f908097 exists, isolated-checks succeeded at 08:58:11 UTC. New observed 563aebb76e49b2c160b6007c2e97de3d23cb3322 absent at check time (422). Local changes continue to be committed by the harness; no success claimed for this version and no push/workflow/deployment performed. Security lint introduced warnings resolved with invoker wrappers/private implementations; 1164 older findings remain.

## 2026-11-15 — Ready stages and grades in their add dialogs (prompt-376)
- Added AcademicPresetPicker to both «المراحل ← إضافة» and «الصفوف ← إضافة», reading existing base and organization catalog entries, with grades filtered by available school stage and correctly filling stage_id/name/order. Existing manual fields, owner-only save path and data remain unchanged; no migration or deployment.
- Added isolated picker interactions; hosted authenticated saving remains unverified because external Supabase has no available test session.
- 16 targeted tests passed: two stage/grade picker interactions, one subject picker and 13 existing database rules. Fixed a test callback typing error detected by the preview checker; no production or database changes.

## 2026-11-15 — Ready academic subject choices (prompt-375)
- Added the exact supplied kindergarten, primary and middle-school subject lists as reusable presets; lower-primary computer enrichment and third-middle critical thinking retain their exact distinctions. No secondary-school subjects were invented.
- The existing «المواد» create dialog now offers stage → grade/level → subject selectors, filling the name without manual typing. Existing manual add/edit, department/code fields, school scope and RLS save path remain unchanged. No automatic inserts, course creation, record updates, migrations, accounts, provider calls or publishing.
- Authenticated hosted creation cannot be verified with external unmanaged Supabase; isolated selector and exact-list tests are recorded separately from that missing acceptance.
- Verification: 22 tests passed across exact subject lists (13), selector interaction (1), existing form interactions (3), and academic permissions (5). Latest preview build OK at 12:06:26 UTC. Root AGENTS.md remains over its size budget; the focused form architecture rule is recorded in src/components/AGENTS.md.

## 2026-11-15 — Security findings remediation
- Applied test-only migration `20261115115859_bc5455f8-2d87-4641-9453-5ba5fbe8041a.sql`: academic_catalog_read now requires platform-admin identity or approved live membership in an active organization/school. No records, memberships, old migrations, provider settings, production/VPS or deployment changes.
- Hosted quick rescan at 11:59:24 UTC no longer reports the academic_catalog exposure; leaked-password protection remains active and unresolved because it is an external Supabase Auth setting, not a browser-code fix. No paid upgrade was initiated. The migration introduced no linter findings; 1167 pre-existing linter findings remain outside this selected remediation.
- Added actual-migration isolated PostgreSQL role tests in src/test/academic-catalog-security.test.ts. These do not substitute for authenticated hosted UI acceptance, which remains unavailable for external unmanaged Supabase. Existing root/mobile code contains no reported malformed symbol and was not edited. Latest observed preview build: OK at 11:59:13 UTC.
- Verification: 10 new academic-catalog role tests and 13 existing package database tests passed (23 total). Hosted policy readback matches the applied migration. Marked only the verified catalog exposure as fixed; leaked-password finding remains active.

## 2026-11-15 — Completion review (not final authenticated acceptance)
- Completed library PDF/image/plain-text previews, native PDF print opening, image/text print, blob download/share, unsupported-format notice and author file removal. Completed central organization catalog add/edit and branch allocation; immutable historic branch IDs remain intact. Added community message-time sender snapshot/read helper and reconnection refetch. Fixed section edit stage initialization, new availability defaults and owner-only branch list visibility; completed request body/response search, status filtering and export-capability display.
- New migration only: `20261115104258_58a413f9-93aa-4711-a83e-bd6ecd480434.sql`. Prior 11 migrations were not edited or reset. No production/VPS/configuration/account/provider changes. Linter baseline still 1167; no new migration findings.
- Evidence: 287 Vitest tests passed, 8 opt-in provider checks skipped (54 files passed, 2 skipped); Python release guards 55 passed, 8 Docker DB tests skipped. 12 package PostgreSQL tests use actual migration statements with synthetic role/auth dependencies, not the complete hosted schema. 3 component interaction checks verify fetch/download denial and transient form payload.
- Playwright isolated real component: text file download 33 bytes checked exactly; PDF two pages rendered and downloaded 1826 bytes with %PDF signature; desktop 1280x1800/mobile 390x844 screenshots reviewed, zero runtime errors. Storage was replaced with synthetic blobs: this is NOT an authenticated storage/RLS end-to-end test. Actual print dialog submission, Office printing, image preview, realtime two-session reconnect and concurrent conflicting decisions remain unverified.
- Current Lovable preview latest build OK. External unmanaged Supabase provides no restorable account session; no real user accounts or memberships were changed. Hosted authenticated flows remain blocked rather than marked done.
- Rikaz's GitHub API HTTP200 verifies older main `0438098325bedcc86b18516cb3cee3dae727d1a7`, successful full run https://github.com/rikazschool-debug/smart-school-management/actions/runs/43704898166 including isolated VPS runtime/build and Lovable build. It does NOT include this turn. Querying local `448855e735eef792fbb21cac07999505258feabf` returned 422 (not found). No workflow dispatched for an older revision as a substitute, no sync/push or production deployment. Latest local SHA is reported separately in chat.

## 2026-11-15 — Health, parent requests, collaboration and academic structure (partial acceptance)
- Changed shared roles/navigation, students presentation, CrudTable grouped filters/dependent selectors, health desk/calendar, family requests, admissions tab/search, collaboration/library, academic allocation/page and adjacent tests/AGENTS. Mobile hook was unchanged: React is explicitly imported and current preview builds successfully.
- Student status remains active/transferred/graduated/withdrawn: only list/export/filter presentation groups them into موجود/غير موجود. No persisted student value conversion.
- Calendar contains 15 reviewed 2026 MOH occasions/campaigns with source/year; manually updated through reviewed new migrations, no automatic annual recurrence. No claim of an exhaustive official calendar.
- Parent requests provide verified-child selection, processing/accepted/rejected states, response/reason, trigger history and admissions school isolation. Seven in-memory PostgreSQL checks passed; no account creation, withdrawal or messages.
- Collaboration reuses Thread/voice/file services and private bucket. Library uses six categories, search/paging, author management, owner deletion and unique user reaction. Separate inline preview/print by file type and message-specific role/branch enrichment are not complete; authenticated cross-branch file/send acceptance remains unverified.
- Academic structure seeds exact names without invented date ranges; owner allocation supplies dates and preserves prior IDs. Central writes are owner-only, section writes owner/own-school vice with available year/term/grade/stage checks. Full authenticated role acceptance and organization-wide catalog editor are not yet verified/completed.
- New migrations: 20261115102035_b94d0831-0193-4291-bcc7-c18be89cc013.sql; 20261115102053_983cc736-8aa9-4c98-b429-dbd2a053dce2.sql; 20261115102213_588713ce-12c4-4a09-9ab8-ec6764f3a82c.sql; 20261115102406_5439cc85-f2de-4cf8-a10e-e7b2cb8c8e6e.sql; 20261115102743_91da4032-2e35-40eb-a792-e602d08fb8ba.sql; 20261115102834_d873fcff-9ffc-474a-a20b-a1fc1c7eb350.sql; 20261115102853_332fa9cf-8a20-4411-886a-1853957333c3.sql; 20261115103043_de00cf36-ec07-46a1-974a-b2b1f74bb6de.sql; 20261115103151_bf85778f-7e53-4b20-88eb-30bb353a5947.sql; 20261115103352_491f487e-e201-4b30-b390-674b05f20b8d.sql; plus final reader rebinding migration generated after these. Applied only to configured external test project; no VPS publish/connection change.
- 48 targeted tests passed across six files; browser reached auth without runtime errors (external unmanaged session), not an authenticated acceptance test. Earlier 1167 database linter findings remain; introduced executable-helper findings were resolved through invoker wrappers/private helpers. GitHub synchronization is not observable; local commit alone is not proof.

## 2026-11-15 — Include migration fixtures in the isolated verification image
- Main runs 43692626832 and 43693191478 stopped in the existing unit-test step: admissions-current-students.test.ts reads its versioned migration, but Dockerfile.verify copied only src/public and omitted supabase/migrations. The migration is present in GitHub; this is a verification-image packaging failure, before TypeScript runs.
- Allow only versioned SQL migrations through Dockerfile.verify.dockerignore and copy them into the verification image. Keep the admissions SQL test, synthetic PostgreSQL setup and assertions unchanged; copying SQL does not execute it against any database. Runtime images, workflows, deployment gates, application behavior, credentials and database contents are unchanged.
- Validation uses the existing failing admissions suite and full release checks on the review branch. No test is disabled and no live accounts, provider messages, database migration application or VPS deployment is part of this fix.

## 2026-11-15 — Student actions and notification display (prompt-370)
- Student bulk actions stop at placement; owner account-access commands remain available on other people lists, with their existing server permissions unchanged.
- Sidebar and students/guardians gates use the existing school-scoped staff_view RPC, including admissions staff with existing read authorization. No role, permission, RLS, membership or database change; admissions permission alone does not grant family-record access.
- General notification feed and unread count exclude WhatsApp dedupe keys (wa:) before paging/counting; read-all affects only displayed unread IDs. WhatsApp inbox messages and stored alerts are retained.
- Seven test files, 53 tests passed with synthetic/mocked data, including scope changes, permission-check failure, student action limits and notification filtering. Preview build OK; browser redirected to /auth with zero runtime errors. Authenticated navigation remains unverified because the external Supabase session is unavailable. No accounts, messages, migration or publish operation.

## 2026-11-15 — Admissions and student bulk actions (prompt-369)
- Existing students/guardians routes are grouped under admissions in the shared sidebar, including the owner admissions menu. Direct links and independent page permissions remain unchanged.
- Bulk placement reuses student_place per student; confirmations and per-record reports cover success/failure. Manual login option requires owner account capability; existing account provisioning is reused without password replacement. Selection pagination no longer silently stops at 2,000 records.
- Applied new test-project migration 20261115075851_d2b1c82b-f72e-4619-9721-3f6fbad78438.sql: ad_students requires an accepted same-school/same-org linked application; lateral selection prevents duplicate students. Export uses the same query. No student/application data was changed.
- Isolated PostgreSQL and mocked interface tests cover accepted/reopened/unlinked records, school/org isolation, export, preserved academic rows, placement cancellation/results and tag commands. No real accounts, messages or provider calls were used. Authenticated live-preview acceptance and Git provider synchronization cannot be verified for this external unmanaged session/inaccessible sync status.
- The reported mobile hook already imports React; preview reports build OK. Pre-existing database lint findings are unrelated and unchanged. No VPS deployment or connection change occurred.

## 2026-11-15 — ADMS parity for Lovable, prepared for review only
- Read-only inspection found the same cf8ed37 source on GitHub, the Lovable project and VPS. Thirteen source hashes and the nine-table/twenty-function contract definitions match the production reference. The external test Supabase has no new ADMS objects; its existing eight legacy devices, 56 punches and 50 employees are preserved.
- Added an additive, reproducibly generated migration based on the immutable VPS contract. Empty installations get exactly the contract; matching installations are checked without replacement, and partial/different/unsafe installations stop. New table administrative client grants are removed without changing existing tables or global defaults.
- Nineteen in-memory PostgreSQL checks passed with synthetic dependencies and no live connections. Full native PostgreSQL replay, a fresh restore-verified cloud backup, cloud migration application, independent local bridge secrets/fixtures and authenticated preview acceptance remain pending approval/execution. No cloud or production mutation, fixture seed, local tunnel or real-device connection occurred.
- See docs/integrations/adms-lovable-parity-20261115.md. No published history, existing applied SQL, application build target, production runner or integration settings were changed.

## 2026-11-12 — تنظيم الموارد البشرية (prompt-338)
- Grouped the existing HR links into four named groups; replaced crowded employee cards with a desktop table and mobile rows, retaining names, employee numbers, branches, status and account indicators.
- File tools are expandable; bulk commands appear only after selection. Existing search, branch/status filters, add/import, exports and employee opening remain connected to the same RPCs and permission checks.
- The reported use-mobile hook already imports React explicitly; no matching TS2686 evidence was present in the available logs. Authenticated browser verification is unavailable for this external unmanaged Supabase project; do not count signed-out rendering as HR acceptance.
- Verification: latest preview build OK; 36/36 tests passed (employee opening/selection, HR field rules, role rules). Browser /app/hr redirected to /auth with no page errors; authenticated desktop/mobile visual acceptance remains blocked, not completed.

## 2026-11-11 — التفويض الفعلي للأقسام (prompt-334/335)
- عشرون قسمًا فرعيًا بإجراءات مستقلة؛ شجرة الأدوار والأشخاص وصفحات العرض/الإجراءات متصلة بفحص التفويض، دون تغيير موظفين حقيقيين.
- workspace-perm-e2e: 36/36؛ base-tools: 23/23؛ scope: 37/37؛ admin: 51/51؛ timetable: 31/31؛ unit: 11/11.
- المتصفح: حفظ دور من الشجرة، إسناده لحساب اختبار، إنشاء سنة دراسية وقراءتها؛ فحص الجوال ضمن الجولة النهائية. سجلات الاختبار في /tmp/browser/ws334.
- فحص RLS العام كشف بطء قراءة بعض حصص الجدول؛ أضيف حد تنفيذ يمنع توسيع استعلام التحقق المتكرر دون تغيير نطاق البيانات، وتُراجع نتيجة الإعادة النهائية.
- ملاحظات الأمان السابقة موجودة؛ محولات التفويض الجديدة مقيدة بالجلسة وتُعيد قيمًا منطقية فقط، لا تمنح وصولًا داخليًا عامًا.

## Package 2 browser journeys

| Item | Roles | Server test | Browser test | Status |
|---|---|---|---|---|
| Pin / unpin order | teacher, student | rls-e2e | pinned post first after reload, unpin removes icon | done |
| Close comments, server rejects | teacher, student | rls-e2e | student sees "closed", direct insert rejected by RLS; teacher reopens → earlier comment kept, student comments again | done |
| Upload failure / cancel | teacher | rls-e2e | forced storage 500 → clear error, retry = 1 file; new "إلغاء الرفع" button mid-upload → "أُلغي الرفع ولم يُحفظ الملف", no file row, retry = 1 file | done |
| Cancel substitution | principal | rls-e2e | before: student + guardian see "بديل:", substitute sees "حصص التغطية", vice sees it on التبديل والبدلاء, other-section student unaffected; principal cancels with reason → gone from all five, cancel notification with reason for student/guardian/substitute/teacher | done |
| Guardian with 2 children | guardian | rls-e2e | two children in sections أ and ب: both on home, both classrooms listed, schedule filter per child halves the lessons, each classroom shows only its own post | done (family chats per child: covered in comm-e2e) |
| Supervisor | supervisor | rls-e2e (5 new checks) | unassigned → empty schedule; principal assigns in إعداد اليوم الدراسي → teacher's lessons + classes visible; removes → empty again; direct classroom URL / API / file path denied while unassigned | done — **bug fixed**: supervisors previously read the whole school (students, posts, files, slots); now limited to assigned teachers, read-only (no comments) |
| Class files open/download, expired link | student, guardian, outsider | rls-e2e | student signs + downloads (PDF bytes); 1-second link fetched after 3.5 s → 400 expired; other-section file path denied; guardian opens both children's files; other-section student: classroom URL "غير موجود أو ليس ضمن صلاحياتك", sign + download denied | done |

## Communication / class groups

| Item | Server test (comm-e2e) | Browser test | Status |
|---|---|---|---|
| One class group per section, auto members (students w/ account, assigned teachers as moderators) | C1, C2 | teacher sees group + roster | done |
| Roster only for the selected section; unassigned teacher denied | C3 | roster beside chat (desktop), "الطلاب" drawer (phone) | done |
| Teacher posts to group, students see it | C4 | — | partial (server only) |
| Private teacher↔student chat, no duplicates, guardian/other teacher can't read | C5 | teacher sends privately, student sees it on phone; message not in group | done |
| Unassigned teacher / students can't start private chat | C7 | — | done (server) |
| Student without account → messaging unavailable | C10 | shown in roster | done |
| Draft stays with its own conversation; destination label | — | draft kept in group after visiting private chat; label switches | done |
| Teachers-only posting, replies on/off, attachments, pin | C9 + pin test | buttons present | partial (browser toggles not exercised) |
| Transfer / ended enrollment removes from group; private chat read-only, history kept | C11 | — | done (server) |
| Manual edits of class-group membership blocked | yes | — | done |
| Year archive stops sending | trigger on academic_years.is_current | — | partial (not tested) |
| Report reviewers scoped (school-chosen roles, default principal + vice; org owner/platform admin not automatic; only the reported message is shown; view/decision audited) | updated tests 19 | — | partial (browser not run) |
| Attachments in cross-branch groups (file owned by uploader's branch, read via group membership) | xbranch-files-e2e X1–X11 | branch-B teacher uploads + sends; branch-A teacher sees + downloads (signed link 200, PDF bytes); non-member sees "المحادثة غير متاحة" | done |
| Org-wide circulars across branches | — | — | **open** |
| Internal chats / messages / groups / notifications browser suite (section 6 of the brief) | comm-e2e | — | open (browser) |

## Server-side file cleanup

- `run_file_cleanup()` (service role only) runs every hour via pg_cron (`rikaz-file-cleanup`, minute 7).
- Retention: `file_cleanup_config.retention_minutes` (default 60). Max attempts: `max_attempts` (default 5).
- Life cycle: `message_pending` → (expired) `cleanup_due` → Storage API delete via pg_net → row removed once the object is gone. Rows locked by `send_message` are skipped (`for update skip locked`), and `send_message` locks and re-checks its files, so a file cannot be linked and deleted at the same time.
- Failures: `cleanup_attempts`, `cleanup_error` (`max_attempts`, `missing_credentials`). Every run is logged in `file_cleanup_runs` (counts only, no paths or content).
- Credentials: Storage URL + service key in Supabase Vault (`scripts/set-cleanup-credentials.ts`).
- Proof: `scripts/cleanup-e2e.ts` — 11/11 (stale removed via Storage API, missing-object row removed, fresh and linked untouched, rerun safe, signed-in user denied).
- Worst-case delay: retention + up to ~1 hour (+5 min between retries).

## Signed links after access is removed

- A new signed link is refused as soon as membership/relationship ends (`can_read_file` is checked on every request).
- A link issued before removal stays valid until it expires (60 seconds).
- A file already downloaded cannot be taken back from the device.
- Hiding a file in the UI does not invalidate an issued link. Instant revocation would need downloads through a server route that checks access per request; not built (no proven need yet).

## External / pending

- Leaked password protection (Supabase Auth settings) — not enabled; separate from the reviewed SECURITY DEFINER warnings, which are intentional RPCs.
- Auth redirect URLs for preview/published domains — user action.
- pg_net is installed in the `public` schema (linter warning); it does not support moving schemas.


## 2026-11-01 — Package 3c run

### Notification deletion incident
- Cause: browser-test cleanup removed notifications by school id in the demo school (مدرسة ركاز النموذجية). Test scripts also deleted by `school_id` (rls-e2e) — only inside their own test schools, but the pattern was unsafe.
- Scope check now: every account in the database is a demo (`@rikaz.demo`) or test (`@rikaz.test`) account — no real user was affected. The demo school has 1 message left (soft-deleted); its notification is not recreated (deleted messages do not notify).
- Not recoverable: message notifications of earlier demo browser tests (their source messages were removed too, so there is no original event to rebuild from). Read state/time is unknown and was not invented.
- Fix: `scripts/lib/test-run.ts` — run id, registered users + schools, deletes only notifications of run users in run schools, logs count + ids first, refuses if run schools contain rows of outsiders. Used by rls-e2e, comm-e2e, circ-org-e2e. Test: `scripts/cleanup-scope-e2e.ts` 3/3.

### Org-wide circulars — done (server), partial (browser)
- circulars.scope (school|branches|org) + target_schools; recipients store branch, roles, added_reason.
- Permissions: school scope = owner/principal/vice of that school; wider = org owner only; platform admin has no implicit right.
- Tests `scripts/circ-org-e2e.ts` 19/19 (O1–O19).
- Browser: org owner selected "كل فروع المؤسسة", previewed recipients, saved draft (draft deleted afterwards). Publish/ack/report flow not yet run in the browser.

### Regression run (this session, fresh)
- rls-e2e 89/89, comm-e2e 94/94 (one check updated: report now shows the earlier acknowledged version instead of hiding it), cleanup-e2e 11/11, cleanup-scope-e2e 3/3, circ-org-e2e 19/19, TypeScript clean.

### Still open
- Cross-branch attachment browser test, remaining package-2 browser journeys, extended communication browser suite, scheduler-failure detection. External: auth redirect URLs, leaked-password protection.

## 2026-11-01 — Package 3d run
- Bug found + fixed: create_group always saved cross-branch groups with attachments off; group form also locked the option. Both fixed.
- scripts/xbranch-files-e2e.ts 11/11: upload under uploader's branch, branch policy enforced, non-member denied, other-branch member lists + downloads, same-branch non-member denied, removed member gets no new link.
- Regression: rls 89/89, comm 94/94, circ-org 19/19, cleanup 11/11, cleanup-scope 3/3, build OK.
- Not run this session: browser runs for cross-branch attachments, package-2 remaining journeys, extended communication suite, circular publish/ack in browser, scheduler health alert.
- Browser (temp 2-branch org, cleaned after): cross-branch attachment upload (branch B) → view + download in branch A (signed link 200, PDF bytes) → non-member sees "المحادثة غير متاحة". Org-wide circular: preview → publish ("نُشر إلى 3 مستلم") → branch-B teacher acks on phone → owner report shows branch, open/ack times, 1/3 acked, reminder/revise/archive buttons. Note: org-wide circular shows publisher "إدارة المدرسة" by default.

## 2026-11-01 — Package 4 (permission correction)
- Matrix: docs/permissions-matrix.md. Old-school inventory: docs/test-schools-inventory.md.
- Server tests (fresh, after all changes): perm4-e2e 17/17 (acceptance items 1–3, 5–13), rls-e2e 94/94, comm-e2e 95/95 (moderator add → now refused, owner adds), circ-org 19/19, xbranch-files 11/11, cleanup 11/11, cleanup-scope 3/3, cleanup-monitor 13/13, unit roles 9/9.
- Browser (demo accounts): owner sees «المستخدمون والأدوار» with invite form, members, audit; principal has no users page/invite form; principal sees «إنشاء مجموعة», vice principal does not; circular publisher field is read-only «إدارة المدرسة — مدرسة ركاز النموذجية»; dept head (math) sees only the math course.
- Impact on existing data: 0 manual groups and 0 pending non-owner invitations existed, so nothing was re-assigned; derived class groups untouched.
- Cleanup monitoring: run rows now record running/ok/failed + finished_at; independent hourly `rikaz-cleanup-monitor` job (check_cleanup_health) opens one alert per kind (late >3h without success, stuck >30 min, failing) to platform admins and one recovery notice; status card on /app/platform. Limitation: both jobs run on the same pg_cron — if pg_cron itself stops, nothing inside the database can notice; an external uptime check would be needed.
- Bug found by perm4 and fixed: role change/activation RPCs failed while writing the audit row.
- Test leak found and fixed: tests left schools behind (TestRun.purgeOrg).
- Package-4 §7 browser journeys: done, see section below. External still open: Redirect URLs, leaked-password protection.

## Package 4 §7 — extended communication journeys (2026-11-01)
Isolated fixture: scripts/comm-browser-fixture.ts (own org + 6 `cbx-` users; teardown removed 6 users, 1 org, 17 run notifications, 0 left). Browser = Playwright against the preview; Server = direct API calls as the same users.

| # | Journey | Browser | Server | Result |
|---|---|---|---|---|
| 1 | Reply to a deleted message (guardian msg + image, teacher reply, guardian deletes) | reply stays; marker «رد على: رسالة محذوفة»; original shows «حُذفت هذه الرسالة» with no text/attachment | stored body ''; teacher cannot see the file row; signed URL refused | Pass |
| 2 | Mute + read on two devices (guardian desktop + phone) | reading on desktop cleared the phone's unread badge live; mute on desktop shown on phone; unmute on phone shown on desktop | no notification while muted (5→5), one after unmute (5→6) | Pass |
| 3 | Notification after access revoked (owner deactivates counselor while their page is open) | clicking the notification without reload → «المحادثة غير متاحة», message not shown | revoked user reads 0 messages; send refused | Pass. Note: the page frame stays until the 30 s role re-check; no content leaks |
| 4 | Report → decision | guardian reports on phone; teacher has no reports tab; principal views (audited) and hides+closes; guardian no longer sees message | teacher list 0 + report_detail refused; guardian decide refused; status resolved + decision + reviewer saved; audit report_view, report_decide | Pass |
| 5 | Draft isolation (teacher private chat vs class group vs family chat) | draft absent in class group and family chat; restored in its own chat; group send did not carry it; destination label correct | drafts are never sent to the server | Pass |

No defects found, so no fixes or re-runs were needed. The mobile-screen file was not changed (the reported message is a generic prompt, not a real error).

## Package 5 — Homework (2026-11-01)
- Server: scripts/homework-e2e.ts 32/32 (scope, draft privacy, idempotent publish/submit, upload-before-submit, deadline/extension, attempts, grading limits + stale session, publish gating, correction history, paper hand-in, transfer, ended assignment, lists).
- Browser (demo accounts): teacher created+published → student submitted text → teacher graded 8/10 and published → student saw grade and feedback → guardian saw the hand-in under «المسلّم». Test homework removed afterwards.
- Scheduled publish/reminders: cron every 15 min (96/day); visibility at available_from is immediate, notices up to 15 min late.
- Not built: feedback files, copying attachments into templates, auto-targeting late joiners, export.

## 2026-11-01 — Role-scoped communication
- Server: scripts/comm-roles-e2e.ts 36/36; comm-e2e 95/95 (updated to subject groups and owner-only member removal); rls-e2e 94/94.
- Browser: student sees «فصولي ورسائل معلميّ» with tabs مجموعات موادي/رسائل معلميّ/الأرشيف, no new-chat button, ?tab=circulars falls back; guardian sees الوارد/التعاميم/الأرشيف; teacher sees مجموعات موادي/الوارد/محادثاتي الخاصة/مجموعاتي الإدارية/التعاميم/الأرشيف.
- Legacy: all general section groups archived (comm_audit section_group_archived); past student circular recipients lose read access (comm_audit circular_student_access_revoked); no content deleted.

## 2026-11-01 — Package 7 (part 1: homework completion)
- Server: homework2-e2e 25/25 (feedback files H11, template copy H12, late joiners H13, export H14); homework-e2e 32/32; cleanup-e2e 11/11; rls-e2e 94/94 re-run after the role-scoped communication change; comm-e2e 95/95; comm-roles-e2e 36/36.
- Browser: teacher export preview + CSV download ran (demo teacher has 0 homework rows, so content not inspected); homework detail (copy dialog, joiners, feedback upload) not yet exercised in browser — demo teacher has no homework.
- Security linter: 9 new 'signed-in can execute SECURITY DEFINER' warnings are intentional RPCs (create/remove_feedback_file, copy_homework_template, prepare_template_files, decide_late_joiner, late_joiners, set_homework_join_policy, homework_report, my_class_groups/course_roster); each checks is_course_teacher/hw_staff/hw_family inside and is covered by homework2-e2e/comm-roles-e2e denials. Older 140 warnings not reviewed.
- Open: unified design system (D1/D2), communication usage fixes + browser journeys (C1/C2), homework browser journeys (H15).

## 2026-11-01 — Package 7 browser round
- H15 (browser, isolated hbx- fixture): feedback file visible to teacher, to student (phone) and guardian only after publish; other student sees nothing; late joiner pending → approved with own due date; template copy creates draft with independent attachment (copy object intact after source attachment removed); 5 reports downloaded non-empty, opened: BOM, Arabic headers/values, scoped rows. Fixed: pending joiner listed as "transferred" in submissions; CSV English statuses, random column order, formula-injection guard (src/test/export-csv.test.ts 4/4).
- C1/C2 (browser, cbx- fixture): teacher desktop → guardian phone message + file + signed URL, realtime reply, draft badge/isolation, student denied staff/family chats and has no new-chat/circulars; principal wizard validation + create + archive; member sees archived read-only banner on phone. 17/17.
- Not yet in browser: guardian with two children, report review on phone. Known: student homework page shows "المعلم: —".
- Both fixtures torn down (only their users/orgs/files).

## 2026-11-01 — Package 8 (closure + design applied)
- Teacher name: homework_people RPC (author vs current subject teacher, labelled «أعدّه» / «معلم المادة»). Browser: normal, copied template, teacher change (ended→new): new teacher named, author kept, ex-teacher loses access.
- Feedback before publish (browser, student owner phone + guardian + other student): hidden on page and notifications, signed URL refused (400); after publish visible + signed URL 200; other student never. 16/16.
- Guardian with two children (phone + desktop): child filter, search isolation, per-conversation drafts restored, teacher/admin lists separate and correct after teacher change, stay/switch on child change, per-child homework tabs, family CSV both children only. 22/22. Not covered: attachment mid-upload while switching (new-chat form has no attachments; thread files stay with their conversation).
- Reports on phone: submit, reviewer sees only reported message, reason required, 40px buttons, double-click → one decision, server refuses second, view+decide audited, reporter gets outcome without internal reason, teacher denied. 12/12.
- Design applied: single theme source, selectCls on all selects, ConfirmHost replacing native confirm/prompt, ErrorState retry, PageHeader action, late-joiner row layout fixed on narrow cards.
- Tests: vitest 14/14, comm-e2e 95/95, rls-e2e 94/94. Fixture torn down.

## 2026-11-01 — Assignment validity (package 9 §1)
- assignment_live(start,end) on school_today() (Asia/Riyadh, end day inclusive) added to 15 helpers (is_course_teacher, can_view_course, classroom_members, teacher_students, _student_ok, _family_ok, _teaches_section, _course_members, guardian_contacts, my_class_groups, sync_section_group, is_teacher_of_student, is_supervised_course, dept_teacher_ids, homework_people). check_slot/publish_timetable keep their effective-date checks. Trigger blocks end < start.
- Rolled-back SQL probe: live=t, ended yesterday=f, starts tomorrow=f, ends today=t, end<start rejected.
- rls-e2e 94/94, comm-e2e 95/95, homework-e2e 32/32.

## 2026-11-01 — Package 11 progress
- Assignment validity on isolated data (assignment-validity-e2e 9/9): future start, ended-but-approved, ends today (Riyadh), end<start, open session refused on next request, other live assignment kept, membership not disabled, dept-head role independent. The earlier probe on a real demo assignment ran inside a rolled-back transaction; no further tests touch real assignments.
- Communication browser journey after redesign 13/13 (teacher desktop + student phone, two sessions): send/receive, upload state→ready→send, student opens file (signed URL 200), reply, failed send retried once without duplicate, upload failure + retry + remove, draft+file isolated on in-app switch and restored, short viewport (480px, keyboard simulation) keeps input+send visible, long Arabic text no overflow, phone back to list. Not covered in browser: real on-screen keyboard (headless), archived-group send and class-settings roles (covered server-side by comm-roles-e2e).
- Homework detail redesign: hero with subject/section, status, «معلم المادة», «أعدّه», due, late policy, attempts, scoring; instructions section; student panel with distinct «حفظ مسودة (لا تُعد تسليمًا)» vs «تسليم الواجب», blocked reason box. Browser: student phone sees draft+submit, guardian and teacher see none, other-section homework hidden, no horizontal overflow.

## P12.1 شاشة التصحيح — 2026-11-01
- نُفذ واختُبر في المتصفح: البحث/مسح الفلاتر/التمييز بين لا بيانات ولا نتائج، تحذير التعديل غير المحفوظ (بقاء/مغادرة دون نقل بيانات)، فصل سبب الإعادة عن التمديد، معاينة نشر الكل بالأسماء والدرجات، بطاقات الهاتف دون تجاوز عرض، تعارض نافذتين (رفض القديم، بقاء إدخال المستخدم، حفظ الأحدث)، إخفاء النتيجة ومرفق الملاحظات قبل النشر وظهورهما للطالب وولي الأمر بعده فقط، الإعادة للاستكمال بسبب يراه الطالب. (g1 14/14، g2 3/3، g3 9/9 بعد تصحيح نص الاختبار)
- خلل أُصلح: grade_submission كان يعامل تصحيحًا موجودًا كجديد (record IS NOT NULL مع حقول فارغة) فيفشل كل حفظ ثانٍ برسالة تكرار.
- لم يُختبر في المتصفح بعد: إعادة التسليم بعد الإعادة، التسليم المتأخر، الواجب المغلق/المؤرشف، التمديد بأثره، فشل الحفظ ثم إعادة المحاولة.
- إغلاق P12.1 (المتصفح + تحقق خادمي على بيانات معزولة، g4 18/21 + g5 9/9 بعد تصحيح أداة الاختبار):
  - إعادة التسليم: السبب ظاهر للطالب، الضغط المزدوج أنشأ محاولة واحدة (1،2)، الدرجة السابقة لم تنتقل وعُلّمت «محاولة جديدة تحتاج مراجعة».
  - فشل الحفظ (قطع الطلب): الإدخال باقٍ، زر «إعادة المحاولة»، الحفظ تم مرة واحدة (rev 1→2).
  - التمديد لطالب واحد: الآخر لم يتأثر، السبب محفوظ، المحاولة السابقة لم يتغير وسمها، لا إشعار مكرر عند التكرار.
  - التأخر: سياسة «لا يُقبل» ترفض بـ«انتهى وقت التسليم»؛ «يُقبل» يحفظ موسومًا متأخرًا دون خصم؛ الطالب الممدد له غير متأخر.
  - الإغلاق والأرشفة: الطلب المباشر مرفوض في الحالتين، أفعال المعلم مخفية في المؤرشف، والطالب يقرأ الواجب.
  - لم يُختبر: «تمديد للجميع» من الواجهة.

## P12.2–P12.4 — 2026-11-01
- القائمة المشتركة (CrudTable) أصبحت: بحث وفلاتر على الخادم (count exact + range)، ترقيم 25، إعادة الصفحة للبداية عند أي تغيير، مفتاح استعلام يحمل كل المعاملات (لا يستبدل طلب قديم نتيجة أحدث)، شرائح الفلاتر النشطة و«مسح الفلاتر»، حالتان فارغتان مختلفتان، بطاقات على الهاتف ولوحة فلاتر سفلية بعدد الفلاتر النشطة، وتصدير Excel/PDF في موضع ثابت.
  طُبق تلقائيًا على: الطلاب (حالة/جنس/شعبة)، المعلمون (قسم/حالة)، أولياء الأمور، الإعداد الأكاديمي، المقررات.
  لم يُعمم بعد: الجدول، البدلاء، المستخدمون والدعوات، الفصول الرقمية، التعاميم (شاشات مخصصة خارج CrudTable).
- الاستيراد: قالبا XLSX (بيانات + تعليمات)، رفع، تحقق (مطلوب، صيغة التاريخ، الجنس، البريد، تكرار داخل الملف ومع الموجود، الشعبة في السنة الحالية، القسم)، معاينة، استيراد صف بصف عبر العميل المقيد بـRLS، تسكين يخضع للسعة، تقرير نتائج XLSX. ملف المعلم لا ينشئ دورًا أو دعوة.
- التصدير: XLSX حقيقي (RTL، رأس بالعنوان والجهة والتاريخ والفلاتر، حماية الصيغ) وتقرير PDF عربي مستقل (رؤوس متكررة، أرقام صفحات، التفاف) عبر «حفظ كـPDF» في المتصفح؛ يصدّر كل النتائج المطابقة لا الصفحة فقط.
- اختبار المتصفح (بيانات معزولة): 19/20 للطلاب (36 صفًا: 32 ناجح/4 مرفوض بأسباب، إعادة الاستيراد = 0 صالح، ترقيم، بحث، فلتر الشعبة، مسح، XLSX مفلتر ومفتوح، تقرير PDF، الهاتف)، والمعلمون (تكرار البريد بلا حساسية حالة، قسم غير موجود، تقرير PDF مقروء). البند الفاشل كان صيغة Excel حقيقية في ملف الاختبار (تُقرأ قيمتها)؛ حماية النص المكتوب مختبرة بوحدة.
- اختبارات وحدة: 19/19 (import-export.test.ts).
- حد: PDF يعتمد طباعة المتصفح (يحتاج السماح بالنوافذ المنبثقة)؛ أرقام الصفحات تظهر في Chrome/Edge الحديثة.

## P12 جولة 4 — PDF مباشر، الصيغ، تمديد للجميع — 2026-11-01
- PDF: زر «تنزيل PDF» ينتج ملفًا مباشرًا دون نوافذ منبثقة (تخطيط HTML بخط Cairo يُرسم صورًا عبر html-to-image ويُجمع بـjsPDF). «طباعة» خيار منفصل. اختُبر: ملف صالح (%PDF)، صفحتان لـ70 سجلًا، رأس الجدول متكرر، «صفحة 2 من 2»، عربية متصلة، التفاف الأسماء الطويلة، اتجاه أفقي تلقائي لأكثر من 6 أعمدة، ملف واضح عند عدم وجود نتائج (والزر معطل حينها في القائمة). على الهاتف: ملف صالح. حد: النص في PDF صورة غير قابلة للتحديد/البحث.
- الاستيراد: تُكتشف خلايا الصيغ (بقيمة مخبأة أو بدونها، sheetStubs) وتُرفض برسالة السطر والعمود؛ لا تنفيذ صيغ أو ماكرو؛ القالب بتنسيق نص لحفظ الأصفار الأولى؛ تجاهل الصفوف الفارغة المنسقة في القالب. اختُبر في المتصفح (صيغة → رفض «السطر 2، عمود الاسم الكامل»، 70 هوية بأصفار أولى حُفظت).
- التصدير XLSX: خلايا نصية صريحة (t=s) لا صيغ؛ «=...» يبقى نصًا، الأصفار الأولى محفوظة، الأرقام أرقام؛ أُلغي إلحاق «'» الذي كان يغيّر القيمة. اختُبر بفتح الملف (openpyxl) وباختبارات وحدة 10/10 (المجموع 24/24).
- «تمديد للجميع» من الواجهة: الموعد تغيّر للجميع، المحاولات السابقة احتفظت بموعدها المطبق، أُرسلت إشعارات، وظهر في سجل الواجب (4/4).


## حزمة الحضور والمواظبة والخروج (2026-11-01)
- الخادم: scripts/attendance-e2e.ts 66/66 (بيانات معزولة): حدود السماح 07:10:59 حاضر و07:11 متأخر 11 د، احتساب من نهاية السماح، عطلة ترفض المسح، مسح مكرر بلا حركة إضافية، بطاقة ملغاة/مدرسة أخرى مرفوضة، مراجعة الغياب ثم وصول متأخر مع حفظ الحالة السابقة، تسجيل يدوي بسبب، تصحيح معتمد يحفظ الأصل، ولي أمر لابن غير مرتبط/مستلم غير مفوض مرفوض، طلبان متزامنان ← واحد، الأمن لا يعتمد ولا يرى السبب، المرشد يقرأ فقط، الطالب لا يطلب خروجًا، تسليم مرة واحدة متزامنًا، الخروج المبكر ليس غيابًا، عودة مستقلة، إلغاء يزيل النداء، فشل الصوت يُسجل، عزل مؤسسة أخرى. rls-e2e 94/94، vitest 27/27.
- المتصفح: 25/25 رحلة بأدوار المالك/الأمن/ولي الأمر/الوكيل/المعلم/المرشد على مدرسة معزولة حُذفت بعد الاختبار؛ ملفا XLSX وPDF فُتحا وتحقق العربية والعدد.
- الأجهزة: لم يُختبر قارئ باركود فعلي (المحاكاة بإدخال الرمز + Enter كما يفعل القارئ). لم تُختبر سماعات فعلية؛ في المتصفح الآلي فشل النطق وظهر العطل والبديل اليدوي كما هو مصمم — الاختبار الميداني ما زال مطلوبًا.
- حدود: صورة الطالب غير متوفرة في السجلات (البطاقة والبوابة تعرضان الاسم والشعبة)، مقارنة الفروع للمالك تتم بالتبديل بين المدارس لا بلوحة واحدة، المرفق في طلب الاستئذان غير مُنفّذ.

## A1 حصر الغياب (2026-11-02)
- المتوقعون من التسكين الساري بالتاريخ (_att_expected)؛ حصر خادمي att_tick كل 5 دقائق 06:00–14:55 الرياض؛ «تحديث قائمة الغياب» يضيف الناقص ويزيل غير المتوقع مع سجل؛ escalate_absence للوكيل؛ الوصول بعد غياب/عذر معتمد → متأخر مع حفظ القرار.
- اختبار خادمي: scripts/attendance-e2e.ts 78/78. لم يُختبر تشغيل المهمة المجدولة فعليًا في موعدها (مسجّلة ونشطة).

## A2–A7 (2026-11-02)
- A2 شاشة /app/attendance-scan: قارئ (Enter، تركيز ثابت، منع تكرار 4ث، الرمز مخفي)، كاميرا (BarcodeDetector code_128 وإلا ZXing، خلفية/اختيار، إطار، إضاءة عند الدعم فقط، إيقاف عند المغادرة/إخفاء الصفحة، رسائل الإذن/عدم وجود كاميرا/ضعف القراءة)، وقت الخادم server_now، حالة الاتصال.
- A3/A4 تفويض لمرة واحدة داخل الطلب (submit_pickup_request/update_pickup_delegate/decide_delegate/pickup_arrived(_id,_id_last4)/handover)؛ أعمدة الجوال وآخر 4 أرقام الهوية محجوبة عن القراءة المباشرة.
- A7 مرفق الاستئذان (create/remove_pickup_file، يقرؤه الطالب والمعتمد فقط) ومقارنة الفروع attendance_compare (مالك فقط، XLSX/PDF).
- خادم: attendance-e2e 96/96. متصفح (محاكاة): 15/15 — القارئ بالكتابة، الكاميرا بجهاز وهمي (تشغيل/إيقاف/رفض إذن)، التفويض من ولي الأمر حتى تحقق الأمن.
- غير مختبر ميدانيًا: قارئ باركود حقيقي، قراءة بطاقة مطبوعة بكاميرا هاتف حقيقي، الإضاءة.
- rls-e2e: 4 حالات جدول تفشل لأن الاختبار يستخدم تاريخ سريان ثابتًا (2026-11-01) أصبح ماضيًا — لا علاقة لها بالحضور.


## Attendance closure round (2026-11-02)
- AC1: att_tick rewritten (due schools only, per-school retry, attendance_tick_runs); cron */10 all day; scheduled run observed 04:40 UTC succeeded (no school past cutoff yet). Morning/evening/holiday/versioned-cutoff tests pending.
- AC2: rls-e2e timetable failures caused by fixed date 2026-11-01 preceding assignment start; dates now derived from Riyadh today. 94/94.
- AC8/AC9: name/code check-in + /app/attendance-station. attendance-e2e 96/96.

## جولة إغلاق الحضور — النتائج (2026-11-02)
- AC1 الحصر التلقائي: att_tick(_limit,_now,_only) يعالج فقط المدارس المستحقة (تجاوزت موعد سياستها النافذة في التاريخ، يوم دراسة، بلا تشغيل ناجح اليوم)، دفعات 200، إعادة محاولة كل 10 د حتى 12 محاولة، إشعار المخولين عند الفشل (مرة يوميًا). لا نافذة ثابتة؛ المسائية مغطاة. cron كل 10 د (144/يوم، أقصى تأخير 10 د). scripts/attendance-tick-e2e.ts 14/14 (صباحية/مسائية 16:30/عطلة/إصدار جديد يغير الموعد/إعادة محاولة/سقف/نطاق/منع الاستدعاء من المتصفح) + `--cron`: تشغيل مجدول فعلي 05:10 UTC عالج مدرسة الاختبار (15/15).
- حد: كل المدارس بتوقيت الرياض؛ لا يوجد حقل منطقة زمنية لكل مدرسة (ينتظر قرار المالك).
- AC2: rls-e2e 94/94 بعد الإصلاح السابق (تواريخ مشتقة من اليوم).
- AC3 وقت الخادم: حالات تحميل/فشل/إعادة محاولة؛ لا مسح قبل التحقق؛ وقت الوصول من رد الخادم (at). متصفح 14/14 (j1).
- AC4 التفويض: pickup_arrived(_id,_id_last4,_confirmed) يتطلب تأكيدًا صريحًا من الموظف، الطلب لليوم نفسه، 3 محاولات غير مطابقة توقف التفويض وتُشعر المعتمدين، تعديل المستلم يعيد العدّاد والمراجعة؛ identity_checked_by/at يُسجلان دون رقم الهوية. متصفح 12/12 (j2) من ولي الأمر ← الوكيل ← الأمن، تسليم متزامن مرة واحدة.
- AC5: تكرار الإطارات (BarcodeDetector وهمي) → طلب واحد، جلستان متزامنتان → تسجيل واحد ومسبقًا، ملغاة، فرع آخر، انقطاع أثناء الطلب ثم إعادة، الفصل بين «قُرئت» و«أكد الخادم». دليل ميداني داخل «حضور الطلاب والنداء بالمسح» (تبويب دليل الاختبار الميداني).
- AC6 فرعان (متصفح 17/17، j3): حضور في الموعد (أ) ووصول متأخر (ب)، مراجعة ثم اعتماد، وصول بعد الاعتماد = متأخر، استئذان وتسليم وخروج ثم عودة (حضر 2 / داخل الآن 1 ثم 2)، تسكين قادم مستبعد. XLSX وPDF فُتحا: المقارنة أ=2/2/خروج 1/100%، ب=3 سجلات/متأخر 2/غائب 1/66.7% (المقام = السجلات المحسومة). اكتُشف وأُصلح: المرشد والأمن كانوا يرون السجلات بلا أسماء (att_day_rows).
- AC7: من دوال الحضور القابلة للاستدعاء، attendance_policy كانت بلا فحص → أُغلقت (اختبار). create/submit_pickup_request تتحقق من صلة ولي الأمر الموثقة. بقية الدوال تفحص الدور داخليًا.
- الانحدار: attendance-e2e 104/104، rls-e2e 94/94، vitest 27/27.

## G1 — Attendance scope freeze (before grades)
- Timezone: Asia/Riyadh only for this release (documented scope limit; no per-school timezone screen).
- Pending field acceptance: physical barcode reader, camera, speakers — NOT claimed complete.
- attendance_compare now returns expected / resolved / unresolved / completion_rate; attendance_rate is labelled "from resolved only".

## Grades package G2–G8
- Implemented: plans/items/versions, periods, gradebooks, homework link (published only), review/approve/publish, lock + corrections + result versions, single-gradebook reopen, XLSX/PDF exports (completion, corrections, gradebook sheet, family results, org summary).
- Evidence: scripts/grades-e2e.ts 59/59; Playwright smoke as demo principal (plan form) and teacher (empty period state).
- Not assumed: pass/fail thresholds, promotion, official certificates, online exams.
- Not yet browser-tested end to end: full teacher→publish journey and import from the template file.

## Grades package G9–G15 (closure)
- G9 deadline exceptions (grade_exceptions): principal/vice only, course-wide or one student, reason + future expiry ≤30 days, revocable, never over a locked period; entry checked per row on the server clock.
- G10 gb_save_entries: per-row errors (valid rows saved, bad ones returned), conflict check against the entered_at the client loaded (two windows never overwrite a newer value), gradebook revision + last saved by/at. UI: search/filters (incomplete/complete/unsaved/errors), phone cards, total preview (previewTotal mirrors _gb_total, unit-tested), retry keeps edits.
- G11 homework link: average or sum, "available" or "require all", preview with reasons (not submitted / returned / unpublished), latest published attempt only, never zero, no homework in two items, source grade id+rev stored; later changes are flagged (drift) and block approval, never applied silently.
- G12 import: formula cells, duplicates, out-of-course students and out-of-range values listed with a downloadable error report; all-or-nothing; diff preview of changed cells only; same file (SHA-256) refused twice per gradebook.
- G13 approval bound to the reviewed/submitted revision and to the revision on screen; department without an active head → administration reviews (flagged, notified); publish preview (scope = one course × period, counts, recipients); incomplete results need explicit confirmation; repeat publish = no-op (no version, no notification).
- G14 family: child picker (verified children only), teacher note (gradebook_notes → grade_results.note after publish), publish date/version, per-child XLSX/PDF.
- Evidence: scripts/grades-e2e.ts 100/100; vitest 37/37 (grades-calc 7); rls-e2e 94/94; Playwright (scripts/grades-browser-fixture.ts): teacher 12/12 (preview 73, revision, two-window conflict, row error, bad/good import, re-import no-op, note, submit), review→publish→family 12/13 — the one failure was a wrong expected value in the script (88.6 shown is correct: 45/50×30 + 88/100×70), fixed but not re-run.
- Not verified: opening the exported PDF files (XLSX opened and checked); real devices.

## GC1 (2026-11-02)
Fresh fixture run: teacher journey 12/12, review→approve→publish→family/phone 12/12. Independent calc: 45/50×30=27.0, 88/100×70=61.6, total 88.6 (plan items max 50/w30, max 100/w70, total 100). 76.5 son result also matched. Return-for-revision not yet covered in browser.

## GC2 (2026-11-02)
Downloaded and opened 7 PDFs: course published sheet (new, reads current published snapshots only), internal sheet, student, two children of one guardian, completion, corrections. Arabic shaping/RTL/Cairo OK; values match screen and XLSX (88.6, 76.5, 18 = 30/50×30 + absent counted 0 per plan absent_policy=zero). Fixed: corrections date was raw UTC ISO -> Riyadh format; child sheet now shows section. Guardian: gb_sheet rejected, 0 entries, results only own 2 kids current version, corrections report 0 rows. Not exercised: multi-page grades PDF.

## Simplification: homework & tests grading (2026-11-02) — supersedes grades closure round GC3–GC9
- New flow: teacher creates homework or test (kind) → targets → students submit (or paper) → teacher «حفظ التصحيح وإظهار الدرجة» → grade, feedback and feedback files visible at once to student/guardian; one notification (dedupe res:<id>, edits res:<id>:r<rev>).
- Removed: draft/approve/publish buttons on grading; term gradebook review/approve/publish/reopen/exceptions/corrections (gb_* writes revoked); grades/results menu for teacher, dept head, supervisor, guardian, student.
- Kept: all homework grades, history, versions; term gradebooks + published snapshots as read-only archive (principal/vice/owner). Legacy saved-but-hidden homework grades stay hidden; teacher sees filter «محفوظ سابقًا وغير ظاهر» and decides per homework/student.
- Server: homework-e2e 37/37 (instant visibility, principal/owner cannot edit via RPC or direct write, edit history 8→9, stale repeat rejected, targeted test hidden from others, paper test 7 visible to guardian, above max rejected, owner monitors with kind filter, ended assignment blocks grading); homework2-e2e 25/25.
- Browser 7/7: teacher menu/form/buttons, save → edit mode, student phone sees 9/10 immediately, principal read-only, archive page.
- Not tested: vice principal browser view; two real browser windows (server stale-rev check covers it).

## جولة إغلاق الواجبات والاختبارات بعد التبسيط (2026-11-02)
- خادم: scripts/hw-closure-e2e.ts — 29/29 (وكيل، تعارض نسخ، عدم تكرار السجل/الإشعار، انتهاء التكليف، إظهار التصحيحات القديمة، أرشيف الدرجات، مراجعة set_homework_kind وhomework_list).
- متصفح: /tmp/browser/hw/closure.py — 22/22 (وكيل، نافذتان فعليتان، إظهار فردي/جماعي بمعاينة، Excel/PDF للمراقب والأسرة).
- تغييرات: revealed_by/revealed_at في homework_grades؛ حدث legacy_revealed؛ إزالة اطلاع الطالب/ولي الأمر المباشر على grade_results؛ تصدير Excel/PDF للواجبات؛ إبقاء إدخال المعلم عند التعارض؛ عبارات «ظاهرة» بدل «منشورة».
- مراجعة التنبيهين: set_homework_kind — معلم المقرر الساري فقط؛ رُفض لمعلم آخر ومؤسسة أخرى وطالب ووكيل وقيمة غير صالحة. homework_list — مقيدة بـhw_staff؛ لا صفوف لطالب أو معلم غير مكلف أو مؤسسة أخرى؛ لا تعيد درجات فردية. الحكم خاص بهاتين؛ التنبيهات الأقدم «لم تُراجع».
- لم يُختبر: PDF متعدد الصفحات لتقارير الواجبات، الأجهزة الحقيقية.

## School admin — attachments & department delete (2026-11-02)
- scripts/admin-e2e.ts 51/51: A1–A8 (parent-record permission, signed URLs refused to non-party/other org, type check, uploader-only removal, dated non-removable addendum on done task, closed request blocks upload, add/remove logged); D1–D4 (department delete by owner keeps task/history/files with department_id NULL; former and other dept heads lose detail/list/search/files/events/direct RPC; assignee/assigner/principal keep access).
- UI: AdminFiles on request and task detail pages; not yet exercised in the browser.
- Browser task journey (scripts/admin-task-journey.py, isolated abm- fixture, torn down) 13/13: vice creates with participant+proof+confirmation; assignee acknowledges, progress, clarification, blocker; completion refused without proof; proof upload; participant has no assignee/confirm controls; unauthorized staff sees "not found"; return with reason; confirm → done; post-completion upload shown as «ملحق بعد الإنجاز» with uploader/time, status stays done, no delete button. Timeline labels translated (started/file_added/file_removed).
- Open: assigner/participant names show "—" to the assignee (profile visibility); request journey, export, duties, meetings, calendar not done.
- [2026-11-02] Admin task/request party names fixed (adm_party_names); admin-task-journey 16/16.
- [2026-11-02] Admin request browser journey 23/23 (scripts/admin-request-journey.py); allow_files toggle added.
- [2026-11-02] Admin exports: all filtered rows, 130-task XLSX/PDF 5/5, PDF 3 pages visually OK.
- [2026-11-02] Requests export 9/9 + PDF 4 pages visual; request journey 29/29; Uploader failed-upload release fix.
- [2026-11-02] Duties + meetings/minutes/decisions + calendar built. Server scripts/admin2-e2e.ts 44/44 (suggest with class/unavailability/absence, gap reasons, publish rights, preview, idempotent publish, snapshot, ack/exec/excuse, one-day substitute, cancel with reason, timetable revision → conflict alert without change, concurrent duplicates, org/school/person isolation, load; meeting rights, idempotent create, invitations once, conflict warning, reschedule log, RSVP vs attendance, minutes versions + organizer confirm + post-confirm version with reason, decision → one task, executor cannot read restricted meeting/minutes, masked title, single status, calendar, cancel). admin-e2e 51/51 still green. Browser scripts/admin-duty-meeting-journey.py 24/24 incl. XLSX opened, PDF downloaded, phone width 390 without horizontal scroll. Homework report PDF 140 rows → 6 pages, pages 3 and 6 checked visually (repeated header, page X of Y, no clipping). Evening reminders (cron 15:00 UTC) not observed firing yet.
- [2026-11-02] Meetings + Agora package: owner multi-branch meetings (host branch/room), in-person|virtual, invitee picker (branch/role/department, one row per person), edit-with-reason, Communication «الاجتماعات» tab, calendar from one record. Agora group audio + screen share: server tokens (src/lib/agora-token.ts, byte-identical to Agora's AccessToken2, test src/lib/agora-token.test.ts), renewals re-check access, host moderation enforced by Agora kicking rules.
  Evidence: scripts/meetings-live-e2e.ts 33/33; scripts/admin-gaps-e2e.ts 6/6 (scoped reminders: once, none for done task/cancelled meeting/cancelled duty, restricted shows time only; old notification after transfer refuses request+attachment, only new handler notified); admin2-e2e 44/44, admin-e2e 51/51, rls-e2e 94/94, comm-e2e 95/95, Vitest 7 files.
  Browser (headless Chromium, fake mic/screen, real Agora network): audio 5/5 — three accounts from two branches each send and receive; moderation 17/17 — request/grant/revoke screen, one sharer, host share/stop, mute (cannot self-unmute), ask-to-unmute, network drop→reconnect with one attendance row, removal, leave≠end, end for all, missing-mic message; provider 2/2 — a client ignoring the app is cut by Agora (DISCONNECTED:UID_BANNED) on removal and on account suspension; phone emulation 2/2; form/communication 6/6.
  Not verified: real phones/microphones/speakers, tab-audio sharing, the browser's own "stop sharing" bar (code path track-ended only), the first real 15:00 UTC reminder cron run (job created after today's slot), meetings XLSX/PDF files not opened.
- [2026-11-02] scripts/admin-rpc-scope-e2e.ts 13/13: every signed-in-callable duty/meeting/minutes/decision/calendar/live RPC tried as other-org principal, student and uninvited teacher (27 writes + 13 reads each), invited teacher as organizer (8), 27 malformed inputs. Found+fixed: adm_minutes_save / adm_meeting_attendance / adm_task_comment NULL-bypass in permission check (no minutes writer → outsider could save minutes). Meetings XLSX/PDF downloaded and opened: headers, filters, no links or room secrets.
- [2026-11-02] Timetable package (TT1–TT8): one «الجدول المدرسي» link with tabs الجدول / البدلاء / الإعدادات (old school-day/substitutes links redirect; «جدولي» for other roles); settings for periods per day, rooms/types, course requirements, yearly/term loads, availability (hard/soft, dated), substitute daily policy; readiness report; deterministic constraint solver in a Web Worker with server-owned runs (start/finish/apply/ignore, input-hash freshness, 10-minute expiry); pins, fill vs redistribute (fill rebuilds a broken double); server check_slot on every edit and tt_validate on publish.
  Evidence: scripts/timetable-e2e.ts 29/29 (demo 5 sections, 10+1 teachers, 5 days, 7/6 lessons + break, lab: 160/160 placed in ~45 ms solver / ~450 ms incl. server; independent DB re-check clean). Vitest 50/50 (solver 8/8). rls-e2e 94/94, admin2-e2e 44/44 (fixtures updated for full-count publish). Browser journey 17/17 (principal settings→generate→apply→delete→check→fill→Excel/PDF→publish revision; teacher, student, guardian on a 390px phone with child names; no page errors). PDF opened: 7 pages, times read «من 07:00 إلى 07:45».
  Not verified: very large schools (performance beyond the demo size), real phones.

- [2026-11-03] Package-next P1 (staff scope): vice_scopes + set_staff_scope/staff_scope_list (principal, audited); academic-setup and timetable writes/RPCs moved to is_school_principal (vice read-only); can_view_slot: vice sees only scope teachers' published slots; scanning only for security (att_scanner); tasks scoped (_task_target_ok in create + reassignment, adm_task_candidates); meetings organized by principal/owner only. UI: «نطاق الوكلاء والمشرفين» tab in الإعداد الأكاديمي, vice timetable tabs الجدول/البدلاء with filter/print/Excel/PDF, station scan tab only for security.
  Evidence: scripts/scope-e2e.ts 37/37 (two vices with different scopes, supervisor, self-widening/direct-table/role tampering refused, audit, drafts hidden, no setup/generate/publish/revise, substitutes kept, scope narrowing applies on next request, tasks in/out of scope + participant tampering, meetings, scanning, groups/users). Regression: rls-e2e 94/94, timetable-e2e 30/30 (x3; fixed a flaky busy-teacher step), attendance-e2e 106/106, admin-e2e 51/51, admin2-e2e 45/45, meetings-live-e2e 33/33, admin-rpc-scope-e2e 13/13, admin-gaps-e2e 6/6, perm4-e2e 17/17 (stale section-group check updated to course groups), comm-roles-e2e 36/36, Vitest 56/56. Browser (isolated scp- accounts): principal saw 3 scope cards and saved a vice scope; vice saw tabs الجدول/البدلاء only, 2 scoped lessons, Excel/PDF, ?tab=settings fell back to الجدول, station without scan tab; security kept scan tab.
  Not verified: timetable-e2e step 8c failed once in 5 runs (solver randomness, unrelated to permissions).
- [2026-11-03] Package-next P2 (people picker): people_pick/people_pick_facets over _people_pool (purpose group|direct|task|duty|meeting|decision, each with its own server gate and pool; one row per person with all roles; word-prefix search; role/department/branch filters; id resolution limited to the pool; no contact fields). Shared PeoplePicker replaces per-screen selects in group wizard/add members, direct chat, task assignee+participants, duty assign/substitute/exemption, meeting invitees, decision executor; category filter never auto-selects. Evidence: scripts/people-e2e.ts 30/30; browser (vice sees only scope teacher, category/prefix search, participants exclude assignee, task saved, meeting invitees exclude organizer, phone layout, duties/comm screens load without errors). Not browser-tested: owner multi-branch picker, duty assign click-through.
- [2026-11-03] Package-next P3 (Excel import + automatic accounts) and P5 (meetings in communication).
  P3: one import/single-add rule set (src/lib/people-import.ts): any sheet layout incl. ministry reports (titles, merged two-line headers, one sheet per section with «الصف/الفصل» labels, Arabic+English lines), Hijri birth dates converted (Umm al-Qura), section number → letter, formulas rejected, duplicates/capacity/guardian mobile checked before saving; per-row stages (record, placement, guardian, account, guardian account) with retry-failed-only and a results file without passwords. Accounts: account_setup staging; students login by national ID with an initial password shown once (forced change; direct auth password change does not unlock); teachers/guardians by mobile + WhatsApp code; old temporary-password guardian path removed.
  Evidence: scripts/accounts-e2e.ts 20/20; Vitest 71/71 (people-import 15); rls-e2e 94/94; browser 18/18 (ministry-style file 4 rows/2 sheets → 3 saved + 1 full-section refusal, retry no duplicates, single add + guardian, reused ID, initial password → student forced change → in, old password refused, teacher import, phone form). Both reference files parsed (213 students / 27 sheets, 33 teachers) without storing their data.
  P4: Send SMS hook route + WATI v3 template send + delivery webhook (otp_sends log, cooldown 60 s, 5/hour, school accounts only) built and unit-tested (signature verify, status mapping). Not verified: real WhatsApp delivery (no WATI credentials/approved template/hook configured yet).
  P5: meet-comm-e2e 13/13, meetings-live-e2e 33/33, admin2-e2e 45/45, browser 7/7.

## 2026-11-03 — package-next closure round (continued)
| Item | Evidence | Result |
|---|---|---|
| Live meeting, 3 accounts (owner + branch-B principal + branch-A teacher), uninvited blocked, two-way audio, screen share preview inside the meeting box for the sharer and others, revoke, remove/no return, end for all | scripts/meet-room3-journey.py (browser, fake media) | 9/9 |
| Meeting permissions / communication tab | meetings-live-e2e, meet-comm-e2e | 33/33, 13/13 |
| Blank templates: download, columns, text format, fill+upload, missing name/ID, bad ID, re-upload without duplicates, phone width | scripts/accounts-templates-journey.py | 10/10 |
| Import parser: row with ID but no name is reported (was silently dropped) | src/lib/people-import.test.ts | 18/18 |
| Teachers without a login: in loads/availability, never in chat/invite/task/duty pools or circular audience; org-wide staff names owner-only (platform admin removed) | scripts/closure-e2e.ts | 4/4 |
| Regression | people-e2e, comm-roles-e2e | 30/30, 36/36 |
| Account/login functions | _provision_link, _complete_account_setup, _otp_may_send, link_guardian_account not executable by signed-in users | checked |
| Open | real WATI send + Supabase Send SMS hook; owner 2-branch picker + duty/substitute browser journey; timetable 1-in-5 flake root cause | — |

## 2026-11-03 — Live WhatsApp code (WATI) on the owner's consenting number
- Sender now passes the WATI channel and records WATI's rejection reason (code masked) in otp_sends.failed_detail.
- Number 966570567341 had no login (only a no-login teacher record) → isolated test login created (metadata otp_live_test, account_setup staged, no membership); no existing account changed.
- Local signed hook → WATI template rikaz_login_otp: accepted by WATI. Delivery callbacks reach /api/public/wati/webhook with a key but the deployed preview (old build) rejects them 401, and its send-sms returns 503 (secrets missing in that build). Pending: re-check both after the preview redeploys, then run the real Supabase path (`otp-live-test.ts supabase`).

## 2026-11-03 — Gate call button, profiles, communication menu
- Gate pickup list: «نداء» beside each student; queued Arabic call ×3 on the gate device (announcer.ts).
- Login toast «تم تسجيل الدخول إلى حساب <الدور>» (verified with demo teacher).
- /app/profile for every account via my_profile(_school) (caller's own data only): name, photo (private avatars bucket, own folder), ID, mobile as 966…, teacher specialization/department/stages, vice stages, student class, guardian children. Verified with demo teacher.
- Menu group «التواصل والعمل»: التواصل / الاجتماعات / التعميمات (/app/circulars); chat page no longer shows circulars/meetings tabs.
- Single student add now requires guardian name + mobile → auto-linked via upsert_student_guardian (import already linked when guardian columns filled).
- create_organization refuses school-provisioned/phone-only logins; they see «حسابك بانتظار استكمال الربط».

### Support tickets — phase 1 (Nov 3)
- Built: «الدعم والمساعدة» page (tabs تذاكري / المسندة إليّ / إدارة التذاكر / الإعدادات), support_* tables + RPCs, attachments (source_type support), default categories per org.
- Tested: scripts/support-e2e.ts 17/17 (scopes, direct-access refusal, notifications without description, concurrency, idempotent create/reply, correction history, workflow, no delete, guardian child, platform scope, files, org isolation). Browser: demo teacher creates → demo principal claims+replies → teacher sees reply; phone width no horizontal scroll.
- Not tested yet: export files opened, file upload in browser, platform admin view in browser.

### Support tickets — phase 2 (Nov 3)
- Built: assign/unassign to a person (people picker, org staff only, suspended/outside refused), owner-only branch transfer with required reason (from/to branch, actor kept; old branch and old assignee lose access), information requests (asked person — staff, or student/guardian of the ticket's branch — sees only the question in «طلبات الإفادة» and answers once), private notes bound to one recipient at writing time, team notes (managers + current assignee), owner escalation to platform support as a new linked ticket with only the text the owner writes. Internal steps hidden from the requester; notifications carry no content.
- Tested: scripts/support2-e2e.ts 17/17 (two orgs, two branches; phase 1 still 17/17). Browser: demo principal adds team note + asks demo student → student answers on phone width (no horizontal scroll, ticket text not shown, opening ticket refused) → requester sees no internal items → principal sees the answer.
- Not tested in browser: branch transfer and escalation screens (server-tested only), platform admin view.

### Support tickets — phase 3 (Nov 3)
- Built: response/resolution targets per priority counted in working days/hours (Asia/Riyadh), set at creation, recalculated on priority change, fresh resolution window on reopen; overdue derived on read (list badge, «المتأخرة فقط» filter, detail targets for handlers); one-time alerts per breach (first response, then resolution) to the designated person set by the owner, else branch principal + owner + assignee; none while waiting for the requester; breaches in the handlers' timeline only. Person-in-charge filter. «التقارير» tab (owner/principal/platform admin, own scope): open, overdue, unassigned, created/resolved in period, avg first response, avg resolution, on-time %, requester rating, by branch, by person; Excel/PDF. Settings: work days, start/end, targets table, alert person.
- Alerts run inside the existing 15-minute background check (no new scheduled job); delay up to 15 minutes.
- Tested: scripts/support3-e2e.ts 14/14 (phases 1 and 2 still 17/17). Browser: principal overdue filter → ticket with targets; principal reports; owner reports + settings save at phone width (no horizontal scroll).
- Not tested: an alert arriving from the real 15-minute run (tested by calling the check directly), opening the exported report files.

### Support tickets — closure (Nov 3)
- Fixed: a re-armed delay alert (after priority change or reopen) was silently dropped because its duplicate key was the target's date; the key is now the exact target, so each missed target alerts once.
- Fixed: waiting on the requester now pauses the resolution clock (paused_at); resuming moves the resolution target forward by the waiting time (wall-clock), and waiting tickets are never listed as overdue. Policy: no alerts and no overdue flag while waiting; a priority change while waiting recomputes targets from creation as before.
- Security: support tables lost all direct client privileges (they were already blocked by RLS with no policies — the "RLS enabled, no policy" notices for support are this design, now also enforced by grants); categories/settings read-only; delay check and working-hours helper not callable by users. General review: found and closed _gb_roster/_gb_total/_gb_course_label, which let any signed-in user read a class roster, a grade total or a course name by ID.
- Tested: support4-e2e 10/10 (incl. a real pg_cron run with --cron), support 17/17, support2 17/17, support3 14/14, hw-closure 29/29, rls 94/94. Browser: support-journey.py 12/12 with 8 separate accounts (two branches, another org, platform admin); support-export-journey.py 12/12 (Excel opened and counted; PDF all pages rendered and viewed). Test data removed.
- Follow-up (same day): phone width (390px) — the note-type list overflowed the ticket screen by 17px; fixed. support-phone-journey.py 6/6 (principal, owner, info inbox, platform admin, reports, requester).
- General security review of the "signed-in users can execute" notices: computed (transitively) every SECURITY DEFINER function callable by signed-in users that never checks the caller. 9 remained; 6 internal relationship checks (_eligible_staff, _family_ok, _file_policy, _gb_has_dept, _student_ok, _teaches_section) were revoked; kept: _adm_staff and school_org (used inside row policies, yes/no or org id only) and current_timetable (used by the app, returns an id that is unreadable without access). All other ~313 notices are actions that check the caller themselves. Regression: comm 95/95, comm-roles 36/36, people 30/30, rls 94/94, homework 37/37, xbranch-files 11/11, attendance 106/106.
- Real scheduled job (--cron, 3 consecutive 15-minute runs): first alert, re-armed alert after a priority change, and re-armed alert after reopen each arrived once; support4 --cron 10/10. Support section closed.
- Remaining outside the code: leaked-password protection is a Supabase dashboard setting.

## Package 64 — phases 1–2 (2026-11-03)
- Owner home with 4 cards; HR «تحت الإنشاء»; locked state «غير مفعّل لمؤسستك». Browser: platform admin suspended finance → owner saw lock; restored.
- Platform per-org section availability (org_sections, reason/actor/time, org_section_log).
- Flexible permissions (perm_*): templates, custom roles, assignments with branches/limit, grant/deny overrides, effective view with source, change log. scripts/perm5-e2e.ts 20/20. Browser: permissions page renders templates and people chooser.
- Not tested: open-session revocation in browser, phone width.

## Procurement & custody — phase 3 (2026-11-03)
- Scope: custody request/approve/disburse/ack, multi-line invoices with VAT (inclusive/exclusive, exempt lines), pending vs book vs available balances from immutable movements, returns, corrections, refunds, duplicate invoices, approval limits, branch scope, settings.
- Server: scripts/pc-e2e.ts 31/31; perm5-e2e 20/20 still passing.
- Browser: officer requested 1,000 → approver approved → disburser blocked without reference, then disbursed with proof → officer confirmed receipt → 2-line tax invoice (400 taxable + 100 exempt = 560) with attachment → approver approved → statement shows 1,000 / −560 / balance 440.
- Not tested: phone width; Excel/PDF files opened; top-ups, settlement, carry-over (phase 4).

## Procurement phase 4 — requests, settlement, forms, reports
- Scope: top-up/settlement/pre-purchase/adjustment/transfer requests, top-up disbursement with proof, cash return, carry-over, close gated by reconciliation checklist, invoice form versions with custom fields, low-balance/due-soon/overdue alerts (hourly, deduplicated), reports (purchases by supplier/category/branch/period, per person, statement, settlements) with Excel/PDF.
- Server: scripts/pc2-e2e.ts 19/19; pc-e2e.ts 31/31 still passing.
- Browser: officer requested 250 top-up → approver approved → disburser paid with proof → officer confirmed → settlement requested and approved → close blocked (1,020 remaining) → disburser received 1,020 with receipt → approver closed (balance 0). Owner published a form version with a custom field; downloaded Excel (supplier rows 200/30/230) and PDF (1 page, Arabic RTL) opened and checked. Phone 390px: summary, custody, requests.
- Not tested in browser: filling the custom field on a new invoice (server-tested), custody transfer acceptance (server-tested).

## Procurement fixes (prompt-67, part 1)
- Summary «read-only transaction» error fixed: settings read no longer writes; every org gets a settings row (trigger on new orgs). Browser: owner summary loads without the error.
- Custody recipients must hold procurement «create» (picker pool + server trigger). pc-e2e 1b; browser: officer listed, approver-only user not listed.
- Close also refused while a disbursed/top-up amount is unconfirmed by the holder: pc2-e2e 8b. pc-e2e 32/32, pc2-e2e 20/20.
- Requests list shows cards on phone (390px checked).


## Closure C1 — owner home + schools management (2026-11-03)
- Owner home: four large cards, no side menu on the home page; each section (schools, finance, HR, users) shows only its own side menu. Browser: desktop 1280 + phone 390 — no menu on home; finance section menu lists only finance items.
- «إدارة المدارس» card: live counts (active/suspended branches, linked staff, students) + add school, edit data, activate/suspend branch, link staff.
- Schools writes moved to owner-only RPCs (principal direct update removed). Suspension requires a reason, refuses the last active branch, pauses branch accounts (meetings cut by existing trigger), blocks activation/joining while suspended; reactivation restores only branch-paused accounts; all logged in access_audit. scripts/schools-e2e.ts 13/13; rls-e2e 94/94.
- Browser: add school → suspend with reason → reactivate, change log shown. Fixed: pages kept stale data after an access change (session now resets instead of removing cached queries).

## Closure C2 — flexible permissions for school sections (2026-11-03)
- Sections now delegable: meetings (organize), school circulars (publish), school groups (create), attendance (approve, counselor follow-up), gate (operate, card scan); finance → procurement unchanged; HR shown as «تحت الإنشاء». Not delegable: users/roles/invitations, academic setup/timetable, student/guardian records outside these sections.
- The 7 existing server checks now resolve through one rule: old role rule (unchanged) + owner grants − explicit deny. Migration proved equivalence for every active account × branch before committing (aborts on any difference); no account gained or lost anything.
- Ready-made roles mirroring today's rules: مدير مدرسة، وكيل، شؤون الطلاب، أمن واستقبال، البوابة والاستلام، مرشد طلابي; custom titles can start from any template and add/remove sections.
- Server: perm6-e2e 20/20; perm5 20/20; rls 94/94; attendance 106/106; comm 95/95. Unit: school-perms + roles 23/23.
- Browser: owner starts a custom role from «وكيل» (sections prefilled); assigns «البوابة والاستلام» to a teacher → effective view shows the branch; teacher (phone 390px) sees gate + calls tabs, no scan tab; withdrawing removes it; no horizontal overflow; no page errors.

## C3 Permissions page by role (2026-11-03)
- perm_people (owner-only) lists staff with base roles + assigned roles; page: role tabs → people → person panel. Browser: demo owner desktop + 390px, no overflow, no page errors. Unit: src/test/perm-tabs.test.ts 3/3. Status: done.

## C4 Purchase needs (2026-11-03)
- Server: scripts/pc-need-e2e.ts 12/12 (principal-only create, estimate, awaiting assignment + owner notice, no assigning approver/unauthorized, self-claim only, generic RPC refused, only assignee links, over-quantity/duplicate refused, no self-approval, partial remaining, partial close needs reason, auto done, org isolation, auto-assign with one officer). Regression pc-e2e 32/32, pc2-e2e 20/20.
- Browser (isolated pcb- fixture, torn down): principal at 390px creates 2-line need and approves → «بانتظار الإسناد»; officer claims, records invoice prefilled from remaining lines, detail shows remaining 4/0 and linked invoice. 6/6, no page errors. Status: done.
- 2026-11-04 Procurement UI unified (ui.tsx primitives across all tabs/details/forms); pc_request_get hides cancel after approval (matches server rule). pc2-e2e 20/20, pc-journey-e2e 8/8; desktop screenshots as demo owner.

## M1 Maintenance roles (2026-11-04)
- Scope: permission sections maint_school/maint_bus under area operations; 6 templates; principal base; platform switch.
- Server test: scripts/maint-roles-e2e.ts 12/12; regressions perm5 20/20, perm6 20/20 (principal template updated to mirror new base rule).
- Bug found by test and fixed: org_sections check constraint rejected the new section.
- Browser: not tested. Status: done (server); requests/lifecycle not built yet (M2+).

## M2–M6 Maintenance requests and buses (2026-11-04)
- Server: mt_* tables (RPC-only) and RPCs; reference MS-/MB-YYYY-NNNN; 11 statuses; routing; claim with row lock + rev; decline/clarify/reassign; schedule history; progress; completion approval by someone other than the executor; reopen window (mt_settings.reopen_days); cancel with visible reason; bus status separate; files source 'maint'.
- Server test: scripts/maint-e2e.ts 26/26, maint-roles-e2e 12/12. Bug found: reference counter name clash (fixed).
- Browser (demo owner, 1280px): owner home card, request form with urgent warning, detail, list. Found: owner could take a request → fixed (owner never executes). Not yet browser-tested: officer/follow-up/transport accounts, phone width, Excel/PDF opening.
- Open: M7 procurement link, M8 overdue/next-service alerts, M9 platform counterparts, M10 role homes, M11 full browser journeys.

## 2026-11-04 M7 maintenance → purchase need
- Team suggests items (mt_parts_suggest), principal converts to one live need (mt_need_create → pc_need_save), amounts visible to principal/owner only (mt_need_info). Evidence: scripts/maint-need-e2e.ts 8/8. UI panel not browser-tested.

## 2026-11-04 M8 maintenance alerts
- mt_alerts_tick (cron rikaz-mt-alerts, 08:00 Riyadh): overdue requests per due date, unassigned >24h, bus service date due/overdue and km reached; deduped keys; paused by operations switch. Evidence: maint-alerts-e2e 6/6. Real cron run not yet observed.

## 2026-11-04 M9 platform overview
- platform_overview() (is_platform_admin only): counts per section (schools, finance, operations, users), HR under construction, on/off per section; no org names or records. Browser-checked as demo platform admin, no page errors.

## 2026-11-04 M10 step 1 — «عملي اليوم»
- home_work(_school): caller-own counts (notifications, tasks, admin requests, support, maintenance per kind, procurement tasks); cards link to filtered lists. Browser: principal 1280px, teacher and nurse 390px, no page errors.

## 2026-11-04 — staff username logins + users/permissions page split
- Done: «إضافة موظف جديد» 3-step wizard (data+branches → base role + «إضافة دور آخر» with per-role scope → preview+reason), atomic save; username sign-in (case-insensitive); forced change on first login; owner temp-password reset (logged, value never stored); show/hide + strength meter; generic login errors; page split into «إدارة المستخدمين» (branch/status/username filters) / «الأدوار والصلاحيات» (actions + templates sub-tab) / «سجل التغييرات». Maintenance managers can hold custodies; follow-up officers get a reduced view.
- Tested: staff-e2e 23/23; browser: owner creates employee with 2 roles → employee signs in with uppercase username → forced change → dashboard; owner reset → re-forced change → dashboard.
- Open: section tree with tri-state checkboxes, before/after diff in preview, «view as employee» preview, mobile journey.

## 2026-11-04 — users & permissions reorganisation (prompt-102)
- Done: section tree (tri-state areas/sections, search, view-only on tick, strong actions separate, platform-locked areas, HR «تحت الإنشاء») in role templates and per-employee panel; per-employee draft (add/withdraw roles with branch scope, personal grant/deny via tree) → server before/after preview with source and deny effect → single atomic save; employee menu preview (permissions only, no login/session, no personal data); «إدارة المستخدمين» by main area → sub-section/role/branch/status/username filters, counts from effective access, one row per person; multi-role ops accounts get «لوحة عملي» with role chips and a procurement card; pending (pre-first-login) staff can be edited.
- Tested: perm7-e2e 20/20, staff-e2e 23/23, perm5 20/20, perm6 20/20, maint-roles 12/12; browser desktop 1280 + phone 390 (no horizontal scroll): add two roles + tick section/action → preview → save → reopen shows saved roles; multi-role account home shows «لوحة عملي».
- Open: wizard has no per-person tree (customise after save in the panel); preview for pending/suspended accounts cannot show branch sections until activation (noted on screen).

## 2026-11-04 — add-employee wizard with the permission tree (prompt-103) — users & permissions reorganisation CLOSED
- Wizard steps: details/branches → base + extra roles → section tree loaded from the planned roles (server, rolled-back copy) with source per action, explicit-deny badge + «رفع المنع», locked/«تحت الإنشاء» areas → before/after + expected menu → save.
- Preview works for not-yet-created and pending-first-login accounts (perm_preview_staff / perm_preview simulate activation inside a rolled-back sub-transaction; no account, role or activation persists — checked 0 leftovers).
- Save: login is created locked (banned) and unlocked only after memberships, roles and personal overrides are written in one transaction (_staff_provision + _staff_overrides); failure deletes it, and a leftover locked account is reused on retry (verified: one account, unlocked).
- Deny vs reset: unticking role access = visible explicit deny; unticking own grant or «رفع المنع» = back to role rules; no hidden deny.
- Tested in browser at 1280 and 390: new employee, 2 roles with different scopes (branch / own records), 1 denied action → first login → forced password change → menu and server effective access identical to the preview. perm7 20/20, staff 23/23, perm6 20/20. Test accounts removed.
- Still open (unchanged): procurement/maintenance gaps awaiting tests, earlier security review (442 pre-existing linter findings).

## 2026-11-04 — «اكمل الكل» batch (prompt-104)
- Owner limits + branch suspension: scripts/bounds-e2e.ts 8/8 (owner one-step custody for himself refused, own draft can't be self-approved; another org's owner can't read/write; platform suspension of finance/operations blocks the owner; suspending branch B blocks it in an open session while branch A link and other staff stay; reactivation restores only branch-paused links).
- Role homes (M10): «عملي اليوم» adds teacher submissions awaiting grading, student homework due in 3 days not submitted, guardian children absent/late today (server-scoped via _home_roles). Browser: teacher/guardian/student homes open with no errors; guardian shows today's late child.

- prompt-105: wizard role step shows all base roles as cards, the base role's default dashboard sections (checked, read-only; teacher note: needs a teacher record), and every assignable extra role grouped by area with its sub-sections/actions and scope. Phone journey re-run: 2 roles + deny → login → access = preview.

## 2026-11-04 — Custody handover (C6, part 1)
- Found: after a handover, the previous holder could still open the recipient's new custody (it was recorded as created by them). Fixed in pc_transfer_accept (new custody owned by recipient) + existing rows corrected.
- UI: approved handover shows «بانتظار تسلّم …»; a custody closed by handover shows «أُغلقت بالنقل لشخص آخر» instead of a failing settlement checklist.
- Evidence: scripts/pc-transfer-journey.py 8/8 (holder request → approver → recipient accepts → new custody 770 for recipient → old closed at 0, no actions → old holder refused on new custody); pc2-e2e 20/20 (check 10 extended).

## 2026-11-04 — C6 part 2: carry-over + custom invoice field (browser)
- scripts/pc-carry-form-journey.py 9/9: approver carries 300 from a 770 custody to the same holder's second custody (old 470 «ترحيل خارج», new 300 «ترحيل داخل», no fake disbursement); owner summary keeps disbursed 1,000 and open balance 770 (no double count); owner adds a required field and publishes v1; officer's grid shows it; saved invoice shows «نموذج الإصدار 1» with its value; after v2 renames the field the earlier invoice still shows v1 and the old label; invoices made before any form show no version.
- Fix: invoice number and date no longer swap places in right-to-left display on the invoice page.

## 2026-11-04 — Procurement closure (pc-closure-e2e 11/11)
- A Correction/refund on a custody-based purchase need: need done at 200; approved −20 correction → net spent 180, custody +20; correction lines cannot carry need quantities; pending refund changes nothing, collected 50 → net spent 130, custody +50; over-refund refused.
- B Open sessions: platform finance suspension refuses read, write, attachment signed link, report export, owner list export and new attachments; re-enable restores the same sessions with data intact; withdrawing the officer's role blocks new invoices/submissions immediately.
- C Alerts: due-soon once per due date, a new due date alerts once more; low balance once, none after top-up above threshold, a new drop alerts again once; nothing while finance is suspended.
- C1 real run: rikaz-pc-alerts at 07:20 UTC sent the due-soon alert once to the holder of an isolated custody (pc-closure-e2e --cron-check); fixture removed.

## Admissions (القبول والتسجيل) — phase 1 (2026-11-04)
- Scope: section + area, templates «مسؤول القبول والتسجيل»/«موظف متابعة القبول», applications lifecycle, contact log, follow-ups, decision, assign, transfer, reopen, explicit link, current students (read), summary, settings, daily alerts.
- Server: scripts/admissions-e2e.ts 18/18. Browser: owner summary/apps/settings render with no errors.
- Open: WordPress receiver + plugin ZIP (needs reference PHP template + install), officer/phone browser journey.

## Admissions — phase 2: WordPress link + role journeys (2026-11-04)
- Receiver /api/public/admissions/wordpress: HMAC-SHA256(ts.nonce.body), ±5 min, nonce replay 409, 60/min per connection, org from connection only, reply = ref only; section paused → 503 (WordPress keeps it pending).
- Plugin rikaz-admissions (ZIP in Files): queue on wp_after_insert_post (meta complete), shutdown + 5-min cron retries with backoff, statuses pending/success/failed, manual retry, history only by explicit selection, no IP sent.
- Template patch: duplicate = name+phone+school+year; server check of school/stage.
- Tests: wp-e2e 14/14 (real plugin PHP), admissions-e2e 18/18, adm-journey.py 12/12 (Excel opened: 2 rows Arabic; PDF 1 page "صفحة 1 من 1").
- Open: live trial from the real site (needs publish + install); real cron run of rikaz-ad-alerts (first scheduled run 05:10 UTC tomorrow).

## 2026-11-04 — Al-Malki branch categories (owner-stated)
- الضاحية للبنين = بنين؛ الضاحية للبنات، أجيال المعالي، قناديل الشرق = بنين وبنات.
- Correction: الضاحية للبنات was briefly set to «بنات» by inference from its name; restored to «بنين وبنات» per the owner's explicit data. Rule: never infer category from a name.
- Automated re-runs accepted: maint 26/26, maint-roles 12/12, maint-need 8/8, maint-alerts 6/6, perm6 20/20 (principal template now includes admissions view/view_branch/decide), perm7 20/20, staff 23/23, scope 37/37, bounds 8/8, schools 13/13. Browser journeys remain separate items.
- Browser journeys (scripts/maint-journey.py, separate accounts): school 6/6 (create → auto-assign → schedule + reschedule keeps previous → progress → executor cannot approve → return with notes → resubmit → follow-up approves → closed); bus 9/9 (transport officer adds bus → request with stop → same cycle → closed repair leaves bus «بانتظار فحص» → transport officer returns it with inspection note → «متاح للخدمة»).
- Fixed: adding a bus with an empty odometer failed with a technical error (mt_bus_save). Added demo account «مسؤول حركة النقل» (template مسؤول حركة النقل بالمدرسة).
- Open: reopen after close not offered to follow-up in UI (decide if intended); live-session permission withdrawal in browser not yet run.
- Timetable: timetable-e2e 30/30 three times in a row today; the earlier intermittent busy-teacher step (fixed with scope work) did not recur. No constraint weakened, no timeouts added.

## 2026-11-04 — Bus documents & maintenance reopen request
- Bus inspection date + license expiry; status valid/soon(≤15d)/expired; daily mt_alerts_tick notifies fleet + follow-up 15 days before and on expiry (dedupe per date). Bus follow-up template gained maint_bus.fleet (own branch).
- Reopen is now a request by the requester → follow-up approves/rejects with reason; executor cannot decide; approval starts a new cycle (reopen_cycle) and stores previous closure/completion in the event; bus op_status untouched. Evidence: maint-e2e 29/29 (10a–10c, 21b).
- Not yet done this round: browser reopen journey, live-session revocation in browser, school gaps, screens/phone, security review, timetable root-cause regression, demo-account isolation check. WordPress live link and reminder cron stay open.
- Reverted: bus follow-up template no longer has maint_bus.fleet (owner instruction: only explicitly granted users add buses). Evidence: maint-e2e 21c.
- Inspection/license alerts: maint-e2e 21c (10 days = soon, 40 = valid; one alert each to transport + follow-up after two ticks). maint-e2e 30/30.
- Browser reopen journeys (maint-journey.py): bus 14/14, school 10/10 — request pending, executor cannot decide, reject with reason, approve → cycle 2 with previous closure in history, bus stays «متاح للخدمة». Test rows cleaned (7 requests, 6 buses).
- Demo isolation: all 19 demo accounts belong only to «مجموعة ركاز التجريبية»; FOUND demo-admin@rikaz.demo was a platform admin (reach into real orgs incl. Al-Malki) → removed from platform_admins and from the demo buttons.
- Resume point: live-session revocation in browser → duties/substitutes → class visits/teacher evaluation → imports/grade visibility → timetable regression → screens/phone/reports → security review.

## 2026-11-04 (b) — Bus workflow per owner + custody recipient by unit
- Bus maintenance officer template now org-scope (sees all branches' buses/requests); follow-up stays branch. Bus requests assigned only by group owner or bus maintenance staff (forward), not follow-up. New steps: استلام الباص → صيانة بملاحظات → تسليم الباص للمدرسة → follow-up approve/return/notes. Evidence: maint-e2e 32/32 (19b, 21a), browser bus 16/16.
- Custody form: «الجهة المستفيدة» = branches + صيانة الباصات + صيانة المدارس; branch lists only that branch's custody-eligible people (no maintenance staff); units list only their maintenance staff with procurement rights. Browser checked as owner.
- Demo platform-owner removed (it reached real orgs).
- pc-e2e 30/32: checks 11/17 expect attachment-required rules that migration 20261103191546 removed deliberately; awaiting owner decision. pc2-e2e 20/20.

## 2026-11-04 (c) — Invoice attachment optional (owner decision, prompt-124)
- Server: approval no longer records a no-attachment exception; «invoice required» setting forced off (trigger). Custody disbursement/refund proof unchanged.
- UI: no-attachment reason field and approver reason prompts removed (invoice form, invoice detail, settlement sheet); setting checkbox removed.
- Evidence: pc-e2e 32/32 (11: wrong type, oversize, other person and after-submit refused, valid file readable by branch approver only, not other org; 17: submit+approve with no file and no reason), pc2-e2e 20/20, pc-closure-e2e 11/11.

## 2026-11-04 (d) — Closure list continued (prompt-124)
- Live-session withdrawal (browser, pc-revoke-journey 8/8): owner withdraws the approver role while the approver's page is open → stale «اعتماد» refused, invoice stays pending; the same session token loses attachment records and approve capability; direct link shows no data/action. Invoice with no file approved with confirmation only.
- Duties/substitutes: admin2-e2e 45/45; browser duty+meeting journey 24/24 (journey updated: meetings organized by the principal per scope-e2e 6a, «حفظ مسودة» label, people picker for decision executor); timetable-e2e 30/30 (substitutes included).
- Class visits / teacher evaluation: gap analysis in docs/gap-class-visits.md — module not built; needs owner go-ahead (new scope).
- Imports & grades: accounts-e2e 23/23, browser import templates 10/10, homework2-e2e 25/25, hw-closure-e2e 29/29.
- Screens/phone: all 19 demo dashboards at 390px and 1280px — 38/38 (content, no sideways scroll, menu, no page errors).
- Security: scan finding «any signed-in user reads file_cleanup_config» fixed (platform admins only); rescan clean except leaked-password protection (owner setting in Supabase). Review: 0 public tables without RLS; all 40 policy-less tables have no client grants (RPC-only by design); 0 SECURITY DEFINER functions callable by anon. rls-e2e 94/94, cleanup-e2e 11/11.

## 2026-11-04 (e) — class visits, timetable regression, security close-out
- Class visits & teacher evaluation (owner decisions: evaluators = supervisor for assigned teachers + branch principal/owner; 5-axis/24-item form scored 1–5 with per-item notes; principal approves or returns with reason; teacher never sees visits). cv_visits/cv_events RPC-only (cv_save/cv_decide/cv_list/cv_teachers). Evidence: scripts/visits-e2e.ts 24/24.
- Timetable busy-teacher regression: new check 13a (real busy teacher, every busy teacher refused, none suggested). timetable-e2e 31/31 three consecutive runs.
- Security: retired demo platform account demo-admin@rikaz.demo banned permanently (no memberships, platform_admins empty → no cross-org reach; refresh of old sessions blocked). rls-e2e 94/94, bounds-e2e 8/8.
- Supabase settings still owner-side: Site URL + redirect URLs, leaked-password protection, public sign-up currently open (disable_signup=false).

## 2026-11-04 (f) — Comprehensive evaluation (on top of class visits)
- Reused cv_visits (5 axes / 24 items / principal approval, data kept); added subject/section/type, improvement plan + follow-up (cv_plan), correction of approved visits by new version + reason (cv_correct, old scores kept in cv_events).
- ev_forms (versioned guardian/monthly forms, draft/published/archived, weights, N/A, required; ratings snapshot form text), ev_guardian (one current per guardian–student–teacher–year, edits append ev_guardian_hist), ev_monthly (one per staff–role–branch–month, approved changes need reason → version + ev_monthly_hist), ev_platform_access (explicit per-org grant for platform admins, SQL only), ev_log (form publish, monthly save/approve/correct, exports).
- Evidence: scripts/evaluation-e2e.ts 26/26; visits-e2e 24/24; browser scripts/evaluation-journey.py 18/18 (guardian on 390px phone incl. keyboard stars, principal file/Excel/PDF/monthly, vice denied, owner card + form v2 publish, guardian told form changed); Vitest stars.test 3/3.
- Not yet built: in-app reminders for monthly cycle start/overdue (no cron yet), delegated forms permission node in the perm tree UI (server check perm_allows('evaluation','forms') exists), trend charts across periods, feedback publication to staff (off by policy).

## 2026-11-04 (g) — Evaluation navigation, files with charts, monthly score column (prompt-127/128)
- Owner: /app/evaluation and /app/visits are now their own owner section «نظام التقييم الشامل» — the side menu shows only the evaluation sub-menu (no academic/teachers/other school pages). Principal/owner/granted platform: sub-sections (الملخص، تقييمات أولياء الأمور، الزيارات الصفية، التقييم الشهري، النماذج والإعدادات) moved from in-page tabs to a side sub-menu; the separate «الزيارات الصفية» top entry is folded into it; «النماذج» shows for a principal only with evaluation.forms (ev_me) — page/RPCs still re-check.
- Teacher evaluation file: process diagram (guardians → class visit → principal approval → improvement plan, with live counts), score rings (guardian latest-version average, last approved visit), visit-axis bars, visit trend chart, guardian per-question bars. Sources stay separate (no combined score).
- Staff (monthly) file: process diagram (role form → principal rating → approval → reasoned correction), month score ring, 12-month trend (new read-only RPC ev_m_person, same read rule as ev_m_staff), per-item bars.
- Monthly list: new «الدرجة والنسبة» column (weighted avg /5 and ٪ = avg×20, from ev_m_staff via _ev_score on the stored form snapshot); drafts shown faded with «مسودة».
- Evidence: scripts/evaluation-journey.py 26/26 (8 new: teacher-file chart, 4.00/5 · 80٪ in the row, staff-file chart+trend, principal sub-menu, tab bar removed, 390px phone menu + no overflow, owner menu shows only evaluation); evaluation-e2e 26/26 rerun; vitest roles+stars 24/24 (new owner-evaluation-section test); fixtures torn down; existing records untouched.
- Still open: monthly-cycle start/overdue reminders (daily job), forms-delegation node in the permission tree UI.

## 2026-11-04 (h) — Evaluation × users & permissions (prompt-129)
- Tree: new area «نظام التقييم الشامل» with ev_summary (view/export), ev_guardian (view/export), ev_visits (view/execute/approve/edit; scopes assigned/branch/org), ev_monthly (view/execute/approve/edit/export), ev_forms (view/edit/publish; org). Section tick = view only (STRONG actions separate). Works in staff create/edit, role templates (base_principal now includes its evaluation actions; new base_supervisor = visits for assigned teachers) and the users-by-section page.
- Base = previous hard-coded rules (principal branch, supervisor assigned visits, forms owner only) → no existing account widened; platform admins no longer act through is_school_principal (read only via explicit ev_platform_access).
- Enforcement: all ev_*/cv_* RPCs go through _ev_ok/_ev_wide/_ev_assigned (perm_allows = base + grants − deny); self-evaluation and reading one's own evaluation/visits/file refused; approve/correct/publish each need their own grant; UI menu/tabs/buttons follow ev_me caps.
- Reminders: ev_settings (owner: due day 1–28, on/off); ev_monthly_tick attached to the existing 15-minute job, runs once per Riyadh day (ev_tick_runs), notifies only people with ev_monthly.execute, start once/month + overdue once/month after the due day, counts only.
- Teacher file graphic now shows independent sources (no numbering/arrows between guardian, visits, monthly); the visit card names its own internal order only.
- Security: ev_m_person and the new settings RPCs are signed-in callable by design (RPC-only pattern) and re-check permission inside; ev_settings/ev_tick_runs have RLS with no policies (no direct access). Tests: anon, unauthorised teacher and other-org refused.
- Evidence: scripts/evaluation-perm-e2e.ts 25/25 + real scheduled run 1/1 (--cron; job succeeded 16:00 UTC); evaluation-e2e 26/26 (check 24 updated: «all branches» narrows to the principal's branch); visits-e2e 24/24; perm5 20/20, perm6 20/20 (templates), perm7 20/20; browser evaluation-perm-journey.py 12/12 (grant → open session gains menu, preview source, users page, forms draft-only, phone menu, revoke → open session loses access) and evaluation-journey.py 26/26. Fixtures torn down.
- Not offered: «own records» scope for evaluation — owner decision stands that staff never see their own evaluations.
- 2026-11-04 HR P0: inventory and execution log in docs/hr/; no HRMS connection exists; no schema created pending owner decisions.
- 2026-11-04 HR P1+P2 first part: see docs/hr/execution-log.md (hr-e2e 24/24, hr-journey 14/14).
- 2026-11-04 HR contracts P3a: hr-contracts-e2e 31/31, hrc-journey 11/11 (see docs/hr/execution-log.md).

- 2026-11-05 HR contracts: expiry alerts (60/30/7 days + expired, drafters/approvers of the branch + owner, deduped, stop on renewal/HR off) and contracts summary with per-school breakdown. Evidence: hrc-alerts-e2e 11/11, hrc-journey 11/11, desktop+phone screenshots.
- 2026-11-05 HR contract fixes: owner self-approval removed, alert days as org setting, renewal counts only when active, optional employee notice. hrc-alerts-e2e 24/24, hr-contracts-e2e 31/31, hrc-journey 11/11.
- 2026-11-05 HR documents center + «خدماتي الوظيفية»: hr-docs-e2e 35/35, hrd-journey 10/10; contract settings own permission, accepted future renewal stops alerts.
- 2026-11-05 HR leave P4: owner-entered work days/types/dated policies, ledger balances, employee → manager → HR, change/early return/cancel with reversal moves, teacher leave → teacher_absences + vice notice. Evidence: hr-leave-e2e 54/54, hrv-leave-journey 18/18 (desktop + 390px); regression hr-letters 51/51, hr-e2e 24/24, perm5 20/20. Not published.

## 2026-11-05 HR P5 attendance
- Server hr-att-e2e 49/49; browser hra-journey 12/12 (desktop + 390px phone, 5 accounts); hr-leave-e2e 54/54 regression. Test data removed. Not published. Real device not tested (none connected).

- 2026-11-05 HR letters: downloadable PDF per issued letter (browser-built, not stored). Evidence: hrl-journey 15/15, 1/7-page render check.
- 2026-11-05 HR import (no-sensitive account) 22/22; P6 decisions/advances/custody link + P7 payroll (HR→finance→management, separate posting/payment states, payslips): hr-pay-e2e 56/56, hrp-journey 21/21. Real posting/payment pending finance link.

- 2026-11-05 HR P6/P7 acceptance fixes: month label «month year», dated pay policies (GOSI/EOS/overtime/proration/unpaid leave; unset = held), owner partial-month exception switch, exceptions sheet, decision categories + overtime hours. Evidence: hr-pay-e2e 74/74, hrp-journey 22/22, month.test 2/2.
- 2026-11-05 HR P8.1 recruitment + extension switches. Evidence: hr-recruit-e2e 35/35, hrr-journey 12/12 (desktop + 390px). Regression: perm5 20, hr-e2e 24, hr-leave 54, hr-att 53, pc-e2e 32, hr-contracts 31.
- 2026-11-05 HR P5 location punch + asset custody + principal HR removal. Evidence: hr-loc-assets-e2e 44/44, hla-journey 14/14 (simulated geolocation, 390px + desktop), hr-att-e2e 52/52, hr-e2e 25/25, perm6 20/20. Field test near a school on a real phone and real fingerprint device: open.

## Nov 5 2026 — Principal personal file (Package 21 item 1)
- Separate link and activation (hr_self_access_set), audited self_link/self_on/self_off/self_unlink with actor; suspension hides open page within 30 s; school dashboard unaffected.
- Evidence: hr-self-e2e 31/31; hse-journey 12/12 (desktop + 390px); regression hr-e2e, hr-leave, hr-docs, hr-letters, hr-contracts, hr-pay, hr-att, hrc-alerts, hr-loc-assets, hr-recruit, hr-import all passing.

- Nov 5 2026 — HR P9 report catalog (R01–R29): hr-reports-e2e 26/26, hr-pay-e2e 81/81; owner browser check of /app/hr/reports.

- 2026-11-06 HR P10: addresses/hourly permissions/opening balances — hr-p10-e2e 75/75, hp10-journey 12/12, HR regression suites green (reports 26, pay 81, leave 54, self 31, core 25, import 11).

- 2026-11-06 Notifications & meetings hub (notices): bc-e2e 31/31, bc-journey 12-step browser (8/8, owner desktop + guardian phone); regression perm5 20/20, perm7 20/20, meetings-live 33/33.

## 2026-11-06 — Hub meetings permissions + hub sidebar
- Owner hub is its own section (sidebar: notices, meetings, circulars). Circulars reuse CircularsTab (school/branches/org + roles/people).
- hub_meetings create/start/attend enforced server-side (_adm_hub); instant online meeting preset in the form.
- Evidence: hub-meet-e2e 13/13, meetings-live-e2e 33/33, admin-rpc-scope-e2e 13/13, bc-e2e 46/46, bc-journey 14/14 (desktop + 390px guardian). meet-room3-journey: host connected to Agora, 3 accounts joined, uninvited refused; audio/screen-share steps stalled this run (open).

## Support 6 — routing by department + attachments at create (Nov 6 2026)
- support6-e2e 29/29; support6-journey 8/8 (preview); support5-journey 6/6; support/2/3/4/5-e2e 17/17/14/10/24 passed.
- Phase 2 closed in Support 7 below.

## Support 7 — permissions tree section + followers (Nov 6 2026)
- Perm section `support` (view/create/assign/transfer/status/follow/followers/export/settings) via _perm_base (principal defaults) + grants − deny; support_caps feeds the UI; every support_* RPC re-checks.
- support_followers (RPC-only): support_set_follower / support_follower_candidates; alerts deduped per event; transfer trigger drops out-of-branch followers.
- Fixed: owner permissions screen (perm_section_people) timed out on the 4-branch org — now short-circuits per section and checks only each person's branches (~3s); restored execute on the catalog chain.
- Evidence: support7-e2e 50/50; support7-journey 12/12 (owner desktop, follower on 390px phone, principal; removal mid-session); support/2/3/4/5/6-e2e 17/17/14/10/24/29; perm7-e2e 20/20; permissions screen shows «الدعم الفني والمساعدة».
- Open: Agora audio/screen-share on two real devices (field test).

- 2026-11-06: Owner «الدعم الفني والمساعدة» is its own section with its tabs as a side sub-menu (support_caps-filtered; RPCs unchanged). Global «رجوع» button in the top bar of every /app page (history back, fallback /app). Test: src/test/roles.test.ts 21/21; browser owner journey OK.

- 2026-11-07: Guardian visits (batch 1 phase 2): «الزيارات» inside school administration + guardian tab; settings/closures; school call and guardian request; confirm/propose/keep/decline/cancel; concurrency-safe slots; «تقويمي»; reception check-in/out/no-show; history; 15s auto-refresh. Evidence: gv-e2e 45/45, gv-journey 8/8 (guardian 390px, principal desktop, reception 390px), roles.test 25/25.

## 2026-11-07 — Batch 1 acceptance
- Abandoned document draft files (org_doc_pending) now removed by run_file_cleanup after 24h: od-cleanup-e2e 6/6.
- Owner notifications card renamed «إدارة الإشعارات», meetings link moved to «إدارة المدارس»; old /app/hub?tab=meetings opens /app/admin/meetings.
- Acceptance: batch1-journey 13/13 (owner/principal/teacher, desktop+phone), gv-journey 8/8, gv-e2e 45/45, od-e2e 20/20, support-cleanup-e2e 7/7, vitest 92/92.
- 2026-11-07 زيارات أولياء الأمور: انقضاء المواعيد، ساعات قابلة للضبط بلا حد 1 ظهرًا، تحديث فوري؛ gv-e2e 45/45، gv-live-e2e 8/8 (مالك عبر مدرستين، عزل المدير).

## B2.2 ID sign-in (Nov 7 2026, staging)
- Server (scripts/idl-e2e.ts): 22/22 — code wrong/expired/reused/locked, cooldown, 3-per-15-min, missing/conflicting mobile, unknown ID, staff+guardian one account, existing-account token (no new user, single use), student match/mismatch/lockout, other-student read blocked, anon/auth lockdown.
- Browser (desktop + 390px): 7/7 — generic message for unknown ID, student mismatch refused, student opens own account, role chooser shows teacher + guardian.
- Real WhatsApp send: NOT tested this round (needs a consenting real number; scripts/otp-live-test.ts). SMS fallback: no SMS provider configured — external requirement.
- C-Smart: students.csmart_no filled manually/import; real sync = external dependency.

## 2026-11-07 — Guardian & student overview, branch payment settings (batch 3, item 2–3a)
- Built: guardian home = all linked children across the group's schools (family_children); per-child page /app/child/$id (family_child: timetable from latest published schedule, section classrooms, homework, own visits, finance). Student home reuses the same overview without finance/visits.
- Finance: fin_student_accounts / fin_student_payments (service-only writes, empty until the financial link) → «بانتظار الربط المالي»; fin_branch_pay per branch (owner-only fin_pay_save, IBAN SA+22 digits, https links, logged in fin_pay_log). Opening a payment link never confirms a payment.
- Tested: family-e2e 24/24 (server), family-journey 22/22 (browser, desktop + 390px). Test data removed.
- Open: payment confirmation source (external financial system); real C-Smart sync.

## 2026-11-07 — One digital classroom per class+section (batch 3, item 4)
- Survey: 33 subject classrooms (one per course) in 24 sections, 1 post, 1 comment, 1 post file, 0 homework on course classrooms.
- Built: section_rooms (unique per section) + classrooms.section_room_id; subject classrooms stay as channels, so posts/files/comments/homework keep their links and per-course permissions. classroom_regroup (principal of the school, or service) is re-runnable and logs a before/after report in classroom_regroup_runs; insert trigger + ensure_classroom link new classrooms. UI: /app/classrooms lists section rooms; /app/classrooms/section/$id has subject tabs, teachers, students; old /app/classrooms/$id links redirect; child card opens the child's room.
- Live run report: before 0 rooms / 0 linked → after 24 rooms / 33 linked; posts 1→1, comments 1→1, post files 1→1, homework 0→0 (content_unchanged = true).
- Tested: classroom-room-e2e 29/29 (old + new content, teacher posts only in own subjects, student/guardian access, transfer A→B, teacher change revokes access), family-e2e 24/24, family-journey 24/24 (desktop + 390px), rls-e2e 94/94. Test data removed.
- Unchanged: teacher↔student messaging from the teaching context (communication rules), manual groups for staff.

## 2026-11-07 — B3 data, import templates, login entries (preview)
- Students: C‑Smart number (text, zeros kept, unique per school), login readiness, import conflicts. Vitest csmart.test.ts.
- Guardians: ID/approved mobile normalized, phone change log, masked for non-managers, approve/reject links. guardian-import-e2e 17/17.
- Guardians + relations template via import_guardian_row (dry-run preview, unverified links). family-access-e2e 16/16 (verify/transfer/revoke incl. files).
- Login page: three entries; demo buttons only on review hosts (review-host.test.ts).
- Teachers: national_id column no longer selectable by authenticated; principals use teacher_id_status/teacher_nid_save (conflicts, HR reuse). teacher-id-e2e 9/9; regression idl-e2e 22/22, accounts-e2e 23/23, rls-e2e 94/94. Browser: principal teachers/students/guardians desktop+390px, no console errors.
- Pending: real WhatsApp send on a consenting number; HR-conflict check not exercised by test (hr_employees fixture); other older scripts inserting teachers via user client with select() must list columns.

## 2026-11-07 B3.7 — identity closure (prompt-178)
- C‑Smart: stored as written (leading zeros, dash, letters); one matching key `_csmart_key` (Arabic→Latin digits, no spaces, case-insensitive) for the unique index, guardian import and student sign-in. A number without its dash does not match.
- New permission-tree section `people_identity` (view/edit, branch/org). Base: owner + principal; anyone else (e.g. HR staff) only by grant; deny wins. teacher_id_status/teacher_nid_save and a trigger on teachers.national_id enforce it; teacher import skips IDs for callers without view.
- HR: `hr_id_readiness` lists non-teacher staff with missing ID/phone/account or conflict; ID shown only with HR sensitive or people_identity view.
- Role templates (principal/vice/security) re-aligned with base rules (support, guardian_visits, people_identity) — perm6 check 3 was failing before this batch.
- Evidence: identity-e2e 20/20 (incl. teacher↔HR ID and phone conflicts, refusal keeps link, fix clears conflict); identity-journey 13/13 (owner desktop: add, edit Arabic digits, conflict refusal, Excel import, HR readiness; vice phone unauthorized; vice+view grant phone read-only). Regression: teacher-id 9/9, idl 22/22, guardian-import 17/17, family-access 16/16, accounts 23/23, perm5 20/20, perm6 20/20, perm7 20/20, rls 94/94, Vitest 107/107. Fixture torn down.
- Separate, still open: real WhatsApp delivery test (needs a consenting number); publishing (not published in this batch).

## B3.8 — pre-publish review (Nov 7 2026, staging only)
- Student demo sign-in fixed (Sara's ID was stored with 11 digits). Username/password sign-in removed from the login page (ID entries only); demo buttons kept in review only; invite form kept.
- C‑Smart letter case: the stored number is kept as written. Matching (student sign-in, guardian import) now needs the exact value after only Arabic-digit/space normalisation (`_csmart_exact`). The case-folded key `_csmart_key` is used only to DETECT near-duplicates: a number differing from another only in letter case is refused with an explanation (student save trigger `students_csmart_guard`, guardian import conflict, students import preview, in-file duplicates) until C‑Smart specs are known. Evidence: identity-e2e 23/23 (2, 2b, 3, 3b, 5, 5b), idl-e2e 23/23 (16, 16b), Vitest csmart 13/13.
- Suite failures when run together — causes: (1) idl-e2e check 14 counted every auth user, so users created by parallel suites broke it → now scoped to the run's own account; (2) running 8 suites at once overloads the shared test database and some writes hit the 8 s statement limit of signed-in users (rls-e2e, accounts-e2e 4d) — load, not logic. Usual sequential run: rls 94/94, accounts 23/23, idl 23/23, identity 23/23, teacher-id 9/9, guardian-import 17/17, family-access 16/16, perm6 20/20 (the last six also passed while run in parallel).
- Role templates vs approved matrix: principal support = view/create/assign/status/follow/followers/export (no transfer/settings); principal & vice visits = view/manage/settings/reception; security = reception only; all branch-scoped. View-only holder of guardian_visits reads its branch only and cannot confirm/decline/call/change settings or open another school; removing the grant cuts access at once. Evidence: gv-viewonly-e2e 14/14 (support view-only already covered by support7-e2e 7–13).
- Audit of earlier open items (proven not done): period attendance draft→teacher approval (no tables/RPCs yet); live updates exist only for messages, meetings and visits (not requests, notifications, decisions, pickup at reception); support working hours exist org-wide (days/start/end, SLA in working time, pause while waiting) but no holidays, no branch/department override, no stop-reason.
- Still separate: real WhatsApp delivery (needs a consenting number; simulation results are not counted as delivery); publishing — not published.

## B3.9 — حضور الحصة (prompt-183)
- مسودة لكل حصة في يومها (الكل حاضر) → المعلم يحدد الغائب/المتأخر/بعذر → يعتمد. البديل في يومه هو من يرصد، والمعلم الغائب لا يعدّل.
- التعديل بعد الاعتماد خلال 7 أيام بسبب إلزامي، ويُسجّل من/إلى والمنفّذ والوقت.
- الإدارة (مالك/مدير/وكيل/شؤون الطلاب) ترى حالة كل حصص اليوم؛ ولي الأمر يرى سجل ابنه فقط.
- lesson-att-e2e 26/26؛ رحلة المتصفح: معلم على 390px (رصد، اعتماد، تعديل بسبب، السجل) ومدير على الكمبيوتر — بلا أخطاء. Vitest roles 29/29.

## B3.10 — التحديث الفوري (prompt-184)
- live_signals: إشارة «تغيّر شيء» بلا محتوى للطلبات والقرارات وطلبات الاستلام والإشعارات؛ الشاشات تعيد التحميل بصلاحياتها المعتادة.
- الإشعار لصاحبه فقط؛ إشارات المدرسة لموظفيها والمالك؛ ولي الأمر يتلقى إشارة طلبه فقط؛ مؤسسة أخرى لا شيء.
- live-signals-e2e 11/11؛ Vitest live-signals 4/4؛ المتصفح: عدّاد الجرس وقائمة الإشعارات تحدّثا خلال ثوانٍ دون إعادة تحميل.

## B3.11 — ساعات عمل الدعم (prompt-185)
- إجازات بالاسم والتاريخ لكل الفروع أو لفرع واحد؛ أيامها لا تُحتسب في موعد الرد والحل؛ لا تُكرر الإجازة نفسها.
- ساعات خاصة لفرع أو لقسم داخل فرع؛ التذكرة تتبع قسمها ثم فرعها ثم الساعات العامة.
- «طلب معلومات» (إيقاف المهلة) يتطلب سببًا يظهر في التذكرة ويُسجّل، ويُمسح عند الاستئناف.
- support9-e2e 19/19؛ رجعي: support3 14/14 (أُصلح خطوة إسناد قديمة لفرع آخر صارت تتطلب المالك)، support4 10/10، support2 18/18؛ المتصفح: المالك أضاف ساعات فرع وإجازة، والمدير على الجوال أوقف تذكرة بسبب ظهر فيها.

## B3.12 — القبول الشامل (prompt-186، 7 نوفمبر 2026، النسخة التجريبية فقط)
- تشغيل متتابع على قاعدة الاختبار: rls 94/94، idl 23/23، identity 23/23، teacher-id 9/9، accounts 23/23، family 24/24، family-access 16/16، guardian-import 17/17، classroom-room 29/29، lesson-att 26/26، live-signals 11/11، support9 19/19، support2 18/18، support3 14/14، support4 10/10، gv 45/45، gv-live 8/8، gv-viewonly 14/14، perm6 20/20، perm7 20/20، people 30/30، staff 23/23. Vitest 113/113.
- رحلات المتصفح بحسابات منفصلة (كمبيوتر 1280 وجوال 390): identity-journey 13/13، family-journey 24/24، batch1-journey 13/13، gv-journey 7/7 (خطوة الاستقبال تُتخطى عندما لا يقع الموعد المختار اليوم)، all-dashboards 38/38 (19 لوحة × مقاسان).
- الرحلات القديمة كانت تدخل عبر نموذج البريد/كلمة المرور الذي أزيل في B3.8؛ صارت تدخل باستعادة جلسة حقيقية عبر scripts/lib/session_login.py. أُضيفت انتظارات تحميل في ثلاث رحلات (التوقيت فقط، لا تغيير في التطبيق).
- بيانات الاختبار أزيلت (teardown لكل fixture).
- ما زال منفصلًا: اختبار واتساب الحقيقي (ينتظر رقمًا بموافقة صاحبه)، والنشر — لم يُنشر.


## B4 — Daily attendance by first-period teacher (Nov 8 2026, staging)
- Effective from 2026-11-08 (att_daily_since). Only the section's first-period slot opens; substitute takes over; approval writes attendance_days (source class); gate entry + class absence = in_school_absent; gate entries after approval flagged, never override; teacher edits same day only with reason.
- lesson-att-e2e 31/31 (incl. 19a–19e new). Not yet: guardian child daily view, late arrival/exit events, later-teacher exception report, vice exception path, configurable edit window, browser journeys, B4.8 acceptance items.
- Nov 8 (cont.): edit-window setting, manager exception sheet, late arrival/exit events, later-teacher report, guardian «الحضور» tab (today + 30 days), live refresh topics la/att-day. lesson-att-e2e 39/39, live-signals-e2e 11/11, lesson-att-journey (teacher 390px + principal desktop) passed. Not yet: Excel/PDF match check, guardian tab browser check, B4.8 acceptance items.

## 2026-11-08 — B4.4/B4.7 daily attendance: screen ↔ Excel/PDF match
- Fix: records export labelled class-sheet rows «مراجعة» and left «دخل المدرسة ولم يحضر الفصل» blank; today board had no tile for it. Now one row builder (recordRow) feeds screen and files; attendance_board adds in_school_absent + recorded.
- Evidence: lesson-att-e2e 40/40 (19e2 list = board counts); vitest attendance.test.ts 3/3; browser (vice principal 1280px): 3 screen rows = 3 Excel rows, statuses/sources identical; guardian 390px: own child shows today status incl. «بانتظار تحقق المدرسة», unlinked child refused. att-browser-fixture fixed (teachers via service role) and torn down.

## 2026-11-08 — B4.8 acceptance closure (staging)
- New scripts/b48-fixture.ts + scripts/b48-journey.py: 19/19, separate accounts, phone 390px.
- Sign-in method, recorded per account: student = ID + C-Smart through /auth, fully REAL (wrong number refused). Teacher, second teacher, reception (HR record) and guardian = ID → code → REAL server verify (wrong code refused); only the WhatsApp SEND is SIMULATED (requestIdCode intercepted in the browser, challenge issued by the same service-only _idl_issue with a known code; nothing sent to any phone). No session restore used in this journey.
- Reception: visit confirmed for today → arrival → departure recorded (arrived_at + left_at), reason hidden from reception, guardian sees «مكتملة».
- Phone calendar: invited teacher opens meeting details (place, duration, purpose) and duty details (type, time); non-invited teacher sees own duty but not the meeting.
- Copy fix: staff sign-in entry no longer mentions username/password (removed in B3.8).
- Still open: real WhatsApp delivery (provider accepted / delivered / signed in, each recorded separately) — waits for a consenting number. Test data torn down.

## B5 مجموعات الشعب (Nov 8 2026)
- class-groups-e2e 30/30، comm-e2e 95/95، class-groups-journey 9/9 (كمبيوتر/جوال). أرشفة مجموعات المواد مسجلة في class_group_runs. بيانات الاختبار حُذفت. لم يُنشر.
- واتساب: أكد المالك في 8 نوفمبر 2026 أنه جرّب الدخول برمز واتساب فعليًا ونجح. هذا تأكيد من المالك، ومختلف عن اختبارات idl/b48 التي حاكت الإرسال فقط؛ لم يُسجَّل لدينا رد المزود أو التسليم بأنفسنا.
- B5 قبول ما قبل النشر: class-groups-e2e 32/32، comm-roles-e2e 36/36، comm-e2e 95/95، class-groups-journey 19/19؛ التفاصيل وخطة الانتقال في docs/class-groups-acceptance.md. بيانات cge- حُذفت.

## 2026-11-08 — B6 identity privacy in section groups (preview only, not published)
- Server: conv_messages RPC, _cg_sender_visible RLS on messages/conversation_members/files, storage via _storage_file_ok; conversation_people, class_group_members, search_messages filtered.
- Results: cg-privacy-e2e 24/24, class-groups-e2e 32/32, comm-e2e 95/95, comm-roles-e2e 36/36. Browser journey not yet run.
- Note: a guardian who is also school staff is treated as staff (sees and is shown with real identity).
- Follow-up: cg-privacy-e2e 27/27 (authorized staff manually added sees real senders of new messages, loses access on removal; history before joining stays hidden by visible_from). Browser cg-privacy-journey 10/10: student & guardian on 390px see «ولي أمر»/«طالب» and no peer names in messages or members; teacher & principal on 1280px see real names. Test data removed. Not published.
- B6.2 (preview only, not published): active capacity stored server-side (set_active_context, verified against memberships); dual staff+guardian treated as guardian until staff capacity chosen; reveal needs staff capacity + group membership with staff reason or principal grant; messages.sent_as keeps old guardian-capacity messages masked. Live: topic-only 'msg' signals, refetch on reconnect. Results: cg-privacy-e2e 32/32, cg-live-journey 10/10 (live between accounts, offline→reconnect, access removed while open), cg-switch-journey 6/6 (390 & 1280, guardian→teacher→guardian, no stale cache), cg-privacy-journey 10/10, class-groups 32/32, comm 95/95, comm-roles 36/36, live-signals 11/11. Member count kept as total only. Test data removed.

## 2026-11-08 — Demo buttons on published site + platform owner login
- Demo account buttons now show on preview and published site (user request).
- Platform owner account owner@platform.rikaz.app added via platform_admins insert; own private password (not the shared demo password), entered on the login page under «مالك المنصة». Verified: sign-in reaches «لوحة أدمن المنصة».

## 2026-11-08 — Group owner ID sign-in
- org_owner_identity (RPC-only) + platform_org_save: platform owner edits org name and owner name/ID/mobile; _idl_resolve includes active org owners. Verified via UI save + resolve (test values removed).

## 2026-11-08 — قسم «الفعاليات» (E1–E7)
- evt_* (RPC-only) + شجرة الصلاحيات (3 أقسام) + صفحة /app/events + الرابط العام /join/$token ومتابعة /join/track/$code.
- scripts/evt-e2e.ts: 75/75 (مؤسستان، دورة داخلية وخارجية، أخوان بالجوال نفسه، الضغط المزدوج، تزامن القبول على آخر مقعد، إصداران للنموذج، تفويض وسحب، حضور، موافقات رحلة، حدود المحاولات، الزيارات تعمل).
- متصفح: 6/6 (تسجيل من جوال بلا حساب ومتابعة الحالة، صفحة الدورة والطلب ومحرر النموذج ومعاينة الجوال للمدير على الكمبيوتر، ولي الأمر على الجوال). بيانات الاختبار حُذفت.
- مفتوح: حقل «مرفق» في النماذج ومرفقات الفعالية، وإرسال رسائل للمتقدم الخارجي عبر واتساب/بريد (لا توجد قناة مهيأة؛ يُسجَّل «لا توجد قناة» ويتابع برابط المتابعة).

## 2026-11-08 — Events closure (prompt-200)
| Requirement | Result | Evidence |
|---|---|---|
| Attachment field in registration form (type/size/count/required on server) | Done | evt-closure-e2e 1–12 |
| Upload progress + retry, public form without account | Done | browser journey 390px (upload → submit → tracking shows file) |
| Protected files: signed links + record permissions | Done | evt-closure-e2e 13–18, 27–31 |
| Abandoned upload cleanup | Done | evt-closure-e2e 39–40 |
| Event/course/trip attachments | Done | evt-closure-e2e 27–31 |
| Info request → completion with file via tracking → decision | Done | evt-closure-e2e 19–21 |
| New form version keeps earlier application on its version | Done | evt-closure-e2e 22 |
| Trip: approve one child/decline other, change before deadline, deadline, renewal on material change | Done (server) | evt-closure-e2e 32–37 |
| General event create → publish → attendance | Done (server) | evt-closure-e2e 38 |
| WhatsApp to external applicants | Queue + sender + log ready; blocked on an approved WATI template | evt-closure-e2e 23–26 |
| Multi-account browser journeys, Excel/PDF opening, published-site checks | Not done in this batch | — |

## 2026-11-08 — Events section forms (B8)
- Four fixed section forms in «إعدادات النماذج» (trips, general events, courses, registration requests); draft → publish; auto-applied to new items; versions bound per item/course; explicit previewed update; school customization via evt_forms.customize; audit log.
- Evidence: scripts/evt-forms-e2e.ts 38/38; evt-e2e 75/75; evt-closure-e2e 43/43; perm7-e2e 20/20; browser journey (owner, desktop + 390px) 13/13: publish «وسيلة النقل» → new trip shows it → answer saved and shown in details.
- Open: perm6-e2e check 3 (role templates lack evt_* sections) predates this change.

## 2026-11-08 — WATI قالب الفعاليات
- القالب rikaz_event_update (عربي، Utility) مضبوط في WATI_EVT_TEMPLATE؛ المتغيرات الفعلية name و2 و3 و4.
- رسالة تجريبية واحدة بيانات وهمية إلى رقم وافق عليه المستخدم: قبلها WATI ووصلت وأكد المستخدم صحة القيم.
- التحديثات غير المرسلة التي تجاوزتها حالة أحدث تُعلَّم superseded وتُسجَّل في سجل الطلب.
- متبقٍّ: تحديث طلب تجريبي من داخل النظام.
- اختبار من داخل النظام (EV-2611-B6172B، حُذف بعده): استلام ثم قبول → أُرسلت رسالة القبول فقط (accepted)، الاستلام superseded، إعادة التشغيل لم ترسل شيئًا، تكرار القبول رُفض؛ السجل: notify sent/superseded.

## 2026-11-08 — إدارة الأشخاص P1–P2
- تصنيفات وظيفية للمؤسسة (hr_job_categories) على تعيينات الموارد البشرية؛ لا تمنح دورًا أو صلاحية. الاسم المعروض لكل الفئات بفرادة على مستوى المؤسسة (person_display_names). people1-e2e 28/28؛ فحص متصفح لمالك المجموعة (التصنيفات، معاينة الأسماء) بلا أخطاء.

## 2026-11-08 — إدارة الأشخاص الدفعة 1 (الإغلاق)
- الربط: الاسم المعروض يتوحد فقط بالحساب الموثق نفسه؛ تطابق رقم الهوية دون ربط يوقف الحفظ للمراجعة. people1-e2e 28/28.
- البطاقة والأحداث والملاحظات والوسوم والإجراءات الجماعية وصلاحيات `people`: people2-e2e 48/48.
- إصلاح: قائمة المعلمين كانت لا تقرأ عمود الاسم المعروض (منع وصول) فلا تُحمَّل؛ مُنحت القراءة لهذا العمود فقط.
- المتصفح (people-journey.py): مالك سطح مكتب، مدير فرع ب جوال، مدير فرع أ، عرض فقط، معلم/ولي أمر/طالب جوال — 22/23 ثم فُحص ملف التصدير يدويًا: 30 صفًا، بلا ملاحظات أو وسوم (الفحص الآلي صُحّح).
- الاستيراد: عمود الاسم المعروض (معلمون/طلاب/أولياء أمور) والتصنيف + الاسم المعروض (الموارد البشرية) في القوالب والمعاينة وتقرير النتائج؛ اختبارات الوحدة 28/28؛ لم يُجرَّب رفع ملف في المتصفح.

## 2026-11-08 — الإيقاف الجماعي
- pp_bulk: account_off/on = هذه المدرسة وهذه الصفة فقط؛ org_login_off/on = كل عضويات الشخص في المؤسسة (الإعادة تفتح فقط ما أوقفه هذا الإجراء عبر access_audit). pp_access_preview يعرض الأثر في نافذة التأكيد. my_access_paused يعرض «وصولك موقوف حاليًا». الأدلة: people2-e2e 55/55، people-journey 23/23، people-suspend-journey 7/7.

## 2026-11-08 — مكتب الدعم لدى مالك المنصة + محادثة ولي الأمر
- كل التذاكر لمالك المنصة فقط؛ المدير/مالك المجموعة لا يريان تذاكر غيرهم. support-platform-e2e 10/10.
- المدير يختار ولي الأمر أولًا ثم الابن عند بدء محادثة (تحقق متصفح بحساب مدير تجريبي).

## 2026-11-08 — إغلاق B7
- الاستيراد من الشاشة: طلاب/معلمون/أولياء أمور (accounts-templates-journey 17/17 مع قالب قديم وإعادة استيراد)، موظفون (hr-import-journey 22/22).
- البطاقة الجانبية وتعدد الصفات: people-cards-journey 17/17. المحادثات الجديدة: chat-extras-journey 14/14 (ميكروفون وهمي في المتصفح). زر «إرسال» الرئيسي يرسل التسجيل المعاين أيضًا.

## 2026-11-08 — HR: add employee with new login
- hr-login-e2e 17/17. Browser (demo owner, desktop 1280 + phone 390): form, role list, confirm step, conflict shown for سالم الدوسري (mobile already used by demo teacher); nothing created.

## 2026-11-08 — Permissions: edit existing employee (phase 1)
- Read-only current-access panel, tree statuses (inherited/personal grant/deny/unsaved), follow-role, restore role defaults, filters, expand/collapse, unsaved-change guard, stale-edit check before save. Browser (demo owner, 1280 + 390): no errors; unsaved status + discard prompt shown.

- 2026-11-09 B10 base-role tools: perm area base_tools (bt_schedule/classroom/homework/chat_direct/chat_groups/my_employment), deny-only (no grant, not in templates), gated in hw_staff/hw_teacher, homework write RPCs, start_*_conversation, conv_send_block, hr_my_*, RLS restrictive on timetable_slots/classrooms/classroom_posts; menu hides schedule/classrooms/homework. scripts/base-tools-e2e.ts 22/22; perm7 20/20; comm-e2e 95/95; perm6 19/20 (check 3 pre-existing: events/people base not in templates); homework-e2e blocked pre-existing (teachers select revoked). Browser: owner tree 1280/390, deny draft + preview OK.
- 2026-11-09 B11 contract matching: browser test (real xlsx, 1280+390): matched, missing→يحتاج تحديث, unknown ID, duplicate (Arabic digits), missing status, wrong year blocked, empty rejected, re-upload no change; other schools hash unchanged; test effects reset.
- 2026-11-09 B11b: empty contract cells → «لا يوجد»; manual edit via ct_set (logged ct_manual_log); browser-tested, test effects restored.
- 2026-11-09 B13 admin assistant + central HR director + guardian-account linking + named owner manager: scripts/b13-e2e.ts 38/38; hr-login-e2e 17/17; hr-leave-e2e 54/54; perm7 20/20; attendance-e2e blocked pre-existing (direct teachers insert revoked). Browser: assistant menu/timetable (all sections and teachers)/today board + manual entry; HR director central home and HR files; test data removed.

- B14 (2026-11-09): المسؤول المباشر يُختار لكل صف في معاينة Excel (موظف نشط، حساب المالك، مدير ضمن الدفعة)؛ الخادم يرفض اختيار النفس ومؤسسة أخرى والملف غير النشط والحلقة الإدارية؛ صلاحية التعديل في الموارد البشرية مطلوبة. الإجازة: المسؤول المختار أولًا ثم الموارد. b14-e2e 20/20، b14-journey 19/19.
- 2026-11-09 Fix: «إعداد المستخدمين والصلاحيات» blank screen (UsersBySection read undefined after perm_section_people hit the statement timeout). Cause: perm_catalog layers re-evaluated their parent per reference (exponential, ~3.5s per call); patched with `offset 0` (now ~0.1s, same 49 sections/9 areas). Page now loads section counts per section (perm_section_people(_org,_sections[]), owner-only, ≤12 keys, 3 in parallel) and the user list never waits on them. Browser: demo owner, 49/49 requests 200, counts in 6.4s, no page errors.
- 2026-11-09 ZKTeco ADMS link: bridge (bridge/adms-bridge.mjs) + _hr_att_ingest2, serial binding, PIN mapping, unmatched review, device status (last contact / device contact / last record), key rotation. scripts/adms-e2e.ts 21/21 (real bridge process + simulated device pushes); hr-att-e2e 52/52. Physical device not tested yet.
- 2026-11-09 Maqsam calls in support (B17): calls/follow-ups/reports/settings tabs; keys bound to مجموعة المالكي only (DB mq_link + server constant); real read-only sync pulled 1196 calls (30 days), 5 agents, 1 service number — none mapped yet. maqsam-e2e 39/39, maqsam-journey 10/10 (owner desktop + viewer 390px), support-platform-e2e 10/10. Dialer probe: iframe opens Maqsam sign-in page; employee sign-in inside the frame and microphone inside the frame not tested; voice item open until a real inbound + outbound call from inside Rikaz.

## 2026-11-09 — Internal ticket assignment + in-call tickets
- support-assign-e2e 14/14. Voice continuity during save not tested (needs an authorised test call).
- 2026-11-09 Phone calls inside support only (sidebar group + owner support card); presence (online/last seen, 30 s beat, 90 s timeout, multi-tab, logout ends) in owner members + authorized chats: presence-e2e 19/19, two-account live browser check.
- 2026-11-09 «إضافة موظف» in the approved 8 tabs (personal, ID/docs, job, qualifications, contact, bank/payment, account, review) with fixed lists, frozen licence/intermediary fields, required-field list and employee no./ID duplicate check (hr_employee_dupcheck): hrtabs-journey 29/29, hr-fields/hr-bilingual unit 13/13.
- 2026-11-09 Owner dashboard redesigned to fit one screen (figures strip + 4-column section cards); Hijri/Gregorian calendar for ID/passport/licence dates: doc-date-picker unit 2/2, browser check (hijri 1450-03-15, gregorian 2031-06-20, licence picker frozen until ticked).
- 2026-11-10: vice_principal lost default attendance/gate (_perm_vice_only in _perm_base); attendance.view/record grantable per person. Evidence: vice-att-e2e 11/11.

## 2026-11-10 — ولي الأمر والطالب: عرض فقط
- منع تعديل الاسم/الجوال/البريد مباشرة لحسابات ولي الأمر والطالب (سياسة profiles + _family_only). الإجراءات الخاصة (الصورة، التسليم، الرسائل، الموافقات) مستقلة.
- الدليل: scripts/family-readonly-e2e.ts 30/30، rls-e2e 94/94، family-access-e2e 16/16.

## 2026-11-10 — دليل الكادر التعليمي والإداري
- مدير المدرسة (والمالك داخل الفرع): تبويب «الكادر التعليمي والإداري» من سجلات الموارد البشرية للاطلاع فقط؛ الوكيل وبقية الأدوار يرون «الكادر التعليمي».
- الدليل: staff-dir-e2e 11/11، roles.test 27/27، معاينة المتصفح بحساب المدير التجريبي.

## 2026-11-10 — صلاحيات الكادر وأولياء الأمور والطلاب
- قسمان في القائمة وشجرة الصلاحيات (people_staff / people_family) بعرض وتعديل؛ المدير عرض فقط افتراضيًا، المالك يمنح التعديل. تصدير Excel/PDF.
- الدليل: staff-dir-e2e 18/18، family-readonly 30/30، rls 94/94، family-access 16/16، guardian-import 17/17. perm6 فحص 3 كان يفشل سابقًا بفروق قوالب قديمة.

## Nov 10 2026 — التقويم الموحّد داخل الفعاليات
- أُزيل «تقويمي» من القوائم؛ /app/admin/calendar يحوّل إلى «الفعاليات ← الملخص والتقويم». يجمع التقويم الفعاليات (حسب صلاحيات evt_*) مع تكليفات/قرارات/مناوبات/اجتماعات المستخدم نفسه (adm_calendar)، دون تكرار. الكادر بلا صلاحيات فعاليات يرى تبويب الملخص بعناصره الشخصية فقط؛ ولي الأمر والطالب دون تغيير. تحقق المتصفح: معلم، ممرض، مدير، ولي أمر.

## Nov 10 2026 — تعديل بيانات الطلاب وأولياء الأمور والكادر
- لا يعدّل أحد بيانات الطلاب أو أولياء الأمور أو الكادر غير مالك المجموعة، أو من يمنحه المالك «تعديل» في شجرة الصلاحيات (people_family.edit / people_staff.edit). أُزيل التعديل الافتراضي عن شؤون الطلاب (القاعدة الأساسية + قالب «شؤون الطلاب»)؛ يبقى العرض. الاختبار: staff-dir-e2e 24/24، accounts-e2e 23/23 (يمنح الصلاحية صراحة).

## Nov 10 2026 — تعديل بيانات الطلاب وأولياء الأمور والكادر
- لا يعدّل أحد بيانات الطلاب أو أولياء الأمور أو الكادر غير مالك المجموعة، أو من يمنحه المالك «تعديل» في شجرة الصلاحيات (people_family.edit / people_staff.edit). أُزيل التعديل الافتراضي عن شؤون الطلاب (القاعدة الأساسية + قالب «شؤون الطلاب»)؛ يبقى العرض. الاختبار: staff-dir-e2e 24/24، accounts-e2e 23/23.

## Nov 10 2026 — إنشاء حسابات الدخول
- إنشاء الحسابات يدويًا (حسابات الكادر، إصدار كلمة مرور الطالب، زر «إنشاء حساب دخول») لمالك المجموعة فقط، ويُرفض من الخادم لغيره. إضافة طالب تضيف ولي الأمر (الاسم + الهوية إلزاميان، الجوال اختياري) وتنشئ الحسابين تلقائيًا بالهوية لمن لديه صلاحية تعديل الطلاب. ولي أمر بلا جوال = «بيانات ناقصة» حتى يُضاف الجوال فيُنشأ حسابه وتُرسل رسالة واتساب واحدة (acct_outbox). تحقق المتصفح: المالك أضاف طالبًا بلا جوال لولي الأمر ثم أضاف الجوال (رسالة بانتظار القالب)؛ المدير وشؤون الطلاب رُفضوا من الخادم. accounts-e2e 23/23، people-import 20/20.

## Nov 10 2026 — الفصول الرقمية: الأقسام والعضوية
- داخل الفصل الرقمي أربعة أقسام في الصفحة والقائمة الجانبية: المواد والمعلمون، الطلاب، أولياء الأمور، مجموعة الفصل. المدير/المالك/الوكيل/شؤون الطلاب يرون الأربعة؛ المعلم بلا قائمة أولياء الأمور؛ ولي الأمر والطالب «المواد والمعلمون» فقط، ويحجب الخادم قوائم الطلاب وأولياء الأمور عنهم. ولي الأمر يدخل الفصل تلقائيًا بالعلاقة الموثّقة وتسكين ابنه، ويتبعه عند النقل، ويدخل أكثر من فصل إن تعدد الأبناء. رابط مجموعة الفصل يظهر لأعضائها فقط ولا يضيف أعضاء. classroom-room-e2e 42/42؛ تحقق المتصفح: مدير وولي أمر.

## Nov 10 2026 — قالب «تجهيز حساب ولي الأمر»
- ربط القالب المعتمد rikaz_guardian_account_ready (المتغيرات من WATI: 1 = اسم ولي الأمر، 2 = اسم المدرسة). الإشعار يُرسل مرة واحدة فقط عند إنشاء حساب ولي أمر جديد بجوال صالح؛ ربط أخ أو فرع آخر أو إعادة الاستيراد لا يكرره؛ هوية ولي الأمر نفسها في فرع آخر تستخدم الحساب نفسه. حالة الإشعار ظاهرة في قائمة أولياء الأمور. تحقق: استيراد Excel لأخوين بولي واحد (رسالة واحدة)، إعادة الاستيراد (لا رسالة)، إضافة يدوية بلا جوال ثم إضافة الجوال مرتين (رسالة واحدة)، أخ في فرع آخر (الحساب نفسه، لا رسالة). الصف الوحيد المنتظر قبل اعتماد القالب عُلّم «لم يُرسل».

- Nov 10 2026 10:38 UTC: رسالة تجربة واحدة بقالب rikaz_guardian_account_ready إلى الرقم الذي وافق عليه المستخدم ببيانات وهمية (ولي أمر تجريبي / مدرسة ركاز التجريبية)؛ WATI قبلها (accepted)، والسحب الثاني لم يُعد الإرسال؛ حُذف سجل التجربة.

## Nov 10 2026 — مجموعة الفصل داخل الفصل الافتراضي + تواصل الأسرة والطالب
- مجموعة الفصل تبويب داخل الفصل الافتراضي لكل الحسابات المصرّح لها؛ إنشاء الفصل يجهّز المجموعة أو يعيد استخدام الموجودة؛ الروابط والإشعارات القديمة تُوجَّه للتبويب؛ صفحة «المجموعات» إدارية فقط.
- ولي الأمر والطالب: مراسلة إدارة المدرسة والمرشد الطلابي في مدرسة الابن/الطالب فقط؛ الخادم يرفض بدء أو إرسال أو إرفاق في محادثات المعلم (للقراءة فقط).
- الأدلة: class-room-group-e2e 43/43، comm-e2e 97/97، comm-roles-e2e 36/36، classroom-room-e2e 42/42، class-groups-e2e 32/32، cg-privacy-e2e 32/32، rls-e2e 94/94؛ متصفح: ولي أمر/طالب/معلم يفتحون المجموعة داخل الفصل، ولي أمر آخر مرفوض، نافذتا «محادثة جديدة».

## 2026-11-10 — HR employee file print
- hr_employees gains action `print` (owner always; template «مدير إدارة الموارد البشرية» org scope; others by explicit grant). Evidence: scripts/hr-print-e2e.ts 13/13, src/lib/hr-sheet.test.ts 4/4, perm7-e2e 20/20, staff-dir-e2e 24/24; browser: owner opened file, single preview and bulk preview.

## 2026-11-10 — Final acceptance round (demo group, test data removed after)
- J1 empty section from «الإعداد الأكاديمي» → room + class group visible to principal and owner at once; student added from the new form into it; student signed in with ID + C-Smart, set first password, saw room + group. Guardian joined the group server-side; guardian UI not opened (WhatsApp code to a placeholder number; preview session for this backend cannot be minted).
- J2 «إضافة مقرر» with teacher + two sections + direct approval → both visible to the teacher; legacy teacher–student chat read-only for both sides.
- J3 owner calendar shows events of both branches; clicking opens the right item in its branch; branch filter works.
- J4 print one / two employees → PDF; each employee starts a new page; owner sees national ID, view+print-only user sees masked fields (34 masked, ID shown ••••).
- J5 vice «عرض لوحة اليوم وسجلات الحضور» via the tree (preview → save) → menu + page appear, manual_attendance refused; withdraw → menu and page gone.
- Fixes: _idl_student also opens a new student's waiting account (idl-e2e 26/26, new 19b–19d); attendance page now closed by direct link without a grant (RequireSchool extra uses ATT_GRANTS); «تحديث قائمة الغياب» only for approvers; CrudTable add form pre-fills `defaults` and select fields get ids. accounts-e2e 23/23, vice-att-e2e 11/11.

## Nov 10 2026 — Portal-bound sign-in + student direct entry
- ID sign-in checks the chosen entry server-side (_idl_portal_ok, service-only): guardian entry only for guardian accounts, staff entry only for staff/platform accounts; checked at code send and again at verify. Evidence: demo guardian → guardian ✓ staff ✗; demo principal → staff ✓ guardian ✗; demo student → neither.
- Student ID + C-Smart sign-in completes the first-login step (_idl_student_finish) — no initial-password page; portal opens directly. idl-e2e 26/26, accounts-e2e 23/23.

## Nov 10 2026 — Principal notices
- _perm_base grants notices view/draft/send to principal of that branch. Browser: demo principal sees «الإشعارات» in menu; new-notice form lists only his branch; categories students/guardians/staff/teachers + specific people.

## Nov 10 2026 — School health section
- Role nurse renamed «المرشدة الصحية»; health files, meds schedule, clinic log, guardian tab. scripts/health-e2e.ts 17/17; roles.test 27/27.

## Nov 10 2026 — HR bulk actions & archive
- Transfer/suspend/archive/restore selected employees; children of employee-guardians shown. hr-bulk-e2e 12/12.

## Nov 10 2026 — Customer service officer
- cs_agent template = all support/calls perms (org) + cs_comm.message; health/cs_comm valid in tree. Real HR transfer verified (file + memberships intact). cs-comm-e2e 15/15.

## 2026-11-11 — WhatsApp inbox in support (WATI)
- Read checks: conversations/messages/templates/channels OK; webhooks read 403 (needs webhooks:read or api scope); attachment download OK via documented GET /api/ext/v3/conversations/messages/file/{message_id} (JPEG 58 KB).
- Built wa_* inbox, webhook storage, «واتساب» tab (platform admins). scripts/wa-inbox-e2e.ts 11/11. Live send test pending user (one text + one file to the agreed number).

## Nov 11 2026 — WhatsApp assignment from WATI
- Codes from WATI conversations/query linked by the owner (staff code → login, team code → branch); perms wa_inbox.mine / wa_inbox.branch; unlinked = owner only; server checks on list/messages/media/reply + fresh sync before send. scripts/wa-assign-e2e.ts 17/17 (two branches, real WATI sync, simulated move then real re-sync).

## 2026-11-11 — WhatsApp «تحويل المحادثة»
- scripts/wa-transfer-e2e.ts 25/25. Real WATI transfer on test chat 966570567341 (owner session, from the screen): first attempt failed with WATI 5006 «Assignee Not Found» (lower-cased email) and kept the assignment; after fix, transfer to محمد رفعت ابراهيم confirmed by WATI re-read; then restored to the original WATI bot assignee and verified. Team transfer not exercised live (no team names recorded yet).

- 2026-11-11: transfer of a Solved WATI chat failed with 5007. waTransfer now reopens (status open) and retries once; verified on test chat 966570567341 (solved → 5007 → open → assign 200 → re-read assignee matched), then restored to open + Bot.

- 2026-11-11: WhatsApp «إرسال قالب» + «تشغيل بوت». WATI read-only probe: v3 messageTemplates → 9 (6 sendable after filter; rikaz_login_otp AUTHENTICATION and 2 deleted excluded), v3 chatbots → 7 bots, so both are supported on this account. scripts/wa-actions-e2e.ts 23/23 (two branches, grants, chat access, duplicates, log/audit, service-only internals), src/lib/wa-template.test.ts 6/6. Browser (owner, test chat 966570567341): template list/preview/variables and bot confirmation shown; nothing sent, no bot started (awaiting the user's chosen test).
- 2026-11-11: «تشغيل بوت» failed with WATI 6002 «Start Chatbot Failed» (v3 chatbots/start) for every bot and target format (phone, contact id, channel:phone) on test chat 966570567341. Legacy v1 /{tenant}/api/v1/chatbots/start?whatsappNumber=&chatbotId= returned result:true; WATI logged a start, a block attributed to actor Bot, then an end within 1 s. These events do NOT establish that a step inside the flow caused the block. Test chat unblocked/reopened via v3 status open. waRunBot now uses the v1 route and reports block/end/close events read back from WATI.
- 2026-11-11 — read-only block investigation (prompt-331; no bot starts, messages or status writes): WATI event 6af444d258770675dd49e40e at 10:34:58.861Z identifies flow «اختيار الفرع», trigger_source API; block event 6af444d3b57c168edcb08d9e at 10:34:59.390Z has detailed_event_description {type:8, actor:Bot, status:blocked}, without flow/step/rule/request identity; end event 6af444d3b57c168edcb08da4 at 10:34:59.480Z identifies that flow, trigger_source API. The previous diagnostic scripts/logs show status solved (200) at 10:34:29, status open (200) before the successful legacy start, and status open (200) afterwards, producing unblock event 6af444e6c21639736df18345 at 10:35:18.374Z. No direct block request appears in those scripts/logs; opening by API is itself labelled actor Bot, so that label cannot distinguish automation from API actions. The documented chatbot list returns only id/name/created, not flow nodes or automation-rule provenance: exact block origin remains unverified. Fresh WATI query at 10:44:28.321Z reports status open and session_state open; latest block-state event is unblocked, contact_status valid and allow_broadcast true. No additional unblock needed or performed. Prior claim of a confirmed blocking flow step is withdrawn; inspect WATI flow execution/automation audit before modifying flow settings or any new test.

## 2026-11-11 — WhatsApp bot repeat guard clarity
- Report: «شُغّل بوت على هذه المحادثة قبل أقل من 5 دقائق» when trying Welcome. Cause (wa_actions): «شرح الخدمة» was accepted on the test chat at 13:37 Riyadh; the 5-minute bot guard worked as designed.
- wa_act_caps now returns recent_bot (label, at, until, by); BotDialog shows it and disables confirm until the window passes; wa_act_begin error names the bot, its time and the allowed time. Sync timeout note shown in Arabic.

## 2026-11-11 — Workspace permission tree and student placement (prompt-332)
- Catalog exposes academic setup and its five subsections, courses/assignments, administrative tasks/requests/forms/duties, and results as clearly locked role-bound entries; no unsupported delegation is implied. Published school timetable view stays separately grantable. Base-role tools remain visible in templates but cannot be granted there; existing holders can still receive personal denies.
- people_family.place is independently grantable to a custom role or person. can_place_students enforces active branch, placement denial precedence and compatibility with existing record-edit grants. student_place locks the student and sections and transfers atomically; capacity failure retains the prior active enrollment. UI uses this RPC, separate from student/guardian edit and account creation.
- Found an existing people permission validation gap: catalog exposed people actions but _perm_valid rejected them. Restored validation for card/notes/tags/bulk/export; tags_manage accepts only org scope. No actual staff grants changed.
- Regression staff-dir-e2e exposed a prior _perm_base regression granting student affairs edits by default. Restored owner-only base for people_family edit/place; explicit grants still work. Final staff-dir-e2e 24/24; placement-perm-e2e 21/21; rls-e2e 94/94; targeted Vitest 6/6. Browser: owner role tree locked entries + placement action; vice submits placement and sees saved section with no record-edit control, 390px layout fits.
- SECURITY DEFINER executable warnings on can_place_students/student_place are intentional authenticated helper/RPC boundaries with no anonymous execute and explicit authorization; tests include ungranted, self-grant and cross-branch refusals. Other pre-existing linter warnings were not changed. Test fixtures only; no real students, staff permissions or WATI conversations were modified.

## 2026-11-11 — كل الأقسام الرئيسية والفرعية ظاهرة في شجرة الصلاحيات (prompt-333)
- perm_catalog يضيف قسمًا رئيسيًا «المستخدمون والفروع والصلاحيات» وأقسامًا معلوماتية (الفروع، المستخدمون، الصلاحيات، المناوبات، التواصل، تعاميم البوابة، التدريب، المحاسبة/النقل المؤجلان، الملف الشخصي) مع أقسامها الفرعية وسبب عدم التفويض؛ وأقسامًا فرعية للحضور والبوابة والفصول والوسوم.
- الأقسام المعلوماتية بلا إجراءات فلا تمنح شيئًا؛ تُستبعد من عدّ «إدارة المستخدمين».
- الأدلة: placement-perm-e2e 21/21، perm-tree-rules 2/2، فحص متصفح لقالب دور جديد كمالك (كل الأقسام ظاهرة ومقفلة).

## 2026-11-11 — المناوبات قابلة للتخصيص وتسريع فحص الصلاحيات (prompt-336)
- قسمان جديدان في الشجرة: «جداول المناوبة» (عرض/إدارة) و«إعداد المناوبات» (عرض/تعديل)، الافتراضي كما كان (المدير والوكيل / المدير)؛ أزيل سطرا «المناوبات» و«التواصل والمحادثات» المقفلان (التواصل يُمنح من أقسامه الفعلية).
- كل دوال المناوبات وقوائمها ومنتقي الموظفين تتحقق من الصلاحية المسماة؛ المالك يبقى على ملخص الأعداد.
- سياسات الجدول والمقررات والإعداد الأكاديمي تحسب نطاق المستخدم مرة لكل طلب (_ws_*_schools)؛ عولج انتهاء مهلة قراءة حصص الجدول.
- الأدلة: workspace-perm-e2e 47/47، rls-e2e 94/94، admin2-e2e 45/45، timetable-e2e 31/31، scope-e2e 37/37، admin-e2e 51/51، base-tools 23/23، placement 21/21، perm7 20/20؛ فحص متصفح لموظف بعرض المناوبات فقط + تعديل الإعداد.

## 2026-11-11 — تنظيم شجرة الصلاحيات (prompt-337)
- فحص الكتالوج الفعلي: 14 قسمًا رئيسيًا و86 قسمًا فرعيًا؛ لا مفاتيح مكررة ولا أسماء فرعية مكررة داخل نفس القسم الرئيسي.
- إزالة قائمة التخصيص المكررة من شاشة الموظف، واعتماد شجرة مشتركة واحدة ذات تنقل رئيسي وعدّادات وبحث عام وأقسام فرعية قابلة للطي وإلغاء مؤكد؛ لا تغيير لصلاحيات الحسابات أو قواعد الخدمة.
- الأدلة: 11 اختبارًا ناجحًا للاختيار والإلغاء والتصفية والقواعد؛ فحص معزول للشجرة على الكمبيوتر والجوال دون تجاوز عرض الشاشة. آخر فحص للمعاينة ناجح؛ رحلة الحفظ بحساب فعلي غير متاحة للتحقق في Supabase الخارجي.

## 2026-11-12 — إعادة تنسيق الموارد البشرية (prompt-339)
- استعادة بطاقات الموظفين السابقة بدل الجدول مع الاسم والرقم الوظيفي والوظيفة والفروع وشارات الحالة والحساب وسجل المعلم؛ التحديد مستقل عن فتح الملف.
- الأقسام العلوية أصبحت 14 بطاقة تنقل منفصلة بأيقونات وحالة نشطة؛ لا تعديل للبيانات أو صلاحيات الوصول.
- اختبارات فتح الملف والتحديد وحقول الموظف والطباعة: 13/13. التحقق داخل الحساب الفعلي محجوب لعدم توفر جلسة Supabase الخارجية.
- فحص متصفح معزول: 14 بطاقة قسم، فتح الملف والتحديد المستقل ناجحان، ولا تجاوز أفقي عند 1677px و390px؛ لا أخطاء تشغيل، وآخر فحص للمعاينة ناجح. ليس تحققًا من الدخول الفعلي.

## 2026-11-12 — ADMS Bridge contract v1, Rikaz side (prompt-341)
- Receiver /api/integrations/adms/v1/events (off: 503 intake_disabled), signed sync client + admsSyncNow, linking/PIN screen, SQL in supabase/pending/adms_v1.sql (NOT applied).
- Evidence: vitest src/lib/adms 12/12; scripts/adms-v1-isolated.ts 53/53 on throwaway local Postgres incl. 5 joint checks with the real bridge 2.0.0 Store/Worker/read API. Preview: POST 503, GET 405. No production DB or bridge calls.
## Stage 2 branch preservation and compatibility review — 2026-11-13

Prepared an independent branch from main 9f85725db0b7b2ace8bd8174d975168dfc1e5fa2 with six application hardening files, focused tests, VPS runtime/reference templates and documentation. Earlier migrations and operational credentials are excluded. All 193 tests (36 files), Node production build/read-only network-none smoke, and Lovable sandbox Cloudflare build passed. The Lovable wrapper ignored a conflicting VPS preset. Existing 14 service identities/configurations and protected configuration hashes stayed unchanged. No merge, deployment, SQL, provider activation or database reconnection occurred. Scope, limits and queue-flush behavior: docs/vps-stage2-review.md.

## Scoped delivery and provider acceptance — 2026-11-13

Added service-only scoped account/event claims, independent database message namespaces, historical queue cutoff, an authenticated per-application decision flush, and a capability-protected organization worker. Matched the three existing WATI templates. Isolated acceptance passed for one account message, one event receipt, ID OTP and single-use verification, in-scope meeting token, and Sanad response; three callback/worker acceptance checks passed separately. User confirmed OTP receipt and actual Agora browser join/leave; no microphone/camera capture was requested. No cloud settings, existing job schedules, deployed runtime or production message queues were changed. The separately authorized real VPS group/bootstrap used the current data model and is excluded from repository artifacts. See docs/vps-integrations-review.md for release prerequisites and limits.

## Auth hook compatibility before deployment — 2026-11-13

The pinned production GoTrue image rejected the reference HTTP URI using the ordinary app service name. Added a dedicated internal Auth/app network with the supported local hostname, phone enabled and SMS auto-confirm disabled. A fresh isolated database, synthetic user and signed hook stub passed native POST /otp (HTTP 200), including signature and OTP presence checks; no production rows or provider calls. Temporary QA containers/network were removed. This correction changes runtime references only; production services, cloud settings and jobs remain unchanged pending coordinated deployment.

## Release pipeline preparation — 2026-11-14

Added isolated CI and a manually selected, exact-SHA release workflow around the existing Node/Compose installation. Frozen 466 common migration files and independently approved cloud/VPS ledger representations; archived the single existing VPS privilege exception and five previously approved historical replay inputs without changing original migrations. Added schema/ACL drift checks, transactional per-file ledger writes, concurrent/repeated-run guards, private backup and isolated restore verification, application health/compatibility rollback boundaries, and delivery cutoff preservation. Production-vps approval environment, a disabled root-owned coordinator and a dedicated forced-command SSH account/secret are prepared; readiness and execution remain false. Three actual SSH checks rejected arbitrary commands, forwarding and deployment while disabled. No application release, live migration, MCP permission change, message replay or Lovable instruction was executed. MCP reduction remains a separately reviewed proposal. Test evidence and activation limitations are recorded in infrastructure/vps-app/release/README.ar.md and the PR checks.

## VPS integration completion preparation — 2026-11-14

Reused existing WhatsApp, Maqsam, attendance and WordPress sections. Added current-only WATI ingest/history boundary, preserved environment-scoped OTP delivery, per-device new-only raw ADMS delivery through a restricted local socket, shared registry sync, raw receipt paging, Maqsam new-only sync and existing-registry number setup, and authorized direct Gemini speech for VPS. Production-only migrations are independently scoped; the 466 cloud migration files are unchanged. Linux: 233 unit tests, TypeScript, Node/runtime and Cloudflare build pass; bridge 54, joint ADMS 57 and WordPress 14 isolated acceptance cases pass. VPS schema replay 471 and current-only SQL acceptance pass with fixture rollback. Actual Maqsam GET agents 200 (five), actual neutral Gemini WAV generation succeeds; no messages/calls or device activation. Current production jobs were separately enabled after verified backup/isolated restore, empty-business-data checks and no-op cleanup; Vault values unchanged. Code/three migrations and runtime integration configuration are not yet deployed. User confirmed removing inbound events from Lovable webhook only; SMTP deferred pending mailbox. Full checklist and limits: docs/integrations/vps-completion-20261114.md.

## Private runtime-driver correction — 2026-11-14

The first production attempt stopped in isolated validation before any migration or application switch: the root-owned source file (0600) could not be read through a bind mount by the unprivileged runtime. Feed the smoke driver over stdin instead; keep network=none, read-only filesystem and synthetic runtime credentials. Distinguish an isolated CI public target from the approved compiled VPS public URL, while refusing the cloud test target in a production build. Keep replay progress in a private log so SSH stdout is one final JSON receipt. Application functions, SQL files, cloud settings, credentials and permissions are unchanged by this correction.

## Other guardian request — 2026-11-15
## Collaboration owner sections — 2026-11-15
Added a dedicated owner-portal card and sidebar subsection links with persisted tab selection, platform menu entry and explicit group/branch selector. New test-only migration 20261115110518_96faddb1-3d40-4bc1-9cfa-1042594d93ae.sql fixes platform-owner access via matching active server context, joins only the caller to the existing community and lists both subsections in read-only permission metadata. No accounts/business memberships/messages/VPS/publishing. Targeted role and isolated SQL tests cover both owner menus, organization isolation and inactive-branch rejection. Authenticated end-to-end acceptance remains unavailable; prior 1167 linter findings unchanged, no new findings.

Added «أخرى» to the shared creation/filter/detail/export kind catalog. New test-only migration `20261115110158_9ae245e2-25c2-4c4e-a467-2e977e239516.sql` extends the existing guard without changing prior migrations, records, permissions or downstream actions. Isolated PostgreSQL tests cover free-text preservation, school scope, admissions visibility, unrelated-child rejection and invalid details/types alongside the original request regression suite. Actual authenticated UI acceptance remains unavailable for the external Supabase session. The React hook already imports React and was not changed; no observed TS2686 failure. The migration introduced no linter findings; 1167 findings predate it. No production/VPS changes, accounts, messages or publishing.

- 15 Nov 2026 — إصلاح «التعاون» لمالك المجموعة: `_co_ok` كان يشترط تطابق فرع السياق مع عضوية المالك (الفرع فارغ في العضوية)، فرُفض المالك عند فتح أي فرع. ترحيلة جديدة تسمح لعضوية المالك على مستوى المجموعة بأي فرع نشط من المؤسسة نفسها فقط؛ تحقق: محاكاة الشرط على سياق المالك الفعلي في قاعدة الاختبار = مسموح. لم يُختبر من الواجهة بجلسة فعلية.

## 15 Nov 2026 — Grade presets: single stage field
- Removed the duplicate «مرحلة الصف الجاهز» selector; ready grades are one list grouped by stage and fill the form's own stage field. Test: academic-preset-picker (2 passed).

## 15 Nov 2026 — Grades follow chosen stage
## 15 Nov 2026 — Vice placement and subject form (prompt-382)
- New migration 20261115161433_c26b2eea-58d1-48fc-adaf-419758e75352.sql adds default vice placement to the existing permission resolver; explicit deny and school/org membership checks remain. Teacher/student editing is unchanged.
- Subject creation now uses one stage → grade → subject form; changing a parent clears the child, only matching subject options appear, and selectors remain transient. Grades list gains a stage filter; section stage options use sort_order.
- 24 signed-in placement permission checks and 22 Vitest checks passed. Browser with synthetic owner/vice accounts: placement saved and read back, teacher row and print control visible, KG1 excludes physics, الحلقة saved and read back. Preview build OK. Printing/export file output was not exercised.
- General rls-e2e attempted but stopped on obsolete grade fixture (أول متوسط); not counted as passed. Initial failed synthetic runs left cleanup blocked by owner-only academic guards; no real accounts were modified. New browser fixture teardown uses its recorded owner session for academic deletion before TestRun.purgeOrg. 1167 prior security findings unchanged; no new migration findings, production, messages or publishing.

- Add-grade form: choose «المرحلة», then «الصف» lists only that stage's approved grades; removed the separate ready-grade box. New migration: _academic_stage_key makes «المرحلة X» = «X» in _academic_grade_guard. Test: grade-name-select.

## 15 Nov 2026 — Navigation organization (prompt-383)
- Split the long workspace list into academic, school administration, care/activities and resources/services groups. Groups and page subsections can collapse; navigating into them opens the active branch. Single-entry categories show one page label instead of duplicate headings; long page names wrap.
- Existing role/delegation filtering, owner sections, people access, destinations and server permissions are unchanged. No SQL, accounts, messages, production or publish changes. React is already explicitly imported by use-mobile; no hook modification is required.
- Added behavioral tests for grouping preservation across all roles and expansion/navigation behavior. Authenticated acceptance is not claimed without a usable external Supabase session.
- Verification: 48 targeted Vitest tests passed; preview build OK. Desktop/mobile browser reached /auth, no runtime errors; this is not authenticated sidebar acceptance. Root AGENTS.md rule save was refused by its size budget; existing rules were not shortened.

## prompt-388 (Nov 15 2026)
- Reordered shared navigation into home, students/admissions, education, student affairs, activities, school administration, communication/collaboration, reports and settings; extra authorised workspaces remain visible.
- Account menu contains profile and authorised own employment, including the owner's central screen. Labels and activity tab order updated without changing URLs, records or permissions. Student placement stays in the existing student bulk actions; activity registration stays inside each activity.
- 55 targeted checks passed for all 14 role menus, independent family access, collapsible sections and notification mapping. Signed-in acceptance unavailable: external unmanaged Supabase has no sandbox session. No migrations, sends or publication.

## prompt-385 (Nov 15 2026)
- Migrations: owner checks in is_course_teacher, is_teacher_of_student, _gb_teacher, _health_calendar_ok, adm_can_read_meeting via service-only _owner_of_school; linter warning closed by revoking it from signed-in users.
- Evidence: rolled-back check as a real org owner (no writes): own course/student true, other group's course/student false.
- UI: bottom-left notification pop-up (click opens section, marks read); red per-section unread counters cleared on opening the section. 156 vitest passed, typecheck clean.
- Not verified: signed-in browser run (external Supabase, no session).

## prompt-389 — menu tidy + report builder (2026-11-15)
- Sidebar: single-entry groups with the same name (الأنشطة والفعاليات) and «الرئيسية» render their links directly; main group headings larger/bold. Presentation only.
- Admissions sub-menu/tabs: «الطلاب الحاليون» removed (students stay under their own page); remaining: طلبات القبول، طلبات ولي الأمر، الإعدادات والربط.
- New /app/reports «منشئ التقارير» (nav key reports: owner, principal, vice, student affairs): report type + from/to period + summary/detail, PDF/Excel/print via src/lib/export.ts. Reads only through the RLS client, so each user sees only permitted rows. Test: src/test/report-builder.test.ts.

## 2026-11-15 — Report builder: more report types (prompt-390)
- Report types are grouped by section (الطلاب، الحضور والغياب، المعلمون والجدول، الشؤون التعليمية، التواصل، إدارة المدرسة، الموارد والخدمات).
- New: إشغال الشعب، المفوّضون بالاستلام، طلبات أولياء الأمور، طلبات القبول (ad_list)، تصحيح الحضور، الاستئذان والاستلام، حركة البوابة، غياب المعلمين، حصص الانتظار، إسناد المواد، الزيارات الصفية (cv_list)، تسليمات الواجبات، منشورات الفصول، التعاميم، التكليفات والطلبات الإدارية (adm_*_list)، صيانة المدارس/الباصات (mt_list)، المشتريات والعهد (pc_request_list)، تذاكر الدعم (support_list).
- Protected sections are read only through their own list RPCs, so each person sees only what that section already allows; a refusal shows «لا تملك صلاحية عرض بيانات هذا القسم». No new SQL.
- Evidence: typecheck clean; report-builder tests 3/3; all direct selects validated against the test DB. Not covered yet: health, HR.

## prompt-391 — educational care, menu and examinations (2026-11-16)
- Test database only: edu_* confidential guidance/referrals, gifted care, student/teacher remedial plans, supervision visits; append-only follow-ups, numbered goals, revision-based guardian acknowledgement of explicitly shared student plans only.
- Four shared care pages added; main school administration precedes student/admissions, sidebar leaves no longer add another collapsible layer; admissions/collaboration choose their leaf by URL, not duplicate page tabs. Materials presentation renamed المقررات; staff directory has selection and scoped connection/last-seen status.
- Shared homework/test lists split by kind. Exam draft authoring supports single/multiple choice, true/false, short/essay/fill/matching/numeric/order prompts; non-choice answers require teacher marking. Printable branded exam and student QR bubble sheet. Only generated single-choice/truefalse sheets up to 35 questions are optically read. Four fiducials and QR verify identity; ambiguous marks are reviewed manually before existing paper/grade RPCs. No external image service or automatic grade submission.
- Database privileges: exam_papers has no authenticated direct privileges; exam_get uses can_read_homework and removes correct/answer for non-teachers. edu/exam public endpoints are invoker wrappers over scoped private implementations. New linter warnings closed; 1167 prior findings untouched.
- Automated checks cover navigation/roles, goal progress, scoring, roster binding and synthetic image marks. Browser access check returned /auth without runtime errors; authenticated save/readback and real phone camera accuracy remain unverified (external unmanaged Supabase session unavailable). No real accounts/messages, production/VPS, secret edits or publishing.

- 2026-11-16 prompt-392: edu_* and exam_papers direct writes and anon reads revoked (all writes via edu_*/exam RPCs); subject labels renamed to «المقررات» across screens (library «مادة» = learning material kept); vitest 365 passed. Not verified with a signed-in account: plan/ack journeys, role permissions in browser, phone-camera grading.

- 2026-11-16 prompt-393: owner full bt_homework (homework+tests) via _perm_base owner shortcut; edu_records gained priority/due_date/area/actions/level/rating with server option lists (private.edu_options), filtered edu_find + edu_stats (RLS-scoped via _edu_read); education desks now have dashboard/filters/records table/export/print; attendance renamed «الحضور والمواظبة»; owner menu: central dashboard, school dashboard, schools first; visits tabs redesigned. vitest passed; signed-in browser journeys not verified.

- 2026-11-16 prompt-401 stage 1: edu_records.plan (diagnosis + goal details); plan statuses draft/ready/active/review/closed validated by _edu_validate + private.edu_plan_check (drafts never shared, no return to draft, closed needs outcome, closed locked); edu_pool returns C-Smart/stage/grade/section with number search; edu_stats open count includes new statuses. Evidence: scripts/plan-e2e.ts 25/25, scripts/plan-journey.py 13/13 (desktop + 390px), vitest education-model 13/13. Teardown leaves an empty synthetic org (academic_years guard), as with earlier fixtures.

- 2026-11-16 prompt-401 stages 2–6: sessions/measures/activity-vs-mastery marks with documented undo (edu_sessions, edu_measures, edu_mark); private evidence files and links (edu_evidence, can_read_file 'edu_evidence', signed URLs); guardian share choices + home notes (_edu_guardian_row); supervisor teacher-plan form with visit link and teacher self-notes (edu_tplan_check, edu_self_note, edu_visits); plan dashboard tabs/filters/cards (edu_match tab/stage/grade/section/course/teacher, _edu_row_extra, edu_plan_filters) + single-plan report and follow-up sheet. Evidence: scripts/plan-e2e.ts 101/101, plan-journey.py 20/20, plan-guardian-journey.py 4/4, plan-teacher-journey.py 7/7, plan-board-journey.py 12/12, vitest education-model 22/22. Not verified: offline use, two-browser concurrent edit, real phone camera; OCR not built.
- 2026-11-16 prompt-403: offline notice in plan forms + Arabic messages for lost connection and stale revision (arabicError); plan-conflict-journey.py 6/6 (two browsers, offline save, recovery), vitest 24/24.
- 2026-11-16 prompt-406 stage 1 (student guidance): referral statuses draft/sent/triage/accepted/needs_info/closed, REF/CASE numbers, private._edu_ref_check (teacher draft/send only, counselor fields protected), edu_ref_act (triage/accept/needs_info/close/reopen/tips/open_case, no auto case), private._edu_ref_limited teacher view (no case link/event), edu_guidance_me/edu_guidance_board, notifications without names/categories. Owner keeps full access (user decision). UI: src/components/guidance/ (hub, board, referral wizard/list/page). Tests: guidance-e2e 46/46, guidance-journey 11/11, vitest guidance-model 5/5; plan-e2e 101/101 still passes. Test DB only; not published. References: docs/guidance-references.md.
- 2026-11-16 prompt-406 stage 2: case statuses draft/open/following/closed, private.edu_case_check (need+assessment+goals with actions/owner/due/indicator; reports need source+date; close needs outcome+reason; reopen needs reason), referral-opened cases start as draft; UI guidance/cases.tsx (5-step wizard, 8-tab case page). guidance-e2e 60/60, guidance-case-journey 13/13, vitest case-model 6/6.
- 2026-11-16 prompt-407 stage 3 (student guidance): edu_sessions gains status planned/done/missed/cancelled, mode individual/group (group_id, one row per case), topic/time/place/next_step/reason; recorded rows immutable (trigger); plan helpers count only done sessions. RPCs edu_case_session_save/record, edu_case_follow (progress per goal; achieved needs ≥15-char evidence; sessions never mark goals), edu_guidance_agenda (counselor only), edu_case_attach (case: counselor; referral: its teacher before triage decision; images/PDF, private storage, signed URLs), edu_case_share/withdraw + edu_family_guidance/_read (guardian sees summary text only; neutral in-app notice; reads listed for counselor). Evidence: guidance-e2e 107/107, guidance-run-journey.py 37/37 (desk+phone, counselor+guardian), guidance-journey 11/11, guidance-case-journey 13/13, plan-e2e 101/101, vitest 17/17. Note: plan-e2e and guidance-e2e teardowns both purge rpx- users, which explained the earlier unverified stage-1 rerun.
- 2026-11-16 prompt-408 stage 4 (student guidance): edu_programs + edu_program_events (edu_prog_save/act/list; start/complete need start date reached; complete needs outcome ≥10 + participants; cancel/reopen need reason; stale rev refused), edu_guidance_report (counselor, ≤1 year) vs edu_guidance_stats (principal/vice via _edu_stats_ok; small cells hidden), edu_guidance_export_log (export permission, rows/format only), edu_access_log (case opens logged in edu_detail, 10-min dedupe) + edu_access_view. UI: programs.tsx, reports.tsx, plans.tsx, case access log; principal sees only programs+reports. Evidence: guidance-e2e 140/140, guidance-reports-journey.py 27/27 (counselor+principal, desk+phone, Excel download), earlier journeys 11+13+37, plan-e2e 101/101, vitest 23/23. Fixed: participant-count prompt was blocked by the 3-character required rule.
- 2026-11-16 prompt-409 stage 5 (student guidance acceptance): hub tab + open case/referral moved into the URL (?tab=&id=; guidance/search.ts, child page ?tab=guidance); edu_ref_act and edu_case_share notifications now link to the exact referral / child follow-up tab; denied and missing ids get the same neutral refusal (42501); one OfflineNote at hub level for every guidance form; stale-rev conflicts verified with two simultaneous edits. Evidence: guidance-e2e 147/147, guidance-accept-journey.py 33/33 (counselor, two teachers, guardian, owner; desk+phone), guidance-journey 11/11 (updated: reload keeps the open referral), guidance-case-journey 13/13, guidance-run-journey 37/37, guidance-reports-journey 27/27, vitest 22/22. Observed twice in 6 runs: a record took over 20 s to open on the test database, not reproduced afterwards (unexplained).

- 2026-11-16 رعاية الموهوبين م1 (الترشيحات): scripts/gifted-e2e.ts 24/24، src/test/gifted-model.test.ts 6/6. الواجهة غير مجرَّبة بالمتصفح.
- 2026-11-16 رعاية الموهوبين م2 (ملف الطالب والخطط): scripts/gifted-e2e.ts 48/48، gifted-model 12/12. الواجهة غير مجرَّبة بالمتصفح.
- 2026-11-16 رعاية الموهوبين م3 (البرامج والمشاركات): scripts/gifted-e2e.ts 74/74، gifted-model 16/16. الواجهة غير مجرَّبة بالمتصفح.
- 2026-11-16 رعاية الموهوبين م4 (الأعمال والإنجازات والشواهد): scripts/gifted-e2e.ts 96/96، gifted-model 17/17. الواجهة والكاميرا غير مجرَّبتين.
- 2026-11-16 رعاية الموهوبين المرحلة 5: عرض الطالب/ولي الأمر (gt_family)، مشاركات الأسرة بمراجعة المنسق، لوحة عمل بمؤشرات جديدة، تقارير بتعريفات وتصدير PDF/Excel/طباعة مسجّل. أدلة: gifted-e2e 125/125، gifted-model 26/26، gifted-family-journey 40/40 (سطح مكتب + جوال).
- 2026-11-16 الإشراف التربوي المرحلة 2 (الأساس المشترك): ترحيلتان جديدتان (sv_assignments، sv_delegations، sv_forms، sv_records، sv_record_versions، sv_events + 17 تعريفًا منشورًا إ1). scripts/supervision-e2e.ts 80/80، src/test/supervision-model.test.ts 11/11، scripts/supervision-journey.py 21/21 (مشرف، معلم على الجوال 390px، مدير، مالك، مدير فرع آخر). المرفقات غير ضمن هذه المرحلة. VPS لم يُلمس.

## Supervision stage 2 closure (2026-11-16)
- Final commit with all stage-2 files: f662b373 (migrations 20261116204251, 20261116204412 landed in 55e40a19, included). Branch main = origin/main (Lovable storage remote).
- Local release checks on f662b373: release unittest 63 OK (8 skipped: need docker/DB); manifest 23ca7e62…; cloud/VPS schema replay, Dockerfile.verify, VPS build NOT run here (no docker) — needs GitHub Actions «فحص إصدار ركاز» on main.
- Gap: base 17 forms are seeded published and directly usable via _sv_form_for fallback; owner adoption before use is not enforced yet (proposed fix pending approval).
- Leftover synthetic orgs (test DB, 0 memberships, no teachers/students/courses/sv_* rows): 08c69bf0-b6bc-40e6-9e42-efd3a505e14c (schools c34877e7…, 26456b34…), 36e2db77-a959-441e-a63b-f1305314fd8d (schools d4cbe8d4…, 97882bf1…); each holds 2 academic_years rows. Not deleted.
- Stage 3 scope includes private attachments (upload/preview/download permissions, linked to record).

### Stage 2 closure — template adoption fix (2026-11-16, test DB)
- New migration: sv_forms.adopted_by/adopted_at, sv_form_adopt, _sv_form_for without base fallback, sv_form_list flags (is_template/usable/can_adopt). Old migrations and existing records untouched.
- supervision-e2e 91/91 (adds: base unusable before adoption, principal cannot adopt, adopt twice refused, adopted copy fixed with adopter/date). vitest supervision-model 11/11.
- Browser journey (with new owner template/adopt checks): NOT VERIFIED — test Auth returned 504 on password sign-in and admin listUsers; same cause left svx- data from the --keep run un-torn-down (run --teardown when Auth recovers).
- Branch suspension of the 4 leftover branches NOT done: org_school_set_active needs an owner/platform-admin session (owners deleted) and refuses suspending the last active branch of an org, so 2 of 4 cannot be suspended by the approved path; no bypass used.
- platform_overview counts all organizations and active schools, so the 2 leftover orgs (+4 active branches) still inflate platform-owner statistics; suspension would not remove the org count.

## 2026-11-17 — Test DB cleanup (Disk IO exhaustion)
- Test project moved to Micro compute (Pro plan). Removed 113 synthetic orgs (_purge_test_org) and 523 synthetic auth users in batches of 25 with protected-set re-check per batch; 0 failures.
- Kept: مجموعة المالكي التعليمية (4 branches, 476 memberships), مجموعة ركاز التجريبية + 20 demo accounts, platform owner, gmail account. Before/after counts identical; 0 orphan memberships/logins.
- Left: one ADMS test org (adms_events append-only by design).

## 2026-11-17 — Supervision stage 2 closure (browser)
- supervision-e2e 91/91; supervision-journey2.py 31/31 (owner adopts template in UI with adopter+date, no repeat; principal/supervisor/teacher no adopt; chooser lists adopted org forms only; submit → request info → resubmit → teacher ack+comment (phone) → principal approves; principal cannot approve own minutes; other-branch principal refused on phone; assignment end → supervisor refused, confirmed via sv_rec_get).
- Synthetic data kept (not cleaned): مؤسسة إشراف 1794870995767 (2 branches, 9 pooled accounts), مؤسسة أخرى 1794870995767, اختبار ADMS المحلي.
- 2026-11-17 stage 3: partial implementation and acceptance evidence in docs/supervision-stage3-status.md. 16 isolated tests, sequential real RPC cycles, five-role desktop/mobile views, UI draft/reflection saves, private-image denial and exact assignment end checks. No closure: full browser lifecycle, reports, timetable conflict completeness, handover and real camera remain unverified/incomplete. Six existing synthetic logins reused in one new fixture; no cleanup or protected Malki writes.

## 2026-11-17 — prompt-445: إغلاق بنود المرحلة الثالثة الداخلية وبناء المرحلة الرابعة
- الثالثة: تسليم لمشرفة ثانية بإسناد مطابق، حالات الأثر من الواجهة، إعادة جدولة متزامنة، مطابقة صفوف PDF وتصدير المشرف — منفذة ومختبرة (docs/supervision-stage3-status.md). ترحيلة 20261117070835.
- الرابعة: ترحيلتان 20261117071849 و20261117072535؛ فحوص خادمية 36+22+9+9+10، رحلات متصفح (مشرف/مدير/معلم، جوال 390)، Vitest 39. التفاصيل والمتبقي في docs/supervision-stage4-report.md. لا نشر ولا تنظيف ولا مساس بالمالكي أو الإنتاج.
- 2026-11-17 Stage-4 PD reports: Riyadh dates, scoped status filter, honest filter lines; Excel/print rows match records for owner/supervisor/teacher (/tmp/browser/sv449/reports.py, all PASS).
- 2026-11-17 Stage 5 batch 1 learning outcomes (sv5_*): measures, Excel import preview/confirm, analysis, mastery, comparison; lo.py all PASS, browser loui.py OK. Report docs/supervision-stage5-report.md.
- 2026-11-17 Stage 5 batch 2 improvement actions (sv5_act_*): from result snapshot, principal review without self-approval, execution separate from impact, links by reference; act.py all PASS, browser actui OK. Details docs/supervision-stage5-report.md.
- 2026-11-17 Stage 5 batch 3 resources/bulletins (sv5_res_*): versioned draft→review→publish, file references, library shelf; res.py 34 PASS, browser resui OK. Test-DB incident: file policies briefly pointed to renamed can_read_file; recreated and verified.
- 2026-11-17 Stage 5 batch 4 professional portfolio (sv5_pf_*): teacher proposes approved/verified own work by reference, in-scope verifier, immutable once verified; pf.py 28 PASS, pfui.py OK.
- 2026-11-17 Stage 5 batch 5 dashboard (sv5_dash): scoped indicators with definition/denominator/period/last update and drill-down; no_data vs zero vs not measured; no edu cases; dash.py 16 PASS, dashui.py OK.

## 2026-11-17 — مكتبة نماذج الإشراف (الدفعة 1)
- قوالب إ2 لزيارة الدعم الصفي وخطة التطوير الفردية وتقييم البرنامج؛ تحقق خادمي للمواصفة؛ الشاهد لكل بند؛ حذف البنود الداخلية من نسخة المعلم في الخادم؛ مكتبة بفلاتر ومقارنة إصدارات ومحرر وطباعة A4.
- الأدلة: /tmp/browser/sv460 (forms 26، priv 3، pilots 5، formsui)، supervision-forms.test.ts (7)، الحزمة الكاملة 549 ناجحًا. المتبقي: محتوى 14 نموذجًا (الدفعة 2).

## 2026-11-17 — مكتبة نماذج الإشراف (الدفعة 2)
- قوالب إ2 للنماذج الثلاثة عشر الباقية (اطلاع المعلم مضمَّن دون تغيير): أمثلة، حقول مشروطة، مراجع موثّقة بحدودها، ملاحظات داخلية في مراجعة العمل، فصل الإنجاز/الشاهد/الأثر والتعلم/التطبيق/الأثر؛ كل مفتاح وخيار قديم محفوظ؛ الإصدار 1 مؤرشف ونسخ المؤسسات دون تغيير.
- الأدلة: /tmp/browser/sv461 (batch2 6 فحوص مجمّعة، ui2). إصلاح: شرط الظهور يعرض اسم الحقل من أي قسم، ومرحلة «اعتماد المدير» لا تظهر للنماذج بلا اعتماد.

## 2026-11-17 — الخريطة المدرسية + نقل الإشراف التربوي
- الإشراف التربوي نُقل إلى «الشؤون التعليمية»؛ «الزيارات الإشرافية» القديم (edu kind supervision، 0 سجلات، 0 صلاحيات) أُزيل من القائمة وشجرة الصلاحيات، ورابطه يحوّل إلى /app/supervision.
- fm_buildings/fm_rooms + fm_* RPCs بصلاحية org_docs لكل فرع؛ صورة المبنى عبر مسار ملفات الوثائق؛ المسؤول من people_pick facility_resp.
- الأدلة: /tmp/browser/fm (fm_api 13 فحصًا، fm_ui رحلة المالك: الخريطة، رفع الصورة، تفاصيل المختبر، إضافة غرفة، تحويل الرابط القديم؛ المعلم ممنوع). اختبارات: src/test/school-map-model.test.ts (4)، navigation-groups (+1).

## 2026-11-17 — المتعهدون: شراكات مجتمعية
- org_contractors.community_partner (od_save_contractor/od_list)؛ شارة «موثوق» في البطاقة؛ نموذج إدخال بأقسام وتبويبات علوية جديدة. الدليل: /tmp/browser/fm/od.py (رفض الحفظ الفارغ، إضافة متعهد بالعلامة وظهور الشارة).

## 2026-11-17 — prompt-465: حذف قسم صورة المبنى
- أزيل عرض صورة المبنى ورفعها من الخريطة المدرسية، دون حذف الملفات المحفوظة أو تغيير بيانات المباني والغرف والصلاحيات.
- منفّذ ومختبَر: 5 اختبارات قواعد الخريطة؛ رحلة قراءة بحساب المالك الاصطناعي تثبت غياب الصورة وأداة الرفع وبقاء إضافة الغرفة وتعديل بيانات المبنى. الدليل: /tmp/browser/fm465/check_map.py وmap.png؛ build OK.

## 2026-11-17 — Mobile login overlay, review only

- Source `rikazschool-debug/rikaz@4151a6900767244bed0241b7ef5e45de3e1d8274`; integrated against the current running web revision `e0d66d18aaad9c8acb7aec77666f0598b7bf9e30` in a separate review branch.
- Extracted current handler bodies/helpers and preserved current web validators; shared service retains delivery namespace, registration, portal gates, existing-account issuance and unknown-send handling. Added bounded HTTP routes and isolated HTTP/service/web regression tests, plus compiled runtime rejection probes.
- Read-only VPS evidence: healthy current image; all eight privileged RPC dependencies exist and remain service-only; `_idl_student` matches ID plus C-Smart student number. Existing Nginx public-route deny explains current HTTP 503. Proposed exact exceptions and rollout/rollback instructions are review artifacts, not active configuration.
- Full CI evidence is recorded on the review PR. No live messages, login challenge calls, database writes, migrations, server secret/config changes or VPS deployment performed. Mobile flag stays 0; real student/OTP/session acceptance remains pending explicit deployment and test-account authorization.

## 2026-11-17 — Permissions tree completed (prompt-467)
- Tree groups and order now mirror the side menu (11 groups); unknown future sections go to «أقسام أخرى», never hidden.
- Fixed: «التوجيه الطلابي» / «رعاية الموهوبين» / «الخطط العلاجية» were listed but every grant was rejected («صلاحية غير مدعومة»); actions now have Arabic names and branch/org scopes.
- «الخريطة المدرسية» is its own section (عرض / إضافة / تعديل وحذف); role defaults unchanged from the documents section; menu item follows school_map.view.
- «الإشراف التربوي» shows as an explained, locked card: its delegations stay inside the section (owner-only, branch/form/time scoped).
- Evidence: scripts/perm8-e2e.ts 20/20, perm7-e2e 20/20, perm5-e2e 19/20 (check 20 expects platform admins blocked from perm_effective — contradicts the platform-admin-acts-as-owner rule; untouched by this change), vitest perm-order 5/5 + perm-tree 4/4, browser check as an isolated owner (test org removed).

## 2026-11-18 — Role change to teacher creates the teacher record (prompt-469)
- change_member_role: switching a branch membership to «معلم» now creates one teachers row linked to the same login (never by name), recorded in access_audit (teacher_record_created). Before, the login became a teacher but was missing from «سجلات المعلمين» and course assignment.
- Evidence: browser run on an isolated test org (supervisor → teacher, reason, record appears in «سجلات المعلمين»); test org removed. Malki data untouched.

## 2026-11-18 — Exact Replit preview CORS, review only
- External OPTIONS on all three mobile login endpoints returned 405 without CORS. The actual Replit bundle sends POST JSON with Content-Type and safelisted Accept, without cross-origin credentials.
- Added an exact-origin, POST/Content-Type-only preflight boundary to the existing mobile HTTP handler; routes load the existing identity service lazily after validation. No shared login flow replacement or Nginx limit changes.
- Isolated tests cover approved/unapproved origins, method/header refusal, no login-module loading on preflight/rejected input, existing validation/native/web behavior and compiled runtime route isolation. Actual execution results are reported with the review; no live OTP or login is performed here.
- Executed: 81/81 focused unit tests, TypeScript and local HTTP boundary checks passed. Full baseline already fails two collaboration permission tests (main run 44183352402); local Bun also has three suite-loader failures. Client/SSR build passed locally; final Nitro build was blocked by Windows EPERM readlink, so compiled runtime/Lovable build are not claimed as passed.
- No deployment, migrations, database/permission/secret changes, messages or tests against real accounts. Production remains on its existing healthy revision; mobile ID-login flag stays 0.

## 2026-11-18 — CORS and six accumulated migrations, approved deployment preparation
- User authorized compatible migration application and deployment after review/backup/full tests. Updated two stale collaboration navigation assertions to the new documented staff-wide policy, without altering roles to hide test failures; added actual SQL context-gate and rolled-back synthetic support/teacher acceptance checks.
- Read-only live preflight confirmed c3b14b15, 580 ledger rows, healthy services and no new support columns. Fresh local protected backup restored into a network-none same-image PostgreSQL sandbox; six migrations preserved the data fingerprints of 431 public/auth tables and historical ledger, and added only the intended schema/functions.
- Resolved a QA-only restore-owner mismatch by matching the containing database's observed live owner inside the disposable sandbox. No production privilege change. Previous function definitions were saved privately and their transactional restore rehearsed in QA.
- 138 focused local tests and TypeScript passed before upload. Full Linux checks, both builds, fixed-main verification and controlled deployment are mandatory next gates; final results belong to the release receipt and review. No live OTP/messages/calls or historical queue processing are part of acceptance. Plan: docs/releases/20261118-cors-and-six-migrations.md.

## prompt-474/475 (Nov 18 2026)
### prompt-477 — HR staff linking (test DB only)
- Directory and teacher record identity use the scoped HR reader; assignment description comes from `hr_employee_profile.assignment_note`, falling back to the existing assignment/job title.
- AddEmployee defaults to the active permitted branch (or sole permitted branch), shows its configured stages, and refreshes staff caches after save. Staff with no teaching course inherit branch stages in the read model; no parallel stored stage field or account changes.
- Verification: 4 unit tests + 6 authenticated/anonymous RPC checks passed. Browser synthetic owner: saved HR ID/assignment/stage visible; new employee saved without a login from the default branch and read back in `/app/teachers`; desktop and 390px rendering checked, no page errors; latest preview build OK.
- New authenticated-definer linter warning reviewed: intended guarded RPC requiring directory AND identity permission; 1287 prior findings remain outside this task. Test fixtures retained; no production, protected-group changes, messages or publish.

- Menu: school-admin order, «التكليفات», single open group, flat activities items, attendance/pickup/station under one «الحضور والمواظبة» entry (pages and permissions unchanged).
- Students: stage/grade filters (nested inner filter; verified 13 vs 0 rows on test school). Guardians: children-count filter (tags filter already existed). Search box widened.
- Staff: staff_extra(_school) RPC (owner/people_staff.view/can_edit_staff) → employee no., HR assignment title, school, stages; directory + teacher records columns/filters; account column status only. Not verified in browser (no signed-in session available).
- Library: co_materials.stage_name/grade_name (optional); form with description, optional stage/grade, files queued before save.
- prompt-476: «التكليفات» label everywhere; smooth menu-group animation; library grade list follows the chosen stage (branch grades + standard Saudi grades); attendance + gate/scan + pickup are one menu entry «المواظبة والاستئذان» with an in-page section switcher (AttHubNav), no sub-menu.

- prompt-478: عمود المرحلة للموظف بلا إسناد تدريسي يعرض «جميع مراحل الفرع» (أو اسم المرحلة الوحيدة) بدل سرد كل المراحل؛ staff_extra فقط، دون تغيير صلاحيات. منفّذ دون اختبار متصفح.
- prompt-479: الكادر — حُذف عمود «المسمى الوظيفي» (يُكتفى بمسمى الإسناد، والفلتر صار على الإسناد)، نُقلت الهوية بعد الرقم الوظيفي في الجدول والتصدير، والمرحلة للإداري تُستنتج من مرحلة الفرع المذكورة في مسمى الإسناد (staff_extra + _stage_key) وإلا «جميع مراحل الفرع». مطابقة المسمى مختبرة بـSQL؛ الواجهة دون اختبار متصفح.
- prompt-480: حُذف عمود «التصنيف» وفلتره من قائمة الكادر والتصدير (عرض فقط؛ بيانات الموارد البشرية لم تتغير).
- prompt-483: تتبع طباعة الخريطة تصنيف الغرف المختار. أُضيفت الوسوم وفلترها وإجراءات المحددين، وأُزيل تبويب سجلات المعلمين من دليل الكادر دون حذف سجلات أو توسيع وصول بقية الأدوار. طُبّق ترحيلان على قاعدة الاختبار؛ اجتازت الاختبارات ذات الصلة وفحوص PostgreSQL المحلية على بيانات اصطناعية، ولم تُتحقق رحلة متصفح بحساب مسجّل. لا نشر.
- prompt-484: تحديث قراءات الإسناد بعد الحفظ من الكادر أو الملف الوظيفي، وعدم إعادة إرسال الإسناد عند تعديل بيانات أخرى. التصنيف يبقى من الربط بسجل معلم في الفرع، وليس من المسمى أو الإسناد. لا ترحيل أو نشر.
- prompt-485: إزالة عمود النوع من جدول الكادر والطباعة والتصدير مع إبقاء الفلتر والإحصاءات وقاعدة التصنيف دون تغيير.
- prompt-486: إخفاء التصنيف والوظيفة الخاصة بالتعيين في ملف الموارد البشرية وتسمية «الفرع» في الملف ونموذج التعيين والطباعة. المسمى الوظيفي العام والبيانات المحفوظة والصلاحيات لم تتغير. اجتاز 20 اختبارًا؛ التحقق بحساب مسجّل غير متاح، ولا نشر.
- prompt-487: يظهر حقل «المهنة في الإقامة» فقط لهوية مقيم، ضمن صلاحيات الهوية الحساسة. أُزيل قالب التعيينات من ملف الموظف دون حذف التعيينات أو تغيير الإسناد. التحقق بحساب مسجّل غير متاح، ولا نشر.
- prompt-488: شارة «شراكات مجتمعية»، وأرشفة الوثائق والمتعهدين دون حذف البيانات أو المرفقات؛ التفاصيل والفلاتر والطباعة والتصدير ضمن صلاحيات العرض والتنزيل الحالية. لا نشر.
- prompt-482: أُضيفت طباعة جميع مباني وأدوار وغرف الفرع دون فلاتر، واستُبدلت المرحلة بقسم التعيين مع اختيار متعدد، وفُصل المسمى الوظيفي عن الإسناد، وأُضيف هاتف ملف الموارد البشرية للمصرّح لهم، وأُخفي الفرع من جدول الكادر والتصدير والتصنيف من ملف الموظف دون حذف بيانات. اجتازت 11 اختبارًا و6 فحوص على الترحيلين ببيانات وصلاحيات اصطناعية محليًا؛ لم يُتحقق من الطباعة أو القائمة بحساب مسجل في المتصفح، ولا نشر.

- prompt-489 (Nov 18 2026): org owner always passes _adm_duty_view/_manage/_setup/_setup_view (no principal role needed); duty post kind «الفصل» (classroom) added. Unverified in a signed-in browser.

- prompt-490 (Nov 18 2026): «مالك المجموعة» displayed as «مدير النظام» (UI + server messages; role unchanged; stored HR job titles untouched). Several people per duty location (required = target, same person twice refused). Quick assignment tab (adm_duty_quick via adm_duty_quick_save/cancel/list; person+date+location, optional grade/section/period/note; managers only, employee notified). Unverified signed-in.

- prompt-491: manual contract edit removed (ct_set revoked; only contract matching changes contract fields); quick duty location is free text (adm_duty_quick.location); quick tab first.

- prompt-492: «إسناد سريع» tab removed from the duties page (stored adm_duty_quick rows kept, no UI).

- prompt-493: ترتيب أعمدة سجل الكادر من اليمين إلى اليسار، وإضافة مؤشر «أخرى» للخدمات المساندة والفئات غير المطابقة، وخمسة فلاتر متعددة الاختيار بدل محددات العرض القديمة. لا تغييرات في البيانات أو الحسابات أو الصلاحيات، ولا نشر.

- prompt-494: قوائم نوع الوثيقة والخدمة واتجاه عربي، مع إبقاء الأنواع المحفوظة والمرفقات وحقول الشراكة والبيانات الاختيارية دون تغيير قاعدة البيانات أو صلاحياتها. لم يُنشر التحديث ولم يُتحقق من الحفظ والرفع بحساب مسجّل.

- prompt-495: محددا المسؤول والمشاركين يبحثان بالاسم أو الرقم الوظيفي ويصفيان بالفئة والمسمى والقسم والمرحلة من الفرع المحدد. النموذج والقائمة والتفاصيل تعرض تاريخ بداية التكليف؛ لم تُعدّل السجلات السابقة. ترحيل البحث على قاعدة الاختبار فقط، دون نشر.

- 2026-11-19: منع إعادة تجهيز حساب ولي أمر أو معلم له حساب معلّق لنفس السجل والفرع، دون تغيير صلاحيات الإنشاء. لا تغيير لقاعدة البيانات أو إرسال رسائل أو نشر؛ تفعيل الدخول وتغيير جوال الحساب بانتظار الملفات الأصلية ونسخة احتياطية للاختبار.

## 2026-11-19 — أول دخول بالهوية وتغيير الجوال (مطابقة لإصلاح الخادم)
- قاعدة الاختبار: _idl_resolve_staged_guardian/_teacher، _idl_issue/_idl_verify (تفعيل بعد صحة الرمز فقط)، مشغّل preserve_login_phone على guardians/teachers/hr_employees/org_owner_identity. منفّذ ومختَبَر جزئيًا: الدوال والمشغلات موجودة والصلاحيات مغلقة؛ 12 اختبار SQL معزول نجحت؛ 23 اختبار دخول نجحت.
- الكود: guardian-activation.server.ts + verifyIdCode. حماية الحساب المجهّز في accounts.functions.ts موجودة مسبقًا (أشد من الرقعة).
- غير متحقق: دخول حقيقي برمز واتساب على قاعدة الاختبار، وتغيير جوال فعلي من الشاشة.

## prompt-506 — تصميم صفحات المستخدمين
- رموز ألوان محلية لواجهات المدرسة: خلفية نعناعية، تمييز تركوازي للقائمة والأزرار، ولمسات ذهبية للعناوين. رؤوس الصفحات، بطاقات المؤشرات، وشريط التنقل مشتركة؛ واجهتا مدير النظام وأدمن المنصة تبقيان على التصميم الحالي.
- رئيسية الطالب تستعمل جدوله وأعماله الحالية؛ بطاقات الاختبارات تعرض الدرجات المنشورة فقط. لا تغيير في الأقسام أو قواعد الوصول أو قاعدة البيانات، ولم يُنشر التحديث.
- متحقق محليًا ببيانات محاكاة: رئيسية الطالب ومسار الحضور والاختبارات على الكمبيوتر والجوال، رئيسية ولي الأمر والمدير، واستثناء دورَي المالك. نجح اختبار استثناء المالكين. في الاختبارات الأوسع ظهر إخفاقان سابقان في ترتيب الخريطة المدرسية وتسمية الكادر للوكيل. الاتصال بجلسة فعلية غير متحقق.

- prompt-507: خلفية الصفحات المدرسية في الوضع الفاتح ‎#F7F4ED‎. تحقق اللون في معاينة المتصفح ببيانات محاكاة على الكمبيوتر والجوال، مع بقاء القائمة الجانبية والوضع الداكن وواجهتَي المالك دون تغيير. لا نشر.

## prompt-508 — side menu background #F7F4ED
- School workspace light-mode `--sidebar` set to #F7F4ED (same as page background). Dark mode and owner/platform interfaces unchanged. Status: منفّذ ومختَبَر (computed color checked in browser).

## prompt-509 — لوحة المدرسة والتنقل والقبول
- منفّذ ومختَبَر (معاينة ببيانات محاكاة + اختبارات وحدات): المراحل/الصفوف/العام في طلب القبول من الهيكل الأكاديمي؛ إزالة روابط الرجوع الداخلية؛ اسم المدرسة فقط في المبدّل؛ تبديل فرع مدير النظام يفتح لوحة الفرع مباشرة؛ تقويم أسبوعي؛ تبديل الواجبات/الاختبارات؛ «يحتاج إلى متابعة» مع الطلاب وتصفية الجنس وغياب الكادر → البدلاء بالمعلم والتاريخ.
- منفّذ دون اختبار: dash_staff_absence على بيانات بصمة حقيقية (قاعدة الاختبار بلا ورديات).
- صلاحية جديدة: مدير المدرسة ومن يدير المدرسة يرى أسماء الكادر الغائب/غير المبصم اليوم فقط (دون ملفات الموارد البشرية).

- 2026-11-24: قالب Excel للموظفين بأقسام «إضافة موظف» — hr-fields.test.ts (12 ناجحة) + تجربة إنشاء/قراءة القالب (42/42 عمودًا، صف العناوين 2).

## 2026-11-24 — security findings pass (test DB only)
- Guardian delivery status read only for guardians the caller was allowed to provision (autoAccounts).
- Student card print escapes names/school/section; circular recipient CSV neutralizes formula-leading cells.
- «سند»: role label limited to known role labels; caller history sent as quoted context in one user turn (no forged model turns).
- _cg_generic_label/_cg_generic_label2/_adm_staff no longer executable by signed-in users; duty settings/posts read via _adm_staff_self (caller only).
- adm_can_read_meeting: invitees need an active, non-suspended membership in the meeting branch (or org).
- Demo password removed from source; scripts read RIKAZ_DEMO_PASSWORD. Existing demo accounts still have the old password until rotated.
- Evidence: scripts/security-fixes-e2e.ts 7/7, meetings-live-e2e 33/33. admin2-e2e, comm-e2e, class-room-group-e2e stop at fixture setup (academic structure owner guard) — pre-existing, not verified.

## 2026-11-24 — release check expectation alignment
- The main candidate a286d135 and Lovable point to the same commit. Main check 45334817115 passed schema replay but stopped at two stale UI expectations: school map ordering and vice-principal staff-label wording.
- Updated those expectations to the intentional navigation and label behavior. Existing role-based directory checks remain unchanged; an additional assertion separates label wording from principal/owner-only directory access.
- The actual live image is release-547e255c-phoneid1, with 586 ledger rows. The cloud test database has 609 rows; 28 shared migrations are pending on VPS and five historical VPS-only versions remain independent. Existing first-login and phone-change hotfixes must be preserved and audited before deployment.
- TypeScript passed locally. Full Linux checks and a restored-production-data rehearsal are required before merge/deployment; local Windows runtime results are not substituted for these gates. No production database, service configuration, outbound message or device state was changed by this review.

## 2026-11-24 — VPS phone hotfix adoption before the reviewed release
- New VPS-only migration 20261124074821 records the existing first-login/phone hotfix without rewriting applied SQL or ledger rows. The 14-object definition/owner fingerprints and five-function ACLs admit only the historical replay, exact adopted state, or newer canonical state; unknown definitions or grants stop the transaction. The final-state path preserves newer shared function bodies.
- The separately approved one-function owner correction (supabase_admin → postgres for public._preserve_login_phone()) is not hidden inside an application migration. The administrative correction and new adoption ledger row were rehearsed atomically before any live execution; ordinary migration execution rejects the wrong owner. No MCP grants change.
- On a network-none restored-production clone: both replay orders passed, all 28 pending shared files applied after adoption, 431 public/auth tables retained every original column and record, and all old migration rows remained unchanged. The final full catalog/ACL matched clean VPS replay. Unknown function body, unexpected anonymous grant and duplicate ledger insertion were rejected; all temporary containers were removed.
- Synthetic first-login, same-UID phone changes, occupied-phone rollback, wrong/replayed proof rejection and request cooldown tests passed without provider calls. These phone acceptance checks are also added to the existing isolated integration-acceptance.sql gate.
- Evidence: local adoption-20261124T080037Z-c0bef855 receipt (review overlay based on main 947d4e2). Full branch/main Linux gates remain required before the approved production release. Cloud data, devices, delivery cutoffs, secrets and running production services were not modified by the rehearsal.

## 2026-11-24 — deterministic Unix bridge acceptance clock
- Main advanced from 6e56603a to 58a7c373 while deployment was paused. The three added commits contain review documents plus an unapplied student-finance SQL draft and isolated tests; no shared migration or runtime finance route was added. Keep that SQL draft unapplied and Wafeq disabled.
- Latest main check 45373199965 failed only the existing real local Unix ACK test. ADMS timestamps have whole-second precision while fixture activation had milliseconds: offsets 950/999ms place the record 50/99ms before activation, so the unchanged bridge correctly holds it and sends zero requests. Reproduced deterministically in network-none Linux at 950ms; aligned fixture passes.
- Align only the positive Unix fixture clock to whole seconds. Add a regression asserting that a 50ms pre-cutover record remains stored locally and never enters the outbox. Production delivery policy, cutoffs, services and device settings remain unchanged.

## 2026-11-24 — Student fees, transport and discounts (test DB)
- Applied additive sf_* migration (identical to src/lib/student-finance/schema.sql). No existing table or record changed; no obligations created for existing students.
- UI: academic «الرسوم الدراسية» tab (owner), student panel «المالية والنقل» tab, finance page student accounts.
- Evidence: PGlite 26/26, labels 6/6, live scripts/student-finance-e2e.ts 14/14 with synthetic users. Signed-in browser check: غير متحقق (no preview session). Wafeq: disabled.
- Phase 2 (prompt-520): auto obligations on placement, bulk setup preview/apply, per-direction seats/occupancy, siblings list, perm entry student_finance. Live student-finance-e2e 22/22; vitest 37/37. Signed-in browser check: غير متحقق.
- Phase 3 (prompt-521): reprice, pending creation, internal receipts. Live 32/32; vitest pass. Browser: غير متحقق.

## Financial notifications (Nov 24 2026, test DB)
- Verified guardians get in-app notices for: fees created, payment + internal receipt (stated not official), payment cancelled, discounts applied/edited/removed (incl. sibling discount start/stop), fee repricing, transport subscribe/change/exempt/cancel, due-date change, due in 3 days, first day late, and manual reminders (collect permission, once per item per day).
- Org owners get: automatic fee creation failure, cancellations/adjustments made by someone else, daily overdue summary per branch. Daily job rikaz-sf-due runs once a day (08:30 Riyadh).
- Evidence: scripts/sf-notify-e2e.ts 14/14 PASS. Code-read only (not run): discount/sibling, transport and adjustment notices, auto-creation failure. Not verified: signed-in screen appearance. No WhatsApp/SMS.

## Finance phase 6 — section reorganisation, academic years, previous balances (Nov 24 2026, test DB)
- «المالية والمحاسبة»: tabs «العهد والمشتريات» (default) / «حسابات الطلاب»; grouped sub-menu; one academic-year selector drives dashboard, accounts, collection, statements, arrears, buses, pending, bulk setup.
- Previous balances: owner-only preview → approved carry (sf_carry_runs/sf_carries) pointing to the original obligation; idempotent retry; no new debt; original due date kept; credit use/refund owner-only (sf_credit_moves), not counted as cash. Receipts name the original year.
- Guardian «الرصيد المالي» box, child finance tab and Sanad now read the same sf_* source (old fin_student_accounts mirror kept only as the Wafeq panel when linked). Fixed sibling-discount total (dashboard/family used a kind that never exists).
- Evidence: scripts/sf-carry-e2e.ts 19/19, sf-notify-e2e 14/14, vitest finance 26/26 + statement 3/3, typecheck OK; owner screens opened in browser (dashboard, accounts, carry page, procurement tab). Not verified: guardian and accountant screens signed-in, PDF/Excel files opened, main system dashboard KPIs, detailed reports catalogue.

- 2026-11-24 — صورة الحوالة البنكية الاختيارية في سداد الرسوم (sf_transfer_attach/sf_transfer_files): منفّذ ومختَبَر على قاعدة الاختبار (scripts/sf-transfer-e2e.ts 9/9). الواجهة بحساب موقّع غير متحقق.

- 2026-11-24 — تصميم سند القبض الجديد (أقسام بيانات الطالب/السداد، جدول البنود، الإجماليات، التوقيع) وتثبيت «الموظف المسدِّد» من الخادم؛ السندات الجديدة تحفظ المرحلة/الصف/الشعبة/ولي الأمر. منفّذ ومختَبَر (sf-transfer-e2e 11/11 + معاينة الشكل). الطباعة الفعلية من الشاشة بحساب موقّع غير متحقق.

- 2026-11-24 المالية: صفحات الخصومات المطبقة وحسابات النقل والتسويات، كتالوج 61 تقريرًا، مؤشرات مالية في لوحة الفرع؛ sf-security-e2e 25/25 + فحص متصفح بحساب مالك تجريبي.

## Finance phase 4 — Sanad answers, receipts by year, filters, documents (Nov 24 2026, test DB)
- Sanad reads each named student's full account from sf_get + sf_student_receipts (fees per term with due dates/overdue, discounts incl. sibling, transport, previous debit/credit, last payment, receipts); guardians get per-child accounts and a family total summed from server balances; a year named in the question (1447/1448) is used; group-level owners read only their own group's branches; staff need only finance view (sf_obligation_lines) instead of export; financial actions refused.
- Fixed: sibling discount was lost for a term whose class had ended and other siblings were not refreshed for term 2 (_sf_siblings/_sf_create_tuition2); receipts list/report totals counted the full value of a two-year receipt in both years (sf_receipts year_amount); grade filters mixed «أول» of different stages; finance exports now end with a totals row (never summing receipt face values, running balances or before/after values).
- Evidence: scripts/sf-phase4-e2e.ts 11/11 on scripts/sf-phase4-fixture.ts; browser 22/22 (receipts, reports, filters, bus roster PDF/Excel/print with logo, five PDFs viewed); Sanad asked 17 questions as owner/accountant/guardian — every answer matched sf_get; vitest export totals 3/3 + statement 7/7. Gemini was intermittently busy (503); retried.

## Security review phase 5 (Nov 24 2026, test DB)
- Full report: docs/security-review-phase5.md. Fixed fm_caps/od_caps/mq_caps cross-group listing, gv_expire_due branch sweep, anon _adms_ok; rotated demo + leftover test-account passwords.
- Evidence: outsider and other-group-owner sweeps over all 1,076 callable functions and 287 tables (rolled back); sf-security 25/25, sf-carry 19/19, sf-transfer 11/11, people-e2e 29/30 (pre-existing), vitest 783 passed.

## 2026-11-25 — Prompt 543: student financial details
- Presentation only: supplementary details in a two-column layout at wider sizes, icon section headings, compact empty states, payment cards separating amounts/status/date/reference from document actions, and dated financial activity timeline. Existing amounts, receipt exports and write capabilities preserved; no DB changes or publication.
- Validation: student-finance labels/wording tests 11/11; preview build OK. Reported use-mobile TS2686 not reproduced: hooks are explicitly imported and the quoted prompt text is absent. Existing file-wide formatting lint warnings remain.
- Signed-in student-panel desktop/mobile verification: not verified; session tool cannot mint a session for this user-managed Supabase project.

## 2026-11-25 — Prompt 544: right-to-left financial windows
- Student financial content explicitly RTL; statement explicitly start-aligned. Shared dialog heading uses logical start alignment instead of physical left, with logical end close placement and reserved title space; LTR windows retain left alignment.
- Hook remains unchanged: explicit React hook imports, quoted prompt absent. Signed-in desktop/mobile visual checks remain unavailable due to user-managed Supabase session limitation. No data, permissions, production or publication changes.

## 2026-11-25 — Prompt 545: guardian/account and payment redesign
- Guardian cards separate name/relationship, follow/pickup badges and verification. Account state and existing actions have clearer hierarchy. Student window tabs use icons and a two-column layout on narrow widths.
- Payment form uses item rows stacking on narrow widths, larger amount/date/method controls, separate remaining/selected amount summary, and a full-width submit control on phones; existing allocations, confirmation, permissions, optional attachment and receipt readback unchanged.
- Checks: 11/11 finance label/wording tests; targeted ESLint (excluding pre-existing formatting rule) passed; preview build OK; hook imports explicit React hooks and contains no quoted request identifier. Signed-in visual and real-device verification not performed (session unavailable). No production, account, database or publish changes.

## 2026-11-25 — Phase 6: closing remaining security risks (test DB only)
- Visitor table privileges 411 → 0 (three steps, public pages and registration re-verified in the browser); signup form guarded server-side (token, minimum time, hidden field, per-connection/phone/email/global caps); task picker excludes self; timetable activation notifies once; all demo/synthetic test accounts rotated to random passwords and their sessions ended; no passwords left in scripts.
- Evidence and full test list: docs/security-review-phase5.md (Phase 6). No production change, no deploy.
- Role templates (principal, vice, student affairs, security, counselor, supervisor) now equal what the real role has in its branch (owner decision); snapshot via scripts/perm-template-probe.ts; contracts.match became delegable as the catalog already showed. perm6 20/20, perm7 20/20. Found, not changed: 34 other catalog entries the server still refuses to save.
- Permission tree: every offered option now saves and takes effect (calls, WhatsApp inbox, chat settings group-wide, customer service, school schedule view, contracts) — owner decision; tags management offers group-wide only. Test: perm-catalog-e2e 9/9.
- Academic years stay owner-only (owner decision); a year carrying any linked data (terms, sections, enrollments, timetables, homework, fees, carries…) cannot be deleted. ID sign-in: per-device temporary limits (10 code requests / 15 code entries / 10 student tries per 15 min, Cloudflare address hashed), no account lock, wrong portal at the request step answers with the same generic message. Tests: year-idl-guard-e2e 6/6, workspace-perm-e2e 45/45, id-login unit 26/26. Permission tree browser journey (grant → save → revoke → log): ptree-journey.py 7/7.
- Integrations & API centre (test DB): owner keys with school/year/term/stage/grade/section and field scopes, SHA-256 hashed secrets shown once, rotation grace, IP allow-list, per-minute/day limits, request log, change log, payments via approval inbox, webhooks queued from student/attendance/transport/payment/notice/admission changes and sent manually only (owner decision: manual until the first integration is approved). Fixed: admission reference numbers are now unique per organization (a second organization could not create its first application). Test: api-e2e 26/26. Approved test payments stay as immutable history, so the test org of that run remains.
- 2026-11-25: admissions-e2e check 17 fixed in the test (ad_students intentionally lists only students linked to an ACCEPTED application; the test re-accepts after the follow-up alert check) — 18/18. Added test_sandbox_orgs + _test_sandbox_register/_test_sandbox_retire; leftover synthetic finance orgs retired (not deleted), hidden from platform_orgs. Test DB only.

- 2026-11-25 Integrations v2 (test DB only): 54 API resources (36 school, 18 central), section coverage with exclusion reasons, key types + explicit all-schools, resource tab. Evidence: api2-e2e 22/22, api-e2e 26/26, browser journey 13/13.
- 2026-11-25 Integrations final review (test DB only): 58 resources, platform-section gating, OpenAPI/Postman export, coverage matrix docs/integrations-coverage.md, report docs/integrations-review.md. Evidence: api2-e2e 29/29, api-e2e 26/26, api-spec 3/3, browser 14/14.
- 2026-11-25 Integrations closure (test DB only): 73 resources (51 school, 22 central); 15 new read-only resources incl. school-admin forms/requests and duty rosters; 12 previously excluded sections now partially covered with withheld parts documented; all 52 eligible sections covered. Evidence: api3-e2e 23/23, api2-e2e 29/29, api-e2e 26/26, api-spec 3/3, browser api3-journey 6/6.

- 2026-11-25 (test DB): guardian_rating_stats API resource (per-school/year average of guardian ratings, ≥5 ratings, no teacher/guardian/student/comment). ev_guardian coverage now partial. 74 resources. api3-e2e 27/27, api2-e2e 29/29, api-e2e 26/26, api-spec 3/3.
- 2026-11-26 Automation center phase 1 (analysis only, no code/DB change): docs/automation-center-architecture.md — inventory of 13 cron jobs, notification writers, event logs, outboxes, approvals; Postgres-only engine design; first slice proposal (overdue admin task → internal notice to assigner). Awaiting owner approval.

## 2026-11-26 — مركز الأتمتة: المرحلة الثانية (المحرك) — اختبار فقط
- جداول au_* ودوال au_rule_save/approve/set_active، au_simulate، au_set_kill، au_platform_kill، au_status، automation_tick؛ ربط بمهمة rikaz-homework-tick القائمة.
- أول حدث adm.task.overdue → إشعار داخلي لمُسنِد التكليف (لا تكرار مع adm_daily_reminders الذي يذكّر المكلَّف قبل يوم).
- automation-e2e 30/30، admin-e2e 51/51. لا قاعدة مفعّلة.

## 2026-11-26 — مركز الأتمتة: المرحلة الثالثة (الدليل) — اختبار فقط
- au_sections/au_events/au_variables/au_operators/au_actions/au_recipients/au_trigger_types، _au_check_cond/_au_eval، au_registry/au_validate/au_registry_gaps، صفحة /app/automation (قراءة فقط).
- automation-registry-e2e 39/39، automation-e2e 30/30، admin-e2e 51/51، تشغيل cron فعلي ناجح. لا قاعدة مفعّلة.

## 2026-11-26 — مركز الأتمتة: المرحلة الرابعة (الربط) — اختبار فقط
- 16 حدثًا مرتبطًا ومختبَرًا (3 فورية)، 9 إجراءات جاهزة، 11 نوع تشغيل، مراقبة الوظائف القائمة، إعدادات فترات الهدوء والحدود. عامل مركزي rikaz-automation كل دقيقة على الاختبار.
- automation-phase4-e2e 105/105، automation-e2e 30/30، automation-registry-e2e 39/39، admin-e2e 51/51. لا قاعدة مفعّلة. التفاصيل: docs/automation-center-phase4.md.

## مركز الأتمتة — استكمال المرحلة الرابعة (اختبار فقط، 2026-11-26)
- رُبطت الأحداث الـ13 المتبقية (لا حدث بانتظار الربط)، فصار عدد الأحداث المختبَرة 29. المستلمون 22/22: أضيف المعلم والمشرف والمدير المباشر وولي الأمر (داخل التطبيق فقط). أصبح طلب المراجعة جاهزًا عبر adm_tasks باسم النظام.
- لا إسقاط صامت: au_skips تسجل التعارض بالأولوية، والتأجيل بالحد اليومي، والإلغاء الموثق. أضيف كتالوج الوظائف القائمة au_job_catalog وعرض الأحداث المغلقة حسب القسم. العامل يعود خاملًا فورًا.
- automation-phase4b-e2e 67/67، automation-phase4-e2e 105/105، automation-registry-e2e 40/40، automation-e2e 30/30، admin-e2e 51/51. rikaz-automation: 57 تشغيلًا، 0 فشل، متوسط 40 ms. القواعد المفعّلة: 0.

## مركز الأتمتة — المرحلة الخامسة (2026-11-26، قاعدة الاختبار فقط)
- مصمم مرئي (React Flow) يحوّل الرسم إلى تعريف المحرك نفسه ويعيد رسم المسودات المحفوظة؛ الخادم يبقى المتحقق الوحيد. حفظ مسودة + المخطط، محاكاة بلا كتابة، إصدارات واستعادة، الاعتماد مستقل عن التفعيل، نسخ وأرشفة (السجلات محفوظة).
- مراقبة: لوحة مؤشرات من بيانات حقيقية، قائمة عمليات بترقيم على الخادم، مسار الخطوات على الرسم، إعادة محاولة للمعزولة فقط، سجل تدقيق.
- أمن: الأوامر الجديدة للمالك فقط (_au_owner) ومرفوضة للمدير ولمالك مجموعة أخرى وللزائر؛ سُحبت أي صلاحية مباشرة على au_trace وtest_pool_claims؛ لا تنبيهات أمنية جديدة من الترحيل.
- اختبارات: automation-phase5-e2e 50/50؛ ومعها بالتوازي automation-phase4 105/105، phase4b 67/67، registry 40/40، automation-e2e 30/30، admin-e2e 51/51. القياسات: رسم 200 عنصر 2ms، قائمة 121 قاعدة 39ms، لوحة 1000 عملية 51ms.
- واجهة (Playwright بحساب مالك اصطناعي): بناء قاعدة «تكليف متأخر → إشعار لمسند التكليف» بالمتغير، حفظ المسودة، المحاكاة، ظهورها في القائمة — دون أخطاء صفحة.
- لم يُفعَّل أي قاعدة على بيانات حقيقية، ولا إنتاج ولا نشر.


## Nov 26 2026 — مركز الأتمتة: المرحلة السادسة (اختبار فقط)
- صلاحيات au_view/au_manage/au_control في الشجرة دون منح تلقائي؛ تفويضات au_delegations محددة النطاق والمدة؛ دورة تحقق ← محاكاة ← إرسال ← مراجعة ← اعتماد ← تفعيل؛ خطورة على الخادم؛ إعادة تحقق عند كل تنفيذ.
- الأدلة: automation-phase6-e2e 82/82؛ automation 30/30، registry 40/40، phase4 105/105، phase4b 67/67، phase5 50/50، admin 51/51، perm-catalog 9/9، perm6 20/20، perm7 20/20؛ اختبارات الواجهة 25/25؛ جولة متصفح بثلاثة أدوار. التقرير: docs/automation-center-phase6.md.

## 2026-11-26 — مركز الأتمتة: توسعة المنصة التشغيلية — المرحلة A (مراجعة وخطة)
- الحالة: منفّذ (تحليل فقط) — لا تعديل على المحرك أو المصمم أو قاعدة البيانات أو الوظائف المجدولة؛ لا قواعد مفعّلة؛ لا إرسال.
- التقارير: docs/automation-platform-expansion.md، docs/automation-data-sources.md، docs/automation-action-registry.md، docs/automation-coverage-matrix.md (مولّدة بقراءة فقط عبر scripts/automation-expansion-matrix.ts).
- أهم فجوة: السيناريو المالي لكل طالب غير ممكن اليوم (fin.due.overdue مجمّع لكل مدرسة أسبوعيًا). القرارات السبعة بانتظار اعتماد المستخدم قبل المرحلة B.

## 2026-11-26 — مركز الأتمتة: المرحلة B (مصادر البيانات والاستعلامات العامة، اختبار فقط)
- الحالة: منفّذ ومختَبَر — au_sources (74 موردًا مصنّفًا + 6 مصادر ds.* مختبرة)، _au_ds/_au_srcp، au_query، au_lookup، إعدادات المصدر، دفعات بالمؤشر، إعادة قراءة حيّة، not_in، _sf_balances (توأم جماعي لـ _sf_balance الذي بقي كما هو). لا قواعد مفعّلة ولا إرسال ولا Cron جديد ولا إنتاج.
- الأدلة: automation-platform-b-e2e 67/67؛ automation 30/30، registry 40/40، phase4 105/105، phase4b 67/67، phase5 50/50، phase6 82/82، admin 51/51؛ student-finance 32/32، sf-carry 19/19، sf-years 14/14، sf-notify 14/14، sf-security 25/25، sf-transfer 11/11. حمل: 5000 طالب رسوم ≥2000 = 1.0s، غياب 100 ألف يوم = 2.7s. التقرير: docs/automation-platform-phase-b.md.

## 2026-11-26 — مركز الأتمتة: استكمال المرحلة B (33 مصدرًا من دليل التكاملات، اختبار فقط)
- الحالة: منفّذ ومختَبَر لـ25 مصدرًا؛ منفّذ دون اختبار ببيانات لـ8 (لا سجلات اختبار). 74 موردًا مصنفة بلا تداخل (33 مربوط، 33 مغطى مع ذكر المغطِّي، 4 تحتاج خدمة، 1 مؤجل للتقارير، 3 مستبعدة) + 8 مصادر داخلية محصورة.
- التغييرات: _au_ds_api (قارئ موحد فوق _api_rows_all)، _au_api_ctx/_au_api_extra، صلاحيات `قسم:إجراء` عبر _au_ps_ok في _au_ds_ok، au_query (count_distinct، pct، تجميع زمني، سجل واحد)، au_lookup (ترقيم، قوائم مترابطة، رفض مدارس خارجية)، _au_fin_guard، عزل أعطال المسح في automation_tick، أعمدة au_sources: date_field/org_section/covered_by وحالة deferred.
- الأدلة: automation-platform-b2-e2e 39/39؛ انحدار: platform-b 67/67، registry 40/40، automation 30/30، phase4 105/105، phase4b 67/67، phase5 50/50، phase6 82/82، sf-carry 19/19. حمل 10 آلاف طالب: دفعة 0.8s، استعلام كامل 3.1s. 50 ألفًا لم يُقس (حد معروف موثق).
- التقرير: docs/automation-platform-phase-b-final.md. لا إنتاج، لا نشر، لا قواعد مفعّلة، لا رسائل، لا تغيير مهام مجدولة.

## مركز الأتمتة — إغلاق نواقص المرحلة B (Nov 26 2026، الاختبار فقط)
- المصادر الثمانية: سجلات اصطناعية معزولة → automation-platform-b3-e2e 54/54؛ صارت «مختبرة» في السجل.
- قراءة على دفعات حقيقية: نافذة GUC (_au_lo/_au_hi/_au_ex/_au_lim) داخل _api_rows..v4 (صارت plpgsql مع force_custom_plan)؛ 50,000 طالب: 51 دفعة، 50,000/50,000 فريدة، 3 مسوح متزامنة مع إدراج = 50,050 لكل مسح، 0 أخطاء. المستكشف التفاعلي يتوقف عند 20,000 ويعلن «مقتطع».
- المطابقة المالية الكاملة: _au_fin_parity (خدمي فقط) → automation-fin-parity-e2e 18/18: 12,518/12,518، 0 اختلاف؛ بصمة دالتي الرصيد في _au_fin_guard. _sf_balance لم يتغير.
- فصل القراءة عن التشغيل: قسم au_data (اجتماعات/تعاميم/بوابة)، منح صريح فقط، لا يمنح التنظيم/النشر/التشغيل.
- تغطية التكاملات: أقسام au_* مسجلة «مستبعدة» مع السبب؛ api/api2/api3 ناجحة. انحدار الأتمتة كله ناجح (phase6 82/82 بعد تحديث عدد البنود).

## الأتمتة — المرحلة C (المستلمون والمسؤوليات) — اختبار فقط
- مجموعات مستلمين بثماني طرق + بديل + حذف تكرار + إعادة تحقق؛ تسجيل no_recipient بدل الاختيار العشوائي؛ مسؤوليات دائمة للمدرسة/الوثيقة/المركبة بدوال مدير النظام.
- automation-platform-c-e2e 43/43؛ تفاصيل في docs/automation-platform-phase-c.md. لا تفعيل ولا إرسال خارجي ولا تغيير للمهام المجدولة.

## الأتمتة — المرحلة D (العمليات التشغيلية والتقارير) — اختبار فقط
- إجراءات: طلب صيانة (مسار mt_create وترقيم MS-)، طلب خطاب بانتظار مراجعة بشرية، تحديث حقول محددة، تقارير خادمية مشتركة (PDF/Excel عند الفتح)، انتظار حتى شرط/تاريخ، مسارات فشل ومهلة، مخرجات خطوات، تجميع لكل مدرسة بإعادة عد حية.
- automation-platform-d-e2e 50/50، au-d-journey 7/7، flow.test 10/10، وانحدار الأتمتة؛ تفاصيل في docs/automation-platform-phase-d.md. لا تفعيل ولا إرسال خارجي ولا تغيير للمهام المجدولة أو `_sf_balance`.

## 2026-11-26 — الأتمتة E وإغلاق نواقص C/D (اختبار فقط؛ إغلاق جزئي)
- قنوات مركزية، مرآة قوالب WATI المعتمدة ومحررها، موافقة صريحة للتواصل، محاكاة فقط، إعادة تحقق قبل الإرسال، منع إعادة المحاولات غير المؤكدة، مراقبة بلا هواتف.
- صيانة باصات MB- وإسنادها ومتابعتها، تطابق المعاينة المجمعة، PDF/Excel خادميان محفوظان وحماية تنزيل، مستند من نص القاعدة المعتمد، محرر مسارات بديلة، تنبيه بعد الحفظ لـ12 مصدرًا.
- أدلة: E 61/61؛ رحلة متصفح مسجلة الدخول 15/15؛ 42 اختبار Vitest؛ automation 30، registry 42، D 50، phase4 105، phase4b 67، phase5 50، phase6 82، B 67، B2 39، B3 54، C/C2 كل منهما45؛ المطابقة المالية12,668 بلا اختلاف. الملفات تحت عاملين1.275s؛ لا اختبارات إرسال حي.
- غير مغلق: تشغيل عامل الملفات آليًا ينتظر إعداد اختبار مصرحًا به؛ المرفقات، هوية ملفات الخادم الكاملة والتفاعل الفوري لكل المصادر غير مكتملة. الملاحظات الأمنية السابقة1451 ليست محل هذه الجولة. التفاصيل: docs/automation-platform-phase-e.md؛ مصفوفة التغطية مولدة من السجل الحالي.
- لم يُلمس الإنتاج أو النشر أو الأسرار أو WATI أو المهام الـ13 أو `_sf_balance`، ولا إرسال خارجي أو قواعد حقيقية نشطة؛ لم تبدأ F.

## 2026-11-27 — تحسين قائمة مركز الأتمتة (واجهة فقط)
- قائمة من مستويين: أربع مجموعات واضحة بأيقونات ووصف وعدد الأقسام، ثم أقسام المجموعة المختارة فقط؛ إبراز القسم الحالي وتباين وتركيز لوحة مفاتيح واضحان.
- لا تغيير للروابط أو `tabAllowed` أو البيانات أو قاعدة البيانات. بناء المعاينة ناجح، ورحلة Playwright بحساب اختبار معزول نجحت على سطح المكتب والجوال (390px): التنقل بين الإدارة والأدلة والتشغيل والضبط، الحالات النشطة، عدم وجود تمرير أفقي أو أخطاء تشغيل؛ حُذفت بيانات الاختبار بعدها.

## 2026-11-27 — استلام مركز الأتمتة: القوالب الجاهزة (7) وسند (8) وعزل الأدلة (اختبار فقط)
- مطابقة: 746 ترحيلًا في الكود = 746 مطبّقًا على الاختبار. آخر commit قبل العمل `995608dc`.
- أمان: `au_channels`/`au_source_tables` صارتا تتبعان التفويض الساري، وليس مجرد العضوية.
- قوالب: `au_templates`/`au_template_versions` وRPCs `au_tpl_*` و16 قالبًا عامًا. اختبار `automation-templates-e2e` 36/36. متصفح: المكتبة والتصفية والمعاينة وإنشاء المسودة وفتح المصمم والجوال.
- سند: `sanadAutomationDraft` (جلسة المستخدم، بيانات الدليل فقط، فحص المحرك، لا حفظ ذاتي). اختبار `automation-sanad-e2e` 20/20.
- انحدار: phase6 82/82، registry 42/42، E 61/61. لا إنتاج ولا نشر ولا إرسال ولا تفعيل. المهام الـ13 و`_sf_balance` وWATI دون تغيير.

## 28 نوفمبر 2026 — تسريع قراءة جدول الطلاب (الاختبار فقط)
- قاعدة «student read» صارت تحسب مرة واحدة لكل طلب: `_student_read_schools()` (staff_view أو مالك المدرسة) و`_student_read_ids()` (معلم بإسناد ساري، ولي أمر موثّق متابع، الطالب نفسه، مشرف). الشروط منقولة حرفيًا من `can_view_student` و`is_supervised_student`؛ لم يتغير من يرى ماذا.
- الدليل: rls-e2e 96/96، people-e2e 30/30، scope-e2e 37/37، family-readonly-e2e لم تعد تنتهي مهلتها (29/30؛ الفحص المتبقي تعديل ولي الأمر من المالك، لا علاقة له بقراءة الطلاب، لم يُحقق فيه). صفحات الطلاب والمعلمين والحضور والمالية فتحت بلا أخطاء على الكمبيوتر والجوال.
- المدقق نبّه أن المستخدم المسجل يستطيع استدعاء الدالتين؛ ذلك لازم لتقييم القاعدة، وتعيدان فقط ما يراه المستخدم أصلًا.

## 28 نوفمبر 2026 — تسريع قراءة تسعة جداول مرتبطة بالطلاب (الاختبار فقط)
- الجداول: الحضور اليومي، حركة البوابة، التسجيل، روابط أولياء الأمور، أولياء الأمور، المفوَّضون بالاستلام، طلبات الاستلام، طلبات الأسرة، درجات حضور الحصة.
- كل قاعدة قراءة صارت تستخدم مجموعات `_sv_*` المحسوبة مرة لكل طلب، وكل مجموعة تستدعي الدالة الأصلية نفسها (staff_view, can_manage_students, att_counselor, att_gate, att_approver, _ad_me_ok) أو تنسخ شروط is_teacher_of_student/is_guardian_of/is_student_self/is_supervised_student حرفيًا. لم يتغير من يرى ماذا.
- الدليل: rls 96/96، الحضور 106/106، قراءة الأسرة 30/30، الأسرة 24/24، الأشخاص 30/30، النطاقات 37/37، القبول 18/18، مجموعة الفصل 54/54؛ صفحات الطلاب والحضور فتحت دون أخطاء على الكمبيوتر والجوال.
- فحص «المالك يعدّل ولي الأمر» كان يغيّر الجوال مباشرة، وهذا ترفضه حماية تغيير الجوال عمدًا؛ صار الفحص يعدّل الاسم.
- المدقق ينبّه أن المستخدم المسجّل يستطيع استدعاء الدوال الجديدة؛ ذلك لازم لقواعد القراءة، ولا تُرجع إلا معرّفات يراها المستخدم أصلًا.
## 2026-11-28 — فحص إصدار VPS بعد تحديثات Lovable
- نقطة المراجعة: `938bb2f0f140c132fd503bee104744463d00064b` مقابل إصدار الإنتاج `42a1fe3ba443b658a330086574694b1a5b427ee6` (130 commit، 536 ملفًا، 146 ملف ترحيل جديدًا قبل إصلاحات هذه المراجعة). لا تعديل لملفات الترحيلات القديمة أو سجلها.
- سبب فشل GitHub المثبت: سجل أحداث الأتمتة يحتوي أربعة أحداث موجودة في السحابة ولم تُسجّل إضافتها في ترحيلة؛ أضيفت ترحيلة أمامية صريحة قابلة لإعادة المحاولة، بترتيب معلن قبل أول اعتماد عليها. لا تغيير على السحابة.
- عُزلت ترحيلة تنظيف اختبارات لمرة واحدة `20261128081647` عن VPS؛ بقي ملفها الأصلي كما هو، واستُخرجت تعليمات البنية والحماية الست فقط في ترحيلة مشتركة جديدة، مع تحقق البصمات وتطابق شجرة SQL. لا تنفيذ لحذف بيانات الاختبار على الإنتاج، ولا بيانات اصطناعية لإخفاء فشل الحماية.
- عامل ملفات الأتمتة في VPS يُهيّأ بعنوان الإنتاج الداخلي، بسر مستقل جديد عند غيابه فقط. لا نسخ لأسرار أو وجهات Lovable. إرسال الأتمتة يبقى خلف بوابتَي التفعيل؛ لا قواعد نشطة ولا تفريغ طوابير قديمة. لا نسخ للجدولة اليدوية كل دقيقة من السحابة.
- بيئة الفحص المعزولة صارت تمثّل إعداد Vault وpgsodium ومسار البحث المثبتين في البيئتين، بمفتاح مؤقت مستقل داخل tmpfs، دون قراءة أو نسخ مفتاح حي. أُضيف مساعد اختبار cleanup-policy المحدد فقط إلى صورة التحقق.
- أدلة محلية قبل الدمج: 90 فحص حراسة (81 ناجحًا و9 اختبارات Docker مستقلة)، والاختبارات التسعة نجحت منفصلة؛ 831 اختبار تطبيق ناجح و8 متخطاة، TypeScript ناجح، بناء VPS وتشغيله المعزول وبناء Lovable ناجحة؛ الجسر 55/55، عقد الحركات 57/57، وWordPress 14/14 معزولة.
- مقارنة قراءة فقط: بنية السحابة وامتيازاتها تطابق إعادة بنائها (11,701 كائن و17,884 امتيازًا). نسخة VPS المحدثة تطابق إعادة بنائه المستقلة (11,703 كائنات و16,098 امتيازًا) مع إبقاء تضييق صلاحيات الإنتاج وفروق MCP المعتمدة. إصلاحا السجل المكافئان لا يفرضان ترحيلة جديدة على السحابة؛ أي فرق غير مثبت يُوقف الفحص.
- نسخة حديثة استُعيدت في حاوية معزولة قبل تجربة الترحيلات: حُفظت بيانات 445 جدولًا أصليًا من public/auth/storage؛ التغيير الوحيد في السجلات الموجودة كان تحديث قوالب منح الأدوار العامة المقصود، دون بيانات المستخدمين. حُفظ سجل الترحيلات السابق والمهام الاثنتا عشرة، وأضيفت جدولة الرسوم المعلنة فقط. جُرّبت استعادة بيانات القاعدة وبيانات Storage الوصفية، وليست ملفات Storage الثنائية.
- هذه الأدلة لا تعني نشر الإصدار؛ الدمج وفحص main الناجح واعتماد manifest المحدد ومشغّل النشر المحمي تظل مطلوبة. لا إرسال فعلي أو OTP أو مكالمات أو تشغيل أجهزة في هذه المراجعة.

## 2026-11-28 — تنظيف قاعدة الاختبار rikaz2027 (موافقة مدير النظام)
- نسخة احتياطية قبل الحذف: بيانات public 474 جدولًا/66,307 صفًا، استعادة معزولة كاملة مع 834 علاقة (VERIFIED)؛ 893 حساب دخول عبر واجهة إدارة Auth (بلا كلمات مرور)؛ 354 ملفًا من 4 حاويات، md5 مطابق 354/354 (scripts/backup-auth-storage.ts). الأرشيف خاص في ملفات المشروع.
- الحذف: 149 مجموعة معتمدة بمعرّفاتها في 5 ترحيلات، كل منها معاملة واحدة: إيقاف 42 حماية حذف داخل المعاملة فقط مع إعادة تفعيلها والتحقق قبل الالتزام، تتبع العلاقات من المجموعة إلى السجلات التابعة، رفض أي سجل مرتبط بمجموعة محمية، بصمة قبل/بعد لكل جداول المحميتين، وثبات عدد حسابات الدخول.
- بعد الحذف: مؤسستان و6 مدارس؛ 0 حمايات معطلة و42 مفعّلة؛ دالة حماية إصدارات الأتمتة بنصها الأصلي؛ مقارنة سطرية 11,883 صفًا محميًا بلا فروق (scripts/verify-protected-backup.ts).
- لم تُحذف حسابات دخول ولا ملفات مرفوعة (الملفات غير المرتبطة تتولاها run_file_cleanup). لا إنتاج ولا نشر ولا رسائل.

## 2026-11-29 — Automation rule-version purge exception (test DB only)
- User chose «نعم، استثناء دائم ضيق». `_au_version_guard`: UPDATE always refused; DELETE allowed only when `rikaz.au_purge` (set solely by service-only `_purge_test_org`) names the rule's org and that org is not one of the two protected orgs.
- Evidence: scripts/au-purge-exception-e2e.ts 14/14; afterwards 2 orgs, 6 schools, protected rule versions intact (3), guard trigger enabled.

## 29 نوفمبر — إغلاق التكليف 568 (اختبار فقط)
- المصادر الـ39: automation-sources39-e2e 470/470. الحمل الفعلي 1,000/10,000 (11/11) و50,000 (7/7). الاستعادة والإيقاف الطارئ 9/9. قبول الواجهة: السيناريوهات 1–8 (au-acceptance-journey) و9 (au-perm-journey 5/5).
- إصلاحات: فئات قالب الصيانة = فئات قسم الصيانة؛ رسالة «forbidden» صارت عربية؛ أزرار مخرجات الخطوات في محرر الرسائل؛ تنبيه المحاكاة الجزئية.
- غير مغلق: evaluation-e2e #25 وevt-closure #24/#26؛ 3 مجموعات اختبار موقوفة بسجل مالي محمي.

## 2026-11-30 — إغلاق المرحلة 9 للأتمتة (قاعدة الاختبار rikaz2027 فقط)
- القرارات المعتمدة: المشغّل كل دقيقة؛ الإيقاف الطارئ يلغي المنتظر مع السبب؛ «مستبدلة» لرسالة فعالية حلّت محلها أحدث للطلب نفسه؛ تأجيل المراجعة الأمنية وصلاحيات التقييم.
- حذف أتمتة D وE و4ب ثم مجموعة «اختبار المالية» المتبقية: نسختان احتياطيتان جديدتان استُعيدتا معزولتين (474 جدولًا، 834 علاقة)، ثم معاملة واحدة لكل حذف بالإجراء المعتمد. النتيجة: مجموعتان و6 مدارس، 11,913 صفًا محميًا بلا فرق.
- إصلاح: publish_timetable يعيد فحص تعارض المناوبات بعد تبديل الجدول المعتمد (admin2 D7، timetable 31/31).
- أدلة: السيناريو 10 من الواجهة 6/6، سند كاملًا 10/10، admin 51، admin2 45، admin-gaps 6، supervision 91، homework 37، homework2 25، hw-closure 30، lesson-att 40، evt 75، evt-forms 38، evt-closure 43، attendance 106، rls 96، comm 95، people 30، perm7 20، student-finance 32، hr 25، maint 32، pc 31/32 (مؤجل أمنيًا).
- غير متحقق: supervision3-e2e (حساباته الاصطناعية الست محذوفة ويمنع إنشاء غيرها). ثلاثة ترحيلات في المشروع غير مطبقة على الاختبار بانتظار قرار. لا إنتاج ولا نشر ولا إرسال ولا تفعيل قواعد.

## 2026-11-30 — Schools & academic years (stage 1–2, partial, test DB only)
- schools.kind/activity + org_school_set_kind; academic_years.status/approved_at/approved_by + school_year_approve; existing years backfilled by date (no data removed).
- UI: «إدارة المدارس» split into المدارس/الفروع with «إدارة الأعوام الدراسية» and «إضافة مدرسة أو فرع»; new /app/academic-years; «عام دراسي جديد» removed from الهيكل الأكاديمي; year picker on the school dashboard.
- Evidence: school-years-e2e 12/12 (منفّذ ومختَبَر); typecheck clean. Browser journey not run (no signed-in session available) — منفّذ دون اختبار للواجهة.
- schools-e2e 12/13: check 7 (staff_total 0 vs role counts) fails in org_schools_overview, untouched by this change.

## 2026-11-30 — Student withdrawal (stage 4, test DB)
- student_withdrawals + student_withdraw; «انسحاب الطالب» action, «الانسحاب» tab, «الحالة» filter; standalone «سداد الرسوم» icon removed (payment stays in «ولي الأمر والمالية»).
- Evidence: withdraw-e2e 9/9 (منفّذ ومختَبَر); typecheck clean; browser UI منفّذ دون اختبار (no signed-in session).

## 2026-11-30 — Promotion (stage 3, test DB)
- promo_items + promo_preview/promo_apply; «استيراد وترقية الطلاب» in الطلاب والتسكين. Evidence: promo-e2e 12/12 (منفّذ ومختَبَر); UI منفّذ دون اختبار. Open: receiving-school transfer (غير مكتمل).
- Nov 30: withdraw-e2e 13/13 — withdrawn student/guardian lose course access, guardian keeps child record and finance read.
- Nov 30: offered-grades-e2e 8/8; students list gains «العام الدراسي» filter; promotion hides «بقاء» when the grade is not offered.
- Nov 30: year-transition-e2e 19/19; promo-e2e 12/12 (checks 7/9 updated to the deferred-close rule, guardian-link fixture fixed); school-years 12/12; withdraw 13/13; offered-grades 8/8. Branch gating switched to schools.kind. UI not browser-tested.
- Nov 30: year-transition 23/23 (server past-year + branch checks), sf-years 14/14 (carry-over re-run), rls 96/96, homework 37/37, promo 12/12, school-years 12/12, withdraw 13/13, offered-grades 8/8; schools-e2e #7 pre-existing.
## 2026-11-30 — مراجعة تحديث VPS بعد اللغة والأعوام
- متابعة صور الإنتاج: ظهرت مفاتيح `header.home` و`sf.*` و`ws25.*`، وبقيت القوائم عربية بعد تبديل الاتجاه. قواميسها صحيحة في المصدر، لكن `sideEffects: false` يسمح بحذف تسجيل القواميس ذات الاستيراد الجانبي في بناء الإنتاج. حُصر استثناء tree shaking بملفات `src/i18n/*.ts` فقط، وأضيف اختبار يجمع نسخة مصغرة فعلية ويقارن أكثر من 17 ألف مفتاح وتنقل اللغة عربي/إنجليزي/عربي في عملية مستقلة، بما فيها عناوين الأدوار والقوائم المحسوبة. عُرّبت تسمية إعدادات مقسم؛ لا ترحيلات أو بيانات أو صلاحيات أو تغييرات خادم ضمن التصحيح.
- فشل فحص main بعد نجاح PR بسبب توقيت غير ثابت في اختبار جسر البصمة: عند المللي ثانية 950، قطع توقيت ADMS إلى الثانية وضع الحركة قبل حد التفعيل بـ50ms، فرفضها الحارس كما ينبغي. أُعيد إنتاج الفشل محليًا؛ صُحح الاختبار فقط ليغطي 0/899/900/950/999ms بحركة تقع فعلًا بعد التفعيل. بقي اختبار رفض الحركة السابقة للحد ومنطق الجسر دون تعديل. لا أثر على إعدادات الأجهزة أو السجلات أو الخدمات.
- اكتُشف فرق بيئة موجود قبل النشر: خدمة push_worker وجداول push_* وتعديلات واجهتَي المحادثات والدليل وسياسة صور المحادثات، خارج سجل تطبيق الويب. حُفظت بصمات 61 كائنًا إضافيًا وثلاثة تغييرات و101 امتياز قائم في وصف إنتاج مقيد؛ لا DDL أو أسرار في الوصف. المقارنة ترفض أي تغيير جديد أو تعارض مع مصدر التطبيق، ولا تتجاهل فروقًا غير مسجلة. دور الاستعادة المؤقت NOLOGIN بلا كلمة مرور أو صلاحيات إدارية أو عضويات؛ لا تعديل للدور أو الخدمة الحقيقيين. أضيفت 11 حالة حراسة لهذا الحد.
- فحص القراءة الفعلي بدأ من إنتاج `7aafe24e` (763 ترحيلة) مقابل GitHub `f2b9e512`، ثم جرى إدخال الاستبدال المعتمد `946d908e` دون فقد عمل المراجعة. التطبيق والخدمات سليمة؛ بقي الإنتاج دون تغيير أثناء التجهيز.
- عُزلت سبع عمليات تنظيف مجموعات اختبار سحابية عن مسار VPS صراحةً في `cloud-data-operations.json`. الملفات الأصلية لم تتغير؛ بصمة المصدر ونوع العملية مثبتان في manifest، وإعادة البناء المعزولة تسجل مكانها بفحص عديم الأثر، ولا تنفذ حذفًا أو تعطيل حراس. تدقيق السحابة يشترط وجود كل عملية في سجلها بالمصدر نفسه. الاختبارات ترفض تغيير المصدر أو إعادة إدخال العملية إلى سجل VPS أو إدخال أثر في ملف QA.
- استُبدل ملف `20261129094500` غير المطبق في القاعدتين بملف `20261130101938` المطابق لمحتواه في commit جديد من Lovable. تحقق مستقل للقراءة من السحابة: النسخة الجديدة واحدة، القديمة صفر، مقطع HR حاضر؛ anon ممنوع وauthenticated/service_role يحتفظان بالتنفيذ. لا حسابات حقيقية أو OTP للاختبار.
- تصحيح نموذج المقرر متعدد الشعب: قيمة السنة مرتبطة بخيارات المدرسة الحالية، ومع غياب العام الحالي يظهر اختيار صريح؛ اختيار سنة قيد التجهيز لا يعتمدها أو يغيّر القاعدة. أضيفت أربع حالات تحقق للسنة الحالية، والقيد التجهيزي، والاختيار الصريح، وتغيير المدرسة. وضع «مدرسة الاختبار» الحالي قُرئ دون تعديل: سنة حالية واحدة وبها شعبة.
- فحوص الحراسة الأولية: 112 فحصًا، 102 ناجحًا و10 Docker مؤجلة إلى فحوص GitHub الكاملة، بينها استعادة فعلية لامتياز العامل بدور بلا تسجيل دخول أو كلمة مرور. بناء البيئتين واستعادة النسخة وتجربة الترحيلات ومقارنة البنية وفحص main تظل متطلبات قبل النشر؛ هذه الفقرة لا تدّعي نشرًا أو فحص رحلة مسجل دخول فعلية.

## 2026-12-01 — موجز 579
اختبار فقط: حماية الكتابة 14/14، انتقال الأعوام 27/27، النقل 11/11، المالية بعد النقل 9/9، الترقية 12/12، RLS 96/96، sf-years 14/14. المتصفح أثبت 600/3600 ثم 1000/4000 وExcel؛ رحلة الفصل بعد النقل ورحلة المحاسب لم تغلقا. التقرير المفصل docs/workspace-579-results.md؛ لا قبول كامل ولا نشر.
- Dec 1 2026: fee setup moved to «إدارة الأعوام الدراسية ← الرسوم والخصومات»; academic page shows it read-only. No schema change (server guard sf_setup 'setup' unchanged).

## 2026-12-01 — تعديل وإزالة المراحل والصفوف، وربط المقررات بالتهيئة
اختبار فقط (قاعدة الاختبار czoaudsfbinpkwqsmhrd، بلا نشر). كل الفحوص نُفذت داخل معاملة تُلغى بالكامل، وتحققنا بعدها من عدم بقاء أي أثر.
- سبب التكرار في «مدارس الضاحية الأهلية للبنات»: تعريفان مختلفان؛ «الابتدائية» (528b3c3a…) و«المتوسطة» (9ff59038…) أُنشئا في 1 ديسمبر 07:45 بلا صفوف، بجانب «المرحلة الابتدائية» (6 صفوف) و«المرحلة المتوسطة» (3 صفوف، 10 شعب تاريخية). ربطتهما لقطة التخصيص الأولى (08:16) بكل أعوام المدرسة لأنها شملت كل المراحل المتاحة. لم يُدمج أو يُحذف شيء تلقائيًا.
- الهيكل: 14/14 (رفض إزالة مرحلة تضم 6 صفوف، ورفض صف مرتبط بشعبة واحدة، ورفض التكرار المتشابه، وتصحيح الاسم بنفس المعرّف، وإزالة العناصر الفارغة مع بقاء التعريف، وحصر تصحيح الاسم المشترك في العام المحدد، ونافذة رياض الأطفال في «أجيال المعالي» تعرض KG1–KG3 فقط، ورفض مرحلة أو صف من مدرسة أخرى عند الإضافة والتعديل، ورفض غير مدير النظام).
- المالية: حُفظت رسوم دراسية ورسوم نقل وخصم تجريبي في مدرستين × عامين (4/4)، وأعاد مصدر العرض المدرسي (sf_setup) القيم نفسها. بعد تغيير سعر مرتبط بـ15 مستحقًا سابقًا لم تتغير المبالغ (2400)، وبقيت 5 سندات قبض بمجموع 6400 كما هي.
- لم يُتحقق: رحلات المتصفح بحساب مسجّل واللقطات، لأن قاعدة البيانات مدارة من المستخدم ولا تسمح بإنشاء جلسة اختبار.

## 2026-12-01 — قفل التهيئة المالية بعد إغلاق عام المدرسة
- بيئة الاختبار فقط: حراس sf_prices/sf_discounts للقديم والجديد مع قفل مشترك على سجل العام؛ النسخ يتحقق من الوجهة حتى لو كان المصدر فارغًا. صُحح تعارض اسم متغير ظهر في اختبار الخصومات بترحيلة إضافية.
- الخادم المتصل: 9/9 لقفل الدراسة والنقل ومواعيد الأسعار والخصم الفردي/المشترك والجماعي والنسخ في الاتجاهين. تحصيل 400 من 1000 لعام مغلق أعطى 600 وسندًا داخليًا واحدًا والسعر محفوظًا؛ المعاملات ملغاة عمدًا.
- مطابقة التهيئة 4/4 (مدرستان × عامان): دراسة 1234/5678، نقل 236/365، خصم 7%. العام التجهيزي غير المهيأ في أجيال خُصص له KG1 مؤقت داخل المعاملة الملغاة فقط. بقي مجموع الديون وعدد السندات ثابتين.
- إعادة فحص الهيكل: تصحيح أسماء المرحلة والصف بنفس المعرّفات، إزالة الفارغ، رفض المستخدم بسبب «هذا الصف مرتبط بشعبة واحدة»، مصدر KG1–KG3 فقط وحفظ مقرر KG ورفض المرحلة الخارجية. لا حذف قائم.
- مقارنة قبل/بعد: 278 صفًا في 7 جداول مالية/أعوام لم تتغير. النسخة محدودة للصفوف مع تحقق استعادة JSON وليست استعادة شاملة للمشروع.
- المتصفح: عائق تسجيل الدخول مثبت؛ لا اختبار مسجّل ولا لقطتا تهيئة. التقرير docs/closed-year-finance-results-20261201.md يميز الفحوص المحلية والخادم والمتصفح. TS2686 غير مُعاد إنتاجه؛ الملف يستورد useEffect/useState مباشرةً.

## 2026-12-01 — إدارة مقسم وواتي من «الخدمات المتصلة» (بيئة الاختبار فقط)
- النقل: بطاقتا مقسم وواتي في «التكاملات وواجهات API»؛ «إدارة التكامل» تفتح نفس إعدادات مقسم ونفس ربط موظفي/فرق واتي. «إعدادات مقسم» أُزيلت من قسم المكالمات (الرابط القديم يُحوَّل للمالك)، وزر الربط في صندوق واتساب صار «إدارة التكامل». لا تغيير في وظائف التشغيل أو عناوين استقبال الأحداث أو صلاحيات الموظفين.
- الإعداد ≠ التحقق: «تم التحقق» فقط بعد اختبار ناجح بعد آخر تغيير. تغيير الرابط الأساسي لمقسم دون مفتاح جديد يُبقي المفتاح المحفوظ بعد اختباره على الرابط الجديد.
- المتصفح (مجموعة اختبار معزولة mqb-، حُذفت بعد الاختبار): 22/22 (المالك: البطاقات، فتح الإعدادات الحالية، اختبار بلا ربط محفوظ، تحويل الرابط القديم، القائمة؛ الموظف: المكالمات كما هي، لا رابط إدارة، صفحة التكاملات ممنوعة؛ الخادم يرفض الموظف ومالك مجموعة أخرى والكاتبات الداخلية).
- إعادة الأحداث (معاملة مُلغاة): 6/6 — حالة رسالة واتي تُحدَّث مرة واحدة ولا ترجع للخلف، حدث واتي يُخزَّن مرة واحدة، مكالمة مقسم صف واحد بالحالة الأخيرة، ربط واحد لكل خدمة. تأكدنا من عدم بقاء أي أثر.
- استقبال الأحداث: مفتاح خاطئ 401، حدث غير معروف بمفتاح صحيح «ignored» دون كتابة، رابط التسجيل برمز غير صالح 400.
- اختبار المزود (قراءة فقط): فشل الاثنان بسبب القيم المحفوظة في هذه النسخة — مفتاح مقسم المحفوظ لا يُقرأ بمفتاح التشفير الحالي، ومفتاح المنصة الاحتياطي رُفض من مقسم (401/403)؛ عنوان خادم واتي المحفوظ غير صالح. لم تُجرَ مكالمة ولم تُرسل رسالة.
- التقرير: docs/integrations/connected-services-20261201.md.
- قرار المستخدم اللاحق: «عرض واختبار فقط» لواتي؛ أُغلق بند انتظار القرار دون إضافة استبدال المفتاح أو تغيير أي سر. خطأ TS2686 المرسل آليًا لا يطابق الملف الحالي، الذي يستورد useState/useEffect مباشرةً.

## 2026-12-01 — فحص خطأ الهاتف بعد إعادة النسخ
- TS2686 غير معاد إنتاجه: ملف use-mobile يستورد الدوال مباشرة؛ فحص الملف منفردًا بلا تشخيصات واختباره نجح 1/1.
- سجل البناء كشف TS2367 في الحالات: تصحيح سلسلة تبويب «الإحالات والتواصل» التالفة لتطابق مفتاح التبويب الحالي، دون تغيير وصول أو بيانات.

## 2026-12-02 — مراجعة تحديث الإنتاج المتراكم
- جُمّدت المراجعة عند main 9bcfce889db04a18dbd68fad3eed121012215daa مقابل إنتاج c8d700505f4a999d9618b9e3beb75e8b2ee5349e؛ لا إدخال تلقائي لتعديلات لاحقة.
- ثبت فشل بوابة المصدر applied_migration_modified_or_removed: استُعيدت 81 نسخة SQL تاريخية إلى بايتاتها المنشورة، دون إعادة تطبيقها أو تغيير سجلها. استُعيدت النصوص التالفة من مصدر الإنتاج مع حفظ التعديلات الوظيفية الجديدة؛ صُحح موضعان متبقيان يدويًا. استُعيد خطا Cairo الفارغان بعد التحقق من checksums الجداول في النسخ السليمة.
- أُعيد عميل Supabase الموافق للإنتاج لاختيار VITE/SUPABASE حسب البيئة بدل عنوان سحابي ثابت؛ بقي تخزين جلسة معاينة Lovable عبر broker كما هو، وبقي مسار SSR المقيد بمطابقة المفتاح وإزالة bearer للمفاتيح العامة غير JWT. أضيفت اختبارات عزل البيئتين والترميز. ثُبّت SDK على 2.120.0 المطابق للقفل الحالي.
- الترحيلات الجديدة الـ19 تخضع لإعادة بناء معزولة ومقارنة السحابة ونسخة إنتاج حديثة مستعادة قبل التطبيق. إلغاء منح الأعوام القائمة على الدور يستهدف صفر صف حاليًا ويعاد فحصه قبل التنفيذ؛ تخصيص الهيكل يضيف روابط مشتقة مع حفظ السجلات والمعرفات القديمة. لا تشغيل مزود رسائل أو مهام أو أجهزة في الاختبارات. نتائج النشر النهائية تحفظ في سجل الإصدار المحمي وتقرير التسليم؛ هذا السطر لا يدعي إتمام النشر.

- الفحص الكامل كشف ثلاثة إخفاقات في تقويم مستندات HR: أسماء الأشهر والأيام والتلميحات أعادت مفاتيح القاموس بدل ترجمتها. صُححت مواضع العرض فقط، وأضيف تحقق الإنجليزية مع إبقاء فحوص العربية؛ لا تغيير لتحويل التاريخ أو التحقق أو الحفظ.

## 2026-12-02 — نماذج العهد والمشتريات، تفاصيل الرصيد السابق، رسوم كل ابن (بيئة الاختبار فقط)
- النماذج: العهدة والتعزيز وكشف تسجيل المشتريات وفاتورة العهدة والمورد وطلب الصرف وطلبات العهدة أُعيد تنظيمها في مجموعات معنونة مع نجمة للمطلوب وخطأ بجوار الحقل وحفظ القيم؛ التعزيز يعرض الرصيد قبل/بعد، والرقم الضريبي بجوار المورد، وإجمالي طلب الصرف يتبع الإضافة والتعديل والحذف. إجراءات الحفظ والاعتماد والصلاحيات لم تتغير (نفس RPC).
- الرصيد السابق: ترحيل إضافي للقراءة فقط (sf_previous_detail, sf_family_previous, مساعد داخلي _sf_prev_rows لدور الخدمة). البطاقة الإجمالية ومبلغ صف الطالب يفتحان لوحة جانبية من اليمين؛ مجموع البنود يطابق الرقم المضغوط.
- ولي الأمر: صفحة «الحسابات المالية» مع قائمة الأبناء في القائمة الجانبية؛ الرسوم غير المهيّأة تظهر «غير مهيّأة» مع بقاء الرصيد السابق.
- الأدلة الفعلية: خادم قبل السداد 14/14 وبعد سداد 400 ريال 16/16 (1,500 → 1,100؛ الابن الأول 1,000 → 600؛ أخوه 500؛ المحاسبة 2,500 → 2,100)، عزل ولي أمر آخر مرفوض. متصفح: قبل 13/13، بعد 14/14، النماذج 14/14 على الكمبيوتر وبعرض 390 (تشمل حفظ مورد، حفظ واعتماد عهدة 2,500، تنفيذ تعزيز 770 → 1,270، تعديل نوع العهدة). اختبارات الوحدة المرتبطة ناجحة. لم يُنشر شيء ولم يُمس الإنتاج؛ أُزيلت بيانات التجربة بعد الاختبار.
- غير مُجرّب في المتصفح: إكمال حفظ فاتورة من كشف المشتريات وتقديم طلب صرف حتى نهايته (اختُبر العرض والإجمالي والتحقق فقط)، ورصيد دائن سابق (مغطى باختبار الوحدة فقط)، والعرض بالإنجليزية للنصوص الجديدة (أضيفت ترجمتها فقط).

## 2 ديسمبر 2026 — مستلم العهدة وصلاحيات مالك المنصة (بيئة الاختبار)
- التغيير: حذف شرط صلاحية المستلم (pc_holder_check)؛ مالك المنصة بلا حد اعتماد وبلا منع الاعتماد الذاتي في العهد والمشتريات، ومعاملته كمالك في _perm_base و_hr_pf_user_can و_report_reviewer.
- الدليل: scripts/pc-open-e2e.ts 10/10 (عهدة لموظف بلا صلاحية، الطالب مرفوض، المستلم لا يكتسب وصولًا، مالك المنصة يعتمد ويدفع طلبه ويعتمد عهدة قدّمها، مدير النظام ما زال ممنوعًا من اعتماد طلبه).
- غير مُراجَع: بقية الأقسام خارج العهد والمشتريات لم تُفحص قسمًا قسمًا لقيود مشابهة على مالك المنصة.

## 2 ديسمبر 2026 — الحوالة البنكية، لوحة الرصيد السابق يسارًا، علامات بنود طلب الصرف (بيئة الاختبار)
- الدليل: sf-transfer-review-e2e 10/10؛ sf-review-journey (متصفح) 7/7؛ pc3-e2e مع فحص D3b.
- غير مُجرّب في المتصفح: رفض الحوالة من الشاشة (مختبر من الخادم فقط)، ورفع صورة الحوالة مع المسار الجديد.
- ملاحظة: مدفوعات الربط الخارجي (API) ما زالت تنتظر اعتماد مدير النظام كما هي.

## 2026-12-02 custody roles
- topup/adjust/transfer requests: accountant (disburse) only, not holder; holder: purchases + settlement. Server-checked; not browser-tested.
- custody journey 2026-12-02: pc4-roles-journey 12/12 (purchases + invoice review via API).

## 2026-12-02 — عرض طلبات الصرف غير المعتمدة (بيئة الاختبار)
- الطلب الجاري الذي رُفضت كل بنوده غير المحذوفة يظهر «غير معتمد» في القائمة والتفاصيل والمستند، دون تغيير حالته المخزنة أو قواعد الاعتماد والصلاحيات. الطلب المختلط أو الذي ما زال فيه بند معلّق يبقى «جارية».
- زر الإجراء النهائي صار «موافق»؛ أُضيف ملخص لأعداد ومبالغ البنود المعتمدة وغير المعتمدة والمعلّقة، ويظهر رقم البند ومبلغه في سجل الاعتماد/عدم الاعتماد.
- التحقق: وحدة 3/3، متصفح معزول 5/5 يشمل ظهور الحالة الخارجية وإتمام الموافقة، والرحلة الأصلية 4/4. حُذفت بيانات الاختبار؛ لا نشر ولا رسائل حقيقية.

## 2026-12-02 — توحيد الطلبات ونماذج العهدة الداخلية (بيئة الاختبار)
- أُلغي تبويب «طلبات الاحتياج» وروابطه القديمة تفتح «طلبات الصرف»؛ الموظف ينشئ ويتابع الطلب متعدد البنود هناك. عند اختيار فرع «أخرى» يظهر «المكان» ويُحفظ ويظهر في التفاصيل والقائمة والمستند.
- نموذج إضافة العهدة يستخدم عرض الصفحة وعمودين على الشاشة العريضة، وحُفظت عهدة فعلية منه. أُزيل إنشاء العهدة من نموذج الطلبات العام، وأصبحت التعزيز/التسوية/التعديل/النقل داخل صفحة العهدة دون تغيير المسار.
- إضافة العهد: مدير النظام أو المحاسب/منفذ الصرف المخوّل فقط عبر `_pc_custody_creator`؛ مسؤول المشتريات ممنوع من الإضافة ويستمر في المشتريات والتسوية. لا صلاحية صرف أو اعتماد جديدة للمحاسب.
- التحقق: متصفح 8/8 للنموذج والمكان والتسوية والصلاحيات؛ pc4-roles-journey 12/12 حتى صرف 1000 وتعزيز 500 ومشتريات 1200 واسترداد 300 وإغلاق صفر وترحيل منفصل؛ pc-e2e 32/32 وpc3-e2e 14/14. حُذفت كل بيانات الاختبار ولا نشر ولا رسائل حقيقية.

## 2026-12-04 — Supervision builder ratings/weights + visit card (test DB only)
- _sv_spec_ok: numeric levels, item weight/group, notes, total (numeric levels only); types checks/table/participation/signature. _sv_missing_stage2 covers the new types (empty «checks» null-safety fixed).
- Base template teacher_followup_card v1 (published, view-only until adopted). scripts/supervision-e2e.ts 100/100 (adds 9 card/weight checks; fixture now allocates the offered grade; fixed a corrupted Arabic literal; teardown limited to its own orgs). src/test/supervision-card.test.ts 2/2.
- Not verified in a browser; weekly report and remedial-plan link not built yet.

## 2026-12-04 — supervision recommendation journey (test DB)
- Visit execute → card v3 record; recommendation → teacher reply → independent close; link to remedial plan (state referred, frozen); weekly report. scripts/sv-rec-e2e.ts 19/19, scripts/sv-rec-journey.py 6/6. Fixture removed. Not tested: weekly PDF visual check.

## 2026-12-04 — supervision UI school availability
- Found teacher_followup_card v3 published and scripts/supervision-e2e.ts. FormLibrary/FormDetail in src/components/supervision/forms.tsx now mounts FormAvailability in form-availability.tsx.
- Owner adopted v3 from the actual screen, selected one school, supervisor filling, principal review and system-manager approval; saved and reopened. Assigned supervisor executed scheduled visit, filled lesson/subject, saved draft and reloaded. Two screenshots: supervision-school-availability/1_school_availability_saved.png and 2_supervisor_record_reopened.png.
- sv-access-e2e 16/16, existing supervision-e2e 101/101 and sv-rec-e2e 19/19. Unit regression 22/22. School rejection, stale revisions, no-op retry, snapshots, reviewer return and selected approval checked on server.
- Optional support toggle tested on mobile: empty hidden, values survive toggling, saved values reopen. Empty support omitted from printed HTML by shared rule; actual teacher PDF visual comparison NOT tested.
- All synthetic journey data removed. No publish, external email/message or production change.
- Still open: old-template UI migration, complete library creation/customization, remedial current-state/measurement cross-links, visual PDF comparisons, peer/professional forms, PD/improvement and Nafes/Tahsili/Mawhiba journeys. No claim of complete plan closure.

## 2026-12-04 — إغلاق五项 الإشراف: جدولة من الشاشة، طباعة البطاقة صفحتين، التقرير الأسبوعي بمدرسة/مجمّع، والتقييم المهني 80/100 (اختبار فقط)
- الشاشات: `src/components/supervision/work-visit.tsx` (الجدولة), `work.tsx` + `work-weekly.tsx`
  (التقرير الأسبوعي: مبدّل مدرسة، عدّادات تتبع الاختيار، سطر لكل مدرسة), `form-print.ts` +
  `src/i18n/ws19.ts` (ملف طباعة «بطاقة»: صفحتان، فاصل قبل التوصيات، حقول قصيرة بعمودين).
- قاعدة الاختبار: `sv3_weekly_report` صار يعيد `school_id` لكل زيارة (إضافة فقط، بلا تغيير الشرط
  الخادمي `_sv3_visit_work`) حتى تتطابق التصفية والتصدير مع نفس النطاق.
- الرحلة: `scripts/sv-close-journey.py` — 6/6: زيارة تبادلية من الشاشة (زائر≠مُزار، اليوم يطابق
  التاريخ)، بطاقة طباعة صفحتان، تقرير مجمّع 14 زيارة/2 توصيات، مدرسة واحدة 13 من 14،
  والتقييم المهني «الإجمالي 80 / 100 (18 بندًا مقيّمًا)».
- بطاقتا مدرستين: صفحتان لكل منهما مع ترويسة باسم مدرستها. غير مختبَر: حفظ مسودة التقييم
  المهني من الشاشة (بقي زر الحفظ غير مفعّل بعد تعديل خانة ملاحظات).
- الأدلة: `supervision-closure-2026-12-04/` في الملفات (8 لقطات، 6 PDF، `results.md`).
- أُزيلت بيانات الاختبار全部 بـ `scripts/sv-rec-e2e.ts --teardown`. لا نشر، لا إرسال خارجي.
- تتمة 2026-12-04: حفظ مسودة التقييم المهني من الشاشة **مختبَر الآن** — كُتبت ملاحظة جديدة في
  خانة ملاحظات، ففُعّل «حفظ مسودة» وحُفظت، وبعد إعادة الفتح بقيت الملاحظة وسطر
  «الإجمالي 80 / 100 (18 بندًا مقيّمًا)». سبب الظن السابق: النص نفسه كان محفوظًا سابقًا، فالحقل
  لم يُحدث تغييرًا ولم يُفعّل الزر (سلوك صحيح). أُزيلت بيانات الاختبار بـ `--teardown`.

## 2026-12-04 — achievement-improvement form family (test DB only, no publish, no external send)
- Added eight supervision templates from reference pages 14–32 (achievement plan, diagnosis/student classification, enrichment tracking, remedial student card, change-tracking card, results-decision log, final impact report, trip report); each marked «مقترح — لا يستند إلى وثيقة رسمية متحقق منها».
- `scripts/sv-ach-e2e.ts` 92/92: published templates, identical adopted org copies, required-field guard, record lifecycle, teacher may open only their own sheet, missing-teacher refusal, outsider refusal.
- Test-DB correction: all eight carry `teacher:true`. The first pass skipped «تقرير فني لرحلة» because its earlier label-fix version already existed and the version guard blocked the update; published version 3 with both corrections and archived version 2.
- Browser (separate accounts): supervisor created the diagnosis sheet from the screen, expanded all sections, added a table row (name, pre-score 38, unmet skill, level, intervention type), wrote the summary, saved the draft and reopened it with the row and summary intact; the owner sees all eight entries in the forms library (29 forms).
- Evidence: /mnt/documents/supervision-achievement-2026-12-04/ (2 screenshots + results.md). Fixture accounts/organizations (svach-) removed after the run (12 users, 2 orgs).
- Not verified: print/PDF for these eight forms, per-school availability for them, and any link to the learning-outcomes dashboard.

## 2026-12-04 — رحلة أثر نواتج التعلم: 38 قبل التدخل و58 بعده (+20) (اختبار فقط، بلا نشر ولا إرسال)
- الشاشات: `src/components/supervision/dash.tsx` + `dash-model.ts` — عمود الحالة في اللوحة وفي
  التقرير المنزَّل يستمدّان النص من دالة واحدة `statusCell`، فظهر «تحقق (+20 نقطة)” في الاثنين
  بنفس الصياغة؛ `src/i18n/ws19.ts` أضاف مفتاح «{p} نقطة”.
- قاعدة الاختبار: `private.sv5_dash` أعاد `diff` الرقمي لصفوف مؤشر «الأثر” من لقطة المقارنة
  المحفوظة في الإجراء (`impact_snapshot.compare.point_diff`) — إضافة فقط، بلا تغيير صلاحيات
  ولا شروط وصول.
- الرحلة: `scripts/sv-lo-e2e.ts` 53/53 — قياس قبلي 38، خطة تحسين كُتبت من ذلك القياس واعتمدها
  غير كاتبها، نُفّذت، ثم قياس بعدي 58: الفرق +20 نقطة، والتغير النسبي 52.63% يبقى منفصلًا،
  والعيّنة الصغيرة تُنبّه. استيراد مكرر لا يضيف نتيجة، وتسجيل الأثر مرة ثانية يبقي قياسًا
  واحدًا وأثرًا واحدًا. مسودة الخطة لا تُحتسب، والخطة المكتملة بلا قياس لاحق تبقى «لم يُقس”.
  مقارنة أو أثر لمادة أخرى: مرفوضان.
- المتصفح بحسابات منفصلة: `scripts/sv-lo-journey.py` 12/12 — القياسان يبدوان من الشاشة، 38 في
  القياس القبلي، الخطة تعرض +20 و58، اللوحة تعرض «تحقق (+20 نقطة)” لصف واحد و«لم يُقس” للآخر،
  وتقرير Excel يُنزَّل، والكاتب يرى مسودته وحده.
- الأدلة: `supervision-outcomes-38-58-2026-12-04/` في الملفات — لقطات القياسات والقياس القبلي
  38، كتلة «الفرق بالدرجات: 20” في الخطة، جدول الأثر في اللوحة، مسودة الكاتب، وتقرير الأثر.
- تصحيح بيئة الاختبار (لا يمسّ المستخدم): `_purge_test_org` كان يترك المؤسسة التجريبية لأنه لا
  يحذف الصفوف المعلّقة بسجلات النتائج (سجل الإجراء، روابط الإجراء، النتائج، الاستيرادات، البنود،
  إصدارات السجل وروابطه)، و`private._sv5_log_guard` كان يفشل على صفوف الجدول الآخر. الآن الحذف
  يجري داخل نفس المعاملة وللمؤسسة المطابقة للراية فقط، وكل جلسة حقيقية تبقى ممنوعة من تعديل أو
  حذف سجل الإجراء.
- أزيلت بيانات هذه الرحلة كلها: 6 مؤسسات تجريبية، 30 سجل شخص، 15 قياسًا، 16 إجراءً. المؤسسات
  المحمية الاثنتان وباقي البيانات (23 مدرسة، 283 طالبًا، 58 نموذجًا) لم تتغير.

## 2026-12-04 — النتائج المعيارية (نافس، القدرات، التحصيلي): من ملف موثق، تُقارن داخل نوعها، وأثرها يُحتسب مرة واحدة (اختبار فقط)
- الشاشات: `src/components/supervision/lo.tsx` (القائمة، التصفية بالنوع، المقارنة)، `lo-model.ts`
  (`LO_KIND` و`STANDARD_KINDS`)، `dash.tsx` (مؤشر الأثر). لم تُغيَّر صلاحيات ولا شروط وصول.
- قاعدة الاختبار: كل شيء عبر `sv5_*` القائمة. المقياس المعياري يُنشأ من ملف موثق (`source_note` مطلوب)،
  والغياب «missing» بلا درجة، والمتوسط يُحسب على الحاضرين فقط (٣٨٠ من ١٠٠٠ = ٣٨٪).
- الاختبار: `scripts/sv-lo-std-e2e.ts` 44/44 — الأنواع الثلاثة مقبولة وغيرها مرفوض، الاختبار الوطني لا
  يُبنى من اختبار ركاز (`sv5_measure_from_test` بنوع نافس مرفوض: «نوع الاختبار المدرسي…») بينما نفس
  الاختبار المنشور يصبح مقياسًا مدرسيًا، ونتائج النظام لا يستوردها ملف («تُقرأ من النظام ولا تُستورد»)،
  وصف أعلى من السلم وصف بلا رقم هوية ودرجة مع غياب كلها مرفوضة، والمقارنة مرفوضة بين نافس والتحصيلي
  وبين نافس واختبار مدرسي وبين سلمين ومادتين، ومقبولة داخل النوع نفسه: +200 نقطة و+52.63٪ منفصلان
  مع تنبيه العينة الصغيرة، والقدرات +10 بنفس القاعدة. الخطة تجمّد الأساس ٣٨٠، والمسؤول لا يعتمد خطته،
  وامتحان وطني آخر لا يثبت الأثر، والأثر +200 يُحتسب مرة واحدة ولو سُجّل ثانية.
- النطاق: لوحة المشرف تعرض ٨ من ٩ قياسات (ما يقرؤه فقط) ولوحة المالك ٩، والزائر لا يرى شيئًا، والمعلمة
  لا تنشئ مقياسًا خارج مادتها.
- المتصفح بحسابات منفصلة: `scripts/sv-lo-std-journey.py` 19/19 — صفّا نافس مع نوعهما، التصفية تُبقي
  نافس وتخفي المدرسي، ٣٨٠ في القبلي، «الفرق بالدرجات … 200» في المقارنة، «لا تصح المقارنة» مع
  «نوع القياس مختلف» أمام التحصيلي، «الفرق بالدرجات: 200» في الخطة، «تحقق (+200 نقطة)» في اللوحة،
  المعلمة على 390 بلا نتيجة مادة أخرى وبلا تجاوز عرض، والزائر لا يرى شيئًا.
- الأدلة: `supervision-national-results-2026-12-04/` في الملفات (٩ لقطات + `browser-journey.log` +
  `results.md`).
- أزيلت بيانات الجولة بـ `--teardown` (٢٥ مستخدمًا تجريبيًا، مؤسسة واحدة). لم يُنشر شيء ولم تُرسل رسالة
  خارجية؛ دومين البريد `notify.lzb2455502.lastzone.games` مفعّل ومرتبط لكن رسائل الدخول غير مفعّلة
  (تحتاج نشرًا).
- غير متحقق: محتوى PDF/Excel لتقارير هذه الشاشة، مقياس معياري في فرع ثانٍ، وموهبة (برنامج منفصل لم يُمسّ
  في هذه الجولة).

## Dec 5 2026 — Mawhiba server test
- gifted-e2e.ts: added school_year_grades_set to the fixture; 125/125 passed on the test DB. No permission changes.
- gifted-family-journey.py 40/40 (desktop + phone); fixture torn down.
- Dec 5: scripts/sv-pd-e2e.ts 19/19 (PD needs/plans + resources lifecycle and separation of duties); no permission changes.
- Dec 5: sv-pd-journey.py 38/38 browser (two schools, desktop+390px, direct-link refusals). No app code or permission changes.

## 2026-12-05 — Supervision menu navigation (test DB)
- scripts/sv-menu-journey.py: owner, principal A, teacher A on desktop + 390px phone start at /app/supervision and click visible menu items «المعلمون والتطوير ← خطط التطوير» and «الموارد والتقارير ← النشرات والموارد المنشورة»; plan and bulletin open the correct record (id in URL), teacher has no «المسودات والمراجعة». 68/68. No app change needed. Evidence: /mnt/documents/supervision-menu-nav-2026-12-05/. Fixture torn down.

## 2026-12-05 — Finance sidebar, per-line request type, two-stage payment approval (test DB)
- Sidebar: «حسابات الطلاب» and «العهد والمشتريات» are main groups with their pages under them; «الموارد والخدمات» no longer wraps them; «الأرشيف» removed (old links open reports).
- Payment requests: type per line; system manager approves with one payment date; accountant commissions → summary printed + PDF. pc3-e2e 17/17, pc-open-e2e 10/10, vitest 29/29, browser pc-disb-stages-journey 4/4. Fixture torn down.

## 2026-12-05 — Disbursement list search covers line descriptions (test DB)
- «ضمن خانة الوصف هنا»: the search box in «طلبات الصرف» now matches the line description as well (placeholder «رقم الطلب أو الوصف أو مقدّم الطلب أو الجهة»). _pc_disb_json returns `descriptions` (active lines); disbMatchesSearch is the shared predicate.
- vitest src/test/procurement-disb.test.ts 7/7; browser journey 5/5 (typed «صيانة»/«نقل» kept only the matching request, unrelated term → empty state, cleared → both). Test org retired via sandbox (protected finance history kept), temp user deleted; real DR-2026-0001..0003 untouched. No publish, no email changes.

## 2026-12-05 — Disbursement summary carries every request field (test DB)
- «التعميد على مرحلتين»: the system manager approves with one request-wide payment date; the accountant commissions with «تعميد وطباعة الملخص». The printed/downloaded summary now carries every recorded value: request type, entity, requester, request + approval dates, approver, requested and approved totals, the manager-approved payment date, the accountant's commissioning, payment status and the payment note, plus every line's type, biller/invoice, description, due date, status, approver and amount, and the movement log.
- Server: _pc_disb_json now returns paid_note so the summary can show it. UI: docHtml adds the payment-note fact and the per-line approver column.
- Browser scripts/pc-disb-stages-journey.py 6/6 with separate accounts (officer submits two typed lines, system manager approves with 2026-12-20, accountant commissions): the captured printed summary contains all of the above and the PDF downloads; after payment the note TRX-777 appears too. pc3-e2e 17/17, vitest procurement-disb 7/7. Fixture torn down. No publish, no email changes.

## 2026-12-05 — Printed tables and dates (test DB)
- Report: «فى خلل فى تنسيق الطباعة والجداول». The print window in src/lib/export.ts styled only <body>, so the payment-request list print (both «طباعة» and «طباعة المحدد») came out as a bare <table>: no borders, no header fill, collapsed to about half the page width. Confirmed on the captured pages, then fixed centrally with a shared PRINT_CSS (full-width table, collapsed cell borders, filled header, header-group repeat, break-inside:avoid) used by both printPage and printReport; a caller's own inline styles still win.
- Two more defects found while testing: the request summary's header row was not in <thead>, so it could not repeat on a second page; and print/PDF of a branch request became clickable while its school logo was still loading, printing a summary with no logo at all (measured: IMG_COUNT 0). Both fixed — <thead> in docHtml, and the buttons stay disabled until the logo is really embedded (logoPending).
- Printed dates: an ar-SA date+time reorders itself inside an RTL paragraph (proved: the time renders to the left of the date, while the Latin form does not), so printed documents now use fmtPrint (Latin, year-first) — the rule statementHtml already used. The on-screen list and detail keep fmt.
- Tests: scripts/pc-print-format-journey.py 5/5 (selected print, full-list print, request summary, school workspace, 390px list) with the printed pages screenshotted and visually checked; pc-disb-stages-journey.py 6/6; pc-disb-bulk-journey.py 8/8; pc3-e2e 17/17; pc-open-e2e 10/10; vitest procurement-disb 12/12 (2 new fmtPrint cases). Fixture torn down after each run. No publish, no email changes.

## 2026-12-05 — Printing added to every export surface (test DB)
- Report: «مع التحديد اضف الطباعة». The selected-requests bar already printed its selection, but printing existed in only one procurement section: every other section offered Excel and PDF alone (ExportButtons rendered the pair, and the custodies / custody statement / purchases / requests workspace / reports lists hand-rolled the same pair). Printing is now the third action everywhere: ExportButtons carries Excel + PDF + طباعة (with an optional section-owned `print` handler and `printLabel`, which the payment-request list uses for «طباعة المحدد»), and each hand-rolled section gained a print branch through the shared printReport.
- While testing, two honest-empty gaps surfaced: a hand-rolled section printed a header-only page when its list had no rows (measured: «عدد السجلات: 0» with 0 <td>). Each print branch now refuses with the existing «لا بيانات للتصدير» message first; Excel/PDF behavior was left as it was.
- Tests: scripts/pc-print-sections-journey.py 5/5 (custodies tab, custody statement, purchases tab, reports panel, empty section) with the printed pages screenshotted; regressions pc-print-format 5/5, pc-disb-bulk 8/8, pc-disb-stages 6/6, pc3-e2e 17/17, pc-open-e2e 10/10, vitest 12/12. Fixture (`setup --open --bulk`) torn down after. No publish, no email changes.
- Test infrastructure: a pooled test account kept the profile name of whoever held it last, because updateUserById never refreshes the profiles row, so audit-actor checks inherited another run's name (pc3-e2e drew «أ. سلمى المشرفة» for its «owner» and failed 13/4, then 15/2). scripts/lib/user-pool.ts now writes the claimed account's requested full_name (or none) and parks a released account with none: pc3-e2e 17/17 on two consecutive runs, pc-e2e 32/32, pc-need-e2e 18/18.
- Pre-existing failures found while verifying, unrelated to this change and reproduced with POOL_OFF=1 (no pool at all): pc2-e2e fails its first check because custody creation is now restricted to the accountant/system manager («إضافة العهدة للمحاسب أو مدير النظام فقط»), and people2-e2e fails 4 tag/bulk checks. Both suites still expect the older rules; updating them needs a decision.

## 2026-12-05 — Admissions request tabs and subsection headings
- Combined external and internal admissions requests under the sidebar's single «طلبات القبول» entry, retaining legacy `tab=transfers` links. Internal requests show outgoing/incoming subtabs with direction icons and mobile-friendly controls.
- Root cause of the fixed heading: PageHeader prefers the layout menu label on an exact route, ignoring its caller's title. The admissions-only layout label now comes from validated router search parameters; other sections keep the shared header contract.
- Browser: internal-transfer-journey 9/9 (send, receive, accept, unchanged ID, old absent/new present); admissions-tabs-journey 4/4 (two independent principals × desktop/390px, external/internal, direction isolation, record reopen, family-request heading). Screenshots in /tmp/browser/admissions-tabs were visually inspected. Isolated test fixture removed; no production, publish, external sends, or permission changes.

## 2026-12-05 — Fingerprint-device link management moved to Integrations (test DB)
- Report: «هناك تكامل فى اجهز البصة والربط افحص المتاح وشوف لو عاوزين ننقل التكامل يكون من خلال قسم التكاملات وواجهات api». The ADMS bridge screen and the direct-push device tools lived inside «الموارد البشرية ← الحضور»; they now live in the «أجهزة البصمة» card of «التكاملات وواجهات API ← الخدمات المتصلة», and HR keeps an «إدارة التكامل» entry that opens the same panel in a dialog.
- Same source, no new authority: the card status comes from fingerprintStatus (src/lib/fingerprint.functions.ts) calling adms_overview + adms_events_list + hr_att_setup — the RPCs the old screen used — plus env presence booleans (this org's registry key, enabled ingest keys, ADMS_EVENTS_INTAKE). Only presence, counts, timestamps and the bridge host reach the browser: no key id, no secret, no registry path. Access is still _adms_ok (HR attendance settings), so the card and the HR dialog cannot disagree.
- Link methods: the panel shows the method first (ADMS bridge contract v1, then direct device push) and only that method's tools, with the receiver address and a new-tab link to the bridge panel for the authorized user.
- Tests: src/test/integration-services.test.ts 13/13 (4 new fpState cases + fingerprint accepted as a service); scripts/adms-e2e.ts 21/21 — the receiving path is unchanged (device push accepted, in+out on the correct employee and device, resend adds nothing, wrong serial refused); browser scripts/fp-int-journey.py 9/9 with separate owner/teacher accounts on desktop and 390px. Fixture removed. No publish, no email changes.
- Not verified: a real device on this environment. The ADMS v1 intake still needs ADMS_INGEST_KEYS and ADMS_EVENTS_INTAKE (a platform decision), so the bridge event receiver was exercised only through the legacy signed path and the isolated contract tests.

## 2026-12-05 — مراجعة تحديث VPS بعد c67769d
- جُمّد نطاق المراجعة عند main 1bf1b68dcb3d313051994b81b883a10c00ac1bfe: 262 commit و339 ملفًا مقارنة بالإنتاج. إنتاج c67769d سليم وسجله 800، والسحابة ACTIVE_HEALTHY بسجل 867؛ لا مزامنة بيانات بينهما.
- الفحص الأحمر الأخير يتوقف عند applied_migration_modified_or_removed. أُعيدت 15 نسخة SQL قديمة إلى البايتات المنشورة، واستُعيد ترميز 64 ملفًا كاملًا أو أجزاء مثبتة مع الحفاظ على التعديلات الأحدث. أُعيد خطا Cairo الفارغان إلى النسخ السليمة وأضيف فحص TrueType/checksums للجداول إلى اختبارات الجسر.
- أُعيد عميل البيئة الموجود مسبقًا بدل عنوان السحابة الثابت الذي أعاده التوليد، مع حفظ broker المعاينة ومحوّل SSR؛ SDK مثبت على 2.120.0 المطابق للقفل. لا تغيير إعداد أو سر على السيرفر بهذا التصحيح.
- الترحيلات الجديدة الـ68 تخضع لمراجعة الأثر والتوافق وإعادة البناء والمقارنة ونسخة إنتاج حديثة مستعادة قبل النشر. قوالب بريد Lovable لا تعد تفعيلًا لبريد VPS؛ تبقى إعدادات SMTP والتكاملات وأجهزة المدارس وحدود الطوابير كما هي. نتائج التنفيذ النهائية في سجل الإصدار وتقرير التسليم؛ لا تدعي هذه الفقرة اكتمال النشر أو اختبار مزود حقيقي.

## 2026-12-05 — Receipt reference and linked student (test only)
- One shared reference projection now shows the confirmed gateway transaction once when collection.ref copies it; differing values retain separate collection/gateway source labels. Frozen finance history is unchanged, and automatic receipts still omit the human issuer.
- The former manual screenshot used a deliberately named negative fixture, «طالب غير مرتبط»; that was not a missing student lookup. The new independent accountant browser journey records 100 SAR cash for «طالب دفع تجريبي», whose existing verified guardian link was confirmed by saved-row reads. Screen and downloaded PDF show the correct student and accountant.
- Browser receipt checks 14/14, original simulated gateway regression 21/21, linked-student/snapshot checks 7/7, targeted units 36/36; preview build OK. Both downloaded single-page PDFs rendered and inspected. Evidence: /mnt/documents/receipt-review-2026-12-05/electronic-receipt.pdf and manual-receipt.pdf.
- Normal teardown removed test accounts and retired the synthetic org because protected financial history is retained. No schema/permission changes, publication, production changes, real payments or external sends. External provider sandbox remains deferred pending an account; no Wafeq confirmation claimed.

## 2026-12-05 — Add new connection, test only
- Connected-services add button opens ready/custom modes. Ready links reuse Maqsam/WATI/fingerprint current panels (ADMS bridge or direct push), no second provider record. Unsupported provider/operation requests use existing platform support. Payment gateways are not presented as supported integrations.
- Custom directions come from the registered API catalog and resource switches. Selected schools and safe field grants feed the existing api_key_save source; cards read those same keys and api_requests_list, and reopen existing key editing. Outgoing Webhooks retain manual dispatch. No field-remapping capability was invented: canonical fields/examples are shown.
- Default keys are test/dry-run. Explicit actual admissions execution is offered only on czoaudsfbinpkwqsmhrd; authenticated runConnectionTest first checks that exact server backend and caller-owned key, then delegates scope/fields/rate/idempotency/audit to _api_call. The key hash stays server-side. No production execution, external message, payment, secret change or publish.
- Fixed a browser-detected routing-field omission: school_id is now included/fixed for school-scoped incoming operations. Fresh browser journey 15/15: read school A student only; successful admissions dry-run; actual request saved in school A; same event replay preserves its ID; log survives reload and admissions UI reads back the applicant. Final browser checks 4/4 cover bridge path, provider request, fixed routing field, existing key-edit navigation. Server 8/8 covers unauthorized list/create/edit/test + school B rejection and exactly one application. Unit 21/21; existing fingerprint browser 9/9 and signed receiver 21/21. Build OK; isolated fixture removed.
- Evidence/report: /mnt/documents/new-connection-2026-12-05/. Real Maqsam/WATI connectivity remains unverified (test group lacks credentials/binding); physical device remains unverified (ADMS intake configuration missing). Existing settings/addresses preserved, no external send or credential changes.
<!-- Release review 2026-12-06: identified the always-rendered PayNow surface while VPS server refuses the test-only gateway. Guarded payment/setup/simulator child components before queries or hooks using the shared exact test-backend policy; aligned custom-admissions UI and payment server with the same URL rule. Added production rendering regressions with a stale test project label; no database, secret or live-provider action in this repair. Verification results recorded in the release review. -->
- Release review follow-up: the rendering/unit regressions passed in Linux CI; fixed forwarding an absent optional gateway configuration without passing explicit undefined, retaining exactOptionalPropertyTypes. The SQL files and verified restored-data rehearsal are unchanged; full PR checks rerun before merge.
- Production-target rehearsal stopped before migrations/switch: the environment injector retained the test URL inside a client-side comparison. Replaced that comparison with a Vite-defined boolean computed from the same exact backend policy. Strengthened CI to build the actual VPS public target with a dummy key and scan/run it without network; Lovable Cloudflare builds use the test target and a dummy key. The no-cloud-target guard stays intact; no database, credential or runner-permission changes.
## 2026-12-06 — Transport add-student placement
- Confined «إضافة طالب» to the «الطلاب المسكنون» tab, below the section selector. No changes to bus/request processing, database, permissions or email settings; no publishing.
- Verification: transport picker and navigation regressions passed 28/28; preview build OK. Signed-in /app/transport browser verification unavailable because the user-managed Supabase backend cannot mint a preview session.

# مراجعة بوابات الدفع الإنتاجية — 6 ديسمبر 2026

مراجعة مسار العودة قبل النشر: getRequest يعيد طلب الاتصال الداخلي، ولذلك أُعيد استخدام RIKAZ_PUBLIC_ORIGIN الموجود لتكوين رابط HTTPS الإنتاجي والتحقق منه. لا تغيير لإعداد الوكيل أو أصل المعاينة أو القاعدة، ولا ثقة عامة في الترويسات. أضيف فحص خلف HTTP الداخلي ورفض الأصل المزوّر مع إبقاء أصل معاينة الاختبار مستقلًا.
ترفض طبقة المصادقة أيضًا قيمة ترويسة غير صالحة برسالة عامة قبل أي اتصال؛ لا تُحفَظ رسالة محلل HTTP الخام التي قد تضم قيمة الاعتماد. أضيف فحص بمفتاح اصطناعي مع محرف سطر جديد، دون إرسال أي طلب إلى مزوّد.
فحص الحد الفاصل قبل الاتصال الخارجي: createHosted يطابق إصدار إعداد البوابة واعتمادها مع نية الطلب، ويرفض التغيير أو غياب الاختبارات قبل claim، حتى عند سباق تعطيل الإعداد وتعديله مع إنشاء النية. أضيفت ثلاث حالات معزولة دون شبكة أو تعديل قاعدة.
توافق Basic العام: يسمح بخلو أحد حقلي اسم المستخدم وكلمة المرور، مع وجوب إدخال واحد منهما على الأقل، ويستخدم ترميز UTF-8 قبل Base64. يحافظ ذلك على نماذج API التي تضع المفتاح في أحد الجانبين دون اشتراط كلمة مرور وهمية. أضيفت حالات التوافق والرفض دون اتصال خارجي.

جُهّز الربط العام من واجهة الإنتاج على فرع مستقل. يدعم HTTPS/JSON وHeader/Bearer/Basic واستعلام تحقق أو HMAC SHA-256، مع مسودة واختبار اتصال وإثبات مقيّد بإصدار الإعداد ثم تفعيل صريح للمدارس. إعادة استخدام pg_* وsf_collect والسندات القائمة، دون مدفوعات أو حسابات حقيقية أو نسخ أسرار السحابة. نجحت 85 حالة مستهدفة وTypeScript في حاوية بلا شبكة، تشمل DNS وتثبيت عنوان TLS ورفض الشبكات الخاصة وإعادة التوجيه وصفحة الإعداد الإنتاجية ودوال الإنتاج على قاعدة اصطناعية معزولة. أضيف استرجاع طلب الدفع المعلق بعد تحديث الصفحة دون طلب آخر من المزوّد. فحوص GitHub الكاملة واستعادة النسخة والنشر ما زالت لاحقة لهذه الأدلة؛ لا إعلان لنجاحها مسبقًا.
آخر فحص معزول للتصحيح النهائي: نجحت 98 حالة مستهدفة وTypeScript، مع بقاء صورة الإنتاج وحالتها دون تغيير. شملت الحالات رفض تبديل إصدار البوابة قبل طلب المزوّد وتوافق Basic؛ ينتظر هذا التصحيح فحوص GitHub الكاملة قبل النشر.

## 2026-12-06 — Parent requests directly below admissions
- Reordered the existing school menu entry directly after admissions and reused its 13px subitem style for the parent-request entry and tabs. No database, email, production or permission change.
- Signed-in browser verification unavailable: the user-managed backend cannot mint a preview session. Navigation unit results and current build checked separately.

## 2026-12-06 — Transport below parent requests
- Moved transport immediately after parent requests, reused the same menu typography/alignment, and removed transport child links from the sidebar. Existing /app/transport tabs preserved.
- Signed-in browser checks unavailable on user-managed auth; no publication, database changes or external messages.

## 2026-12-06 — Add registered student from transport
- Added «إضافة طالب» on /app/transport: school/year selection, school-scoped name search, pick the existing student ID, and reuse the existing bus subscription dialog. No new student/account is created.
- Unit verification: transport-student-add 2/2, navigation 24/24; preview build OK. Browser save/readback with a real test session remains unverified because this user-managed backend cannot mint a signed-in preview session. No production changes, publication, external sends or actual fee writes performed.

## 2026-12-06 — Supervision-reference internal section design
- Shared icon tiles, Cairo labels, light bordered navigation and teal selection applied to internal page sections. Supervision, external/internal admissions, parent requests, transport and integrations migrated to PageSections; page-scoped legacy navigation styling covers existing tablists and section menus without touching the sidebar/public site or action toolbars.
- Targeted tests: 41/41 (shared destination callbacks and disabled actions, navigation, admissions, continuation and registered-student transport). Preview build OK. Compiled-style static component examples checked on desktop 1280px and phone 390px with no text/page overflow; these are visual examples, not signed-in application journeys.
- Signed-in journeys on /app/supervision, /app/admissions, /app/family-requests, /app/transport and /app/integrations remain unverified: user-managed backend cannot mint a preview session. No publication, database changes, external messages or payment actions.

## 2026-12-06 — Transport add-student: search list closes after choosing a student
- In «إضافة طالب إلى المواصلات», the name results now disappear once a student is chosen; the chosen student's card and the «اختيار الباص والتسكين» action remain, with a short note that editing the name field searches again.
- Verification: transport-student-add 2/2 (list hidden after selection, list returns when the search text changes), preview build OK. Signed-in browser journey remains unverified: this user-managed backend cannot mint a preview session. No publication, database changes, external messages or payment actions.
- Release review 2026-12-08: all nine pending shared migrations matched the cloud ledger source; current-data restore rehearsal applied them and preserved all original rows and columns in 539 tables. An additional boundary check exposed inherited direct grants on the three new continuation tables; cloud read-only inspection confirmed authenticated TRUNCATE/REFERENCES/TRIGGER. Added one new narrow ACL migration and an isolated SQL regression that exercises denial of direct reads/writes/truncation while preserving rows, RLS, unrelated grants and existing RPC authority. No live environment has received this correction yet; full checks and coordinated cloud/VPS rollout remain required.

- 2026-12-09 Banking phase 02 foundation on test DB: bank_* tables, triggers, _bank_txn_ingest (service), bank_accounts_list/bank_account_save; DB tests 35/35 (rolled back), access 12/12, unit 5/5; finance checksums unchanged; no payments/bank/Wafeq calls.
- 2026-12-09 Banking phase 03 on test DB: verified public-data backup (517 tables/28,224 rows, isolated restore VERIFIED), selective encryption via Vault keys, sealed audit, /app/banking admin (overview/banks/accounts/legacy/connections/sync/audit); DB tests 35/35 rolled back, access 40/40, browser 13/13, unit 5/5; finance checksums unchanged; global-bank edit gap found by tests and fixed.

- 2026-12-09 Banking phase 06 on test DB: matching engine + review/conflicts/payer/settings UI; engine e2e 55/55, IBAN 17/17, rolled-back previous-payment/special cases 13/13 and extra cases (currency, cross-group, English names, Riyadh date, stale suggestion, twin transfers, shared payer, reversed payment), 500×500 run 9.4s; browser 13/13 desktop/mobile; phase-05 50/50, phase-04 32/32, access 40/40, units 53/53; SHA-256 finance fingerprints unchanged. No payment/receipt/balance change, no bank/Wafeq connection, no publish.
- 2026-12-09 revised phase-seven isolation: a separate PostgreSQL network namespace has no TCP listener and refuses outbound traffic (errno 101). Empty typed schemas and financial source restore with independent synthetic identities/keys; a second restore matches function/constraint/trigger/policy/identity/key hashes. This is logic-copy equality, NOT complete operational recovery. Actual accountant approval failed in the restored permission-helper chain; 4 preparatory assertions passed, no collection/receipt was created, readiness closed, failed attempts and sealed audit preserved. Original five finance SHA-256 fingerprints remain identical. Staged approval/reversal/candidate-filter SQL is inactive; performance, financial UI, receipts, reconciliation and full 160-item acceptance remain incomplete. No publication or external financial calls.
- 2026-12-09 engineering recovery follow-up: root failure was attendance_policies.approver_roles restored as text rather than app_role[], not a missing text overload. Corrected catalog types, overload registry, original caller-facing ACLs and retired index replay; functional preflight 14/14, recovery regressions 4/4, reference approval 21/21, financial scenarios (failure injection/concurrency/partial payment) and observability/family/settlement 8/8 pass. Exactly three reference collections/receipts total 10,000 (5,000/3,000/2,000). Fixed ambiguous obligation variable, double-counted in-request allocation and inherited stage-six blanket guard while retaining guarded identity/revision checks. Banking units 56/56; preview build OK. Candidate proposal was slower at 500×500 (30.898s vs 20.903s); original 1,000×1,000 first/replay 81.229/78.685s, optimized 1,000 run cancelled and NOT accepted. Capability-gated financial/tracking/family UI compiled, but authenticated browser/PDF acceptance is UNVERIFIED. Settlement coverage has no trusted source, so approval remains blocked. Twenty-four local databases retired with unchanged sealed-audit hashes; original financial SHA-256 values identical before/after tests/after cleanup; test PostgreSQL stopped. No source financial activation, publication, banks, Wafeq or phase eight.
- 2026-12-09 engineering-closure implementation: development-only credit/use/partial-return evidence and compensation records, independent reversal authority, typed settlement differences, central operation search/timeline, and opt-in loopback full-stack guards were added. Banking/navigation/isolation units 77/77 and preview build OK. Official Auth migrations pass after restoring the local postgres role; official Storage migration 21 (s3-multipart-uploads) still fails in the isolated provisioner, so Auth/Storage/UI/PDF/Excel acceptance remains UNVERIFIED and no mock service was substituted. No connected migration, external financial call, publication or phase eight.

- 2026-12-10 — Banking 8.5 connection infrastructure: docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md; evidence docs/banking-phase8-evidence/p85-*; e2e 53/53, access 40/40, browser 9/9, vitest 1210/8 skipped, FP_SAME.

- 2026-12-10 — Banking 8.6 inbound notifications: docs/RIKAZ-BANKING-PHASE-08-6-INBOUND-NOTIFICATIONS.md; evidence docs/banking-phase8-evidence/p86-*; A016–A030 25/25, connections 53/53, access 40/40, phase4 32/32, phase5 50/50, phase6 55/55, vitest 1218 (8 skipped), FP_SAME; fixed: same-source-key with different amount was silently treated as duplicate.

- 2026-12-10 Banking 8.7 on test backend: durable manual/scheduled read-only pulls, fenced account/environment leases, atomic page/source/transaction checkpoints, capped jittered retry, explicit owner resume, local alerts and monitoring, individual/central emergency stops; A031–A045 + isolation 20/20, additional worker cases 5/5, ACL rollback passed, banking regressions 79/79, signed-in desktop/mobile passed. RAW_FP_SAME and ORIGINAL_FP_SAME (65/65/202/2/82) after teardown. Automatic preview build/type checks OK. Real banks/Wafeq/production/publication untouched; cloud recovery and PITR remain publication blockers; stopped before 8.8. Evidence: docs/banking-phase8-evidence/p87-*; detailed report: RIKAZ-BANKING-PHASE-08-7-SYNC-MONITORING.md.

- 2026-12-10 Banking 8.8 isolated preparation: reusable bounded inbound handler, actual VPS gateway/durable worker package, encrypted systemd credentials, nginx HTTPS/mTLS/IP/socket templates, health timer, staged 400-day catch-up, safe compatible symlink rollback and encrypted backup plan. Delivered bundle 36/36, TLS negatives 5/5, affected units 32/32, independent package build/typecheck passed, systemd syntax passed (not real boot). Shared financial raw SHA-256 unchanged before/after and vs 8.7; zero shared-database writes. A086–A089 passed in preparation scope, A090/A094 partial, A091/A092/A093/A095 blocked. No publish/real VPS/bank/Wafeq; stopped before 8.9. Report RIKAZ-BANKING-PHASE-08-8-DEPLOYMENT-ROLLBACK.md and independent Codex runbook; evidence p88-*.

- Banking 8.9: catch-up installed on test after a fresh read-only backup; VPS uses an eight-function NOLOGIN/NOBYPASSRLS role with no table grants via typed TLS PostgreSQL calls, never a broad service key. Existing hosted service authority remains unchanged. Role/parallel/identity tests pass; original finance SHA-256 before/after/cleanup identical. Why: a client RPC allowlist does not limit a stolen service-role key. Final A001–A100 report preserves partial/cloud/PITR/real-VPS/bank blockers and stops before phase nine.
- 2026-12-10 final 8.9 continuation: local-only financial migrations and new proofless accountant selection, late-proof association (zero sf_* writes), family-scoped receipt totals and secret-reference integrity passed delta23/23; credit37/37, settlement16/16, access51/51. Actual components bridged to authenticated local SQL:10/10 (not new Supabase Auth/Storage); compiled VPS/RSS/limited rollback7/7; units13/13; independent package build/types and automatic app build OK. Post-migration second restore and raw finance fingerprints73/73/222/4/94 identical. Matrix94 verified/2 partial/4 blocked; historical evidence preserved. No shared financial activation, production, publishing, banks/Wafeq, paid resources or phase nine. Evidence: docs/banking-phase8-evidence/p89-final.

- Dec 10 cloud 8.9 partial: eight official forward migrations on rikaz2027; real Auth/Storage unique29/29, affected units13/13, VPS build/types pass, original FP_SAME73/73/222/4/94 with only new fixture excluded; fixture retired and gate closed. Cloud UI/exports, credit-return regression, post-migration independent restore, full regression/application independent types not completed; no final cloud closure, production, banks/Wafeq or phase nine.

- Final cloud8.9: UI verification and late-proof family receipt fix, guarded ninth return-state migration; real Auth/Storage desktop/mobile exports/upload, funded credit/use, rolled-back partial/full return and previous-payment/Vault tests; isolation9/9, Regression1248/0/8, package113 build/types, original FP_SAME73/73/222/4/94. Public-data-only restore549/176922/1019; full post-migration recovery blocked by missing exact extensions. Gate closed, fixture retired, no finance deletion/publish/phase nine.

- 2026-12-10 SNB phase-nine authorized preparation: independent registered SNB adapter remains fail-closed; offline explicit-padding RSA/SHA-256 byte primitives reject altered bytes/wrong keys. Targeted21/21; no cloud/database/finance writes or external bank/Wafeq requests. Official bank PDF/service contracts unavailable; real-account activation is blocked by the unmet 8.9 prerequisites, not permitted by a local evidence assessment. No phase ten.
- SNB continuation: implemented bounded XML and escaped guide-shaped ACK after shared atomic ingest, exact SWIFT MT940/MT942 and segment/balance checks, mandatory schema/identity callbacks, offline shared worker integration and real loopback mTLS tests. Live SNB/real-account gates remain closed; no SQL or financial writes. Bank-specific schema/signing/identity/UAT and Codex live VPS remain blocked; detailed acceptance preserves synthetic-vs-bank scope.
- SNB continuation final evidence: regression1291 passed/0 failed/8 skipped; package173 modules and independent types exit0; bundled XML/SWIFT/ACK3/3. Matrix35:4 verified in isolated scope/21 partial/7 blocked/3 unverified. Original finance untouched (no database connection or new fingerprint claim); no migrations, bank/Wafeq network, publish or phase ten.

- Dec 10 SNB ISD continuation: official 252-page PDF SHA256 404514b42801f4668508301384a73c523b9eb23ee82e50247feed3a4fac4053d received (revision21.9.7/2021-07-05; not current-bank approval). Implemented exact TransactionData2/account/direction decoding and original-sequence ACK, MT940 generation-date/Identifier and MT942 request/explicit-table-or-sample responses, compact SignatureValue envelope/client headers/conservative errors, details response enrichment, explicit isolated ISD factory and actual loopback mTLS request→decoder. Fixed SWIFT standalone terminator/balance dates and XML text escapes. Targeted112/112; final Regression1340 passed/0 failed/8 skipped; package176 modules/types exit0/bundled5/5; app build OK. No SQL/database/finance writes, bank/Wafeq network, readiness/RLS changes or publication. Matrix7 isolated verified/23 partial/5 blocked; bank contracts/UAT and Codex real environment remain external prerequisites. Prior-stage evidence preserved, no phase ten. Evidence: docs/banking-phase9-evidence/isd-v2.

- Dec 10 phase ten RJHI isolated development authorized: independent fail-closed adapter registered, private labeled Rikaz fixture contracts for notifications/statements/transactions/details, account/currency/decimal/date checks, cancellation/page resume, explicit verification and secret prerequisites, existing certificate/key validation and shared ingest/sync only. No invented B2B endpoints/auth/wire or Open Banking substitution. New RJHI72/72; affected189/189 plus financial/report/worker-boundary13/13 (202 distinct tests, zero failed/skipped); package190 modules/types exit0, bundled RJHI6/6 and SNB2/2, latest app validation OK. Preserved32 source/migration files exactly. No SQL/database/finance writes, bank/Wafeq network, gates/grants or production/publication changes. Internal matrix24 =14 isolated passed/8 partial/2 blocked; financial RJHI cloud journey and bank UAT remain blocked by official bank contracts and existing readiness. Evidence docs/banking-phase10-evidence; acceptance/runbook issued, no previous-stage reruns.
# مراجعة المرحلة الثانية البنكية — 2026-12-10

فرع مراجعة مستقل عن `main` والإنتاج، مرجعه `49c704a1`. فصل التهيئة الإدارية والترحيلات المالية الاختبارية، وتأسيس المزامنة عبر prerequisite، والتحقق من مدخلات Linux وTLS ومسار IP. أدلة الاختبارات والاستعادة النهائية تُرفق بتقرير المرحلة الثانية؛ لا يعني هذا السجل اعتماد نشر أو تفعيل بنكي.

11 ديسمبر: نجحت 176 حالة مالية اصطناعية مع انحدار التفويض، و36 فحصًا للعملية وHTTPS/mTLS والإيقاف والتكرار والرجوع المقيد بالبصمات. استُعيدت نسخة اختبار حديثة مع Auth و395 ملفًا و70 سر Vault أعيد تشفيرها، ونُفّذت دالة بالدور المحدود. هذه أدلة معزولة؛ ليست رحلة بنك أو استعادة خدمة Supabase كاملة. التفاصيل والحدود في تقرير القبول النهائي وخطة التشغيل المرفقة، والإنتاج محفوظ.
# Stage three acceptance preparation — 2026-12-11

Fresh real Auth/PostgREST/Storage guardian UI upload, private proof hash/readback,
permission-bound matching, accountant UI approval, guardian receipt and PDF passed
on synthetic data. Exactly one SAR 25 collection and one receipt; other-family proof
read refused. A production full snapshot restored with all 15 Storage files and 6
Vault values verified. The 20 migration rehearsal advanced the isolated copy from
953 to 973, with zero existing-row hash changes across 561 tables. This entry records
predeployment acceptance, not a production deployment or real bank activation.

### 2026-12-12 — SNB ISD 7269 completion in isolated test

Source: accepted production `5962fe06`; working branch `codex/snb-completion-20261211`. PDF: 252 pages, SHA-256 `404514b42801f4668508301384a73c523b9eb23ee82e50247feed3a4fac4053d`, matching the prior ISD evidence. Added strict bank profile, actual adapter/relay, server-owned callback, server-side staged CSR and atomic certificate installation. No production release, bank/Wafeq call, historical queue processing or copied production data is authorized by this entry.

The acceptance report records the exact final tests and cloud migration receipt separately; unfinished checks are not implied by this source entry.

Legacy SNB API settings are reopened as an unsaved ISD draft, preserving the connection ID/accounts and all saved values until explicit owner save. Configured profiles and other banks remain untouched. The regression test covers this draft-only transition.


2026-12-12 — SNB production configuration review: split configuration readiness from execution permission, add a VPS-only forward migration, separate production gateway/worker identity and TLS/credentials/socket/egress, pinned client-leaf validation and new network-none acceptance. Production bank requests, collection activation and cloud changes are excluded. Evidence and final CI/deployment identifiers are recorded in the task acceptance report after execution; no real-bank acceptance is claimed by synthetic tests.

2026-12-13 — Production gateway startup: reproduced systemd CHDIR failure caused by umask 077 masking new code directories to 0700. Corrected only code parents to 0755, kept secret directories private, and replaced shared-directory group changes with an nginx search-only native ACL. Eight Linux regression tests pass; actual gateway/worker start and nginx-user paused socket access verified without bank requests.

Production proxy acceptance also caught unquoted UUID quantifiers in the new Nginx template and the new-SNI reload readiness race; quoted routes and bounded verified-HTTPS readiness are included. Named socket ACLs preserve the service group across systemd ownership refreshes. No existing vhost or secret permission was changed.

The worker heartbeat now has its own private RuntimeDirectory. Gateway start removes only an owned stale socket before Bun starts, so the post-start ACL is applied to the fresh inode. Four actual gateway/worker restart-order checks retain HTTPS 503 paused; no original services were restarted.

## 2026-12-13 — Intelligence phase-two foundation (rikaz2027 test only)

Fresh public-data backup restored 550 tables / 176,956 typed rows / 1,020 public foreign keys in isolation; excludes Auth/Storage binaries/Vault/functions/RLS restoration. Five additive official migrations establish eight RLS-protected tables, four executable algorithms, two indicator definitions, studies/scenarios/audit and the existing permission catalog/validator integration. Official-SQL isolated acceptance 36/36, cloud unique assertions 45 (52 recorded passes including necessary rechecks), desktop/mobile journeys 13/13, exports 5/5, live source withdrawal 3/3; full Vitest 1,452 passed / 8 skipped. Independent app build exit 0, automatic typechecking build OK. Protected financial SHA-256 and existing bank/sf/au/fin function and original-policy hashes unchanged. Test fixture retired, original rows never deleted; final report records all evidence, performance limitations and phase-three readiness. No production, publication, bank/Wafeq connection, notification or AI request.

## 2026-12-13 — Intelligence phase-two continuation (test only)

Independent criterion weights total 100%, strict scored alternatives, sensitivity and revised studies preserve approved history; desktop/mobile study and four-algorithm governance workflows exercised with real Auth/RPC. Scoped invoker scoring removes an unnecessary definer. Explicit grants close inherited lifecycle/control/registry/scenario writes; malformed commands rejected. Full engine data-directory recovery tested in isolation, not claimed as Supabase/Auth/Storage/Vault restore. Larger cloud load exposes target failures and is contained with a two-heavy-run guard; failed and interrupted samples are retained. New v2 report and evidence matrix distinguish completed development from unavailable provider restoration and unmet SLA; no phase-three start or publication. Final results and cleanup are recorded in the v2 report.

Final v2 scope correction: original operational row fingerprints match, but exact original protected-function/policy aggregate comparison is not proved and is not acceptance evidence. An additional source-link browser journey remained unverified; main 19 browser checks, 5 exports and 2 revocations remain separate. Latest isolated official SQL suite 47/47; 26/26 engine definitions match.


## 2026-12-13 — Intelligence package-three mandatory gate (test only; NOT ACCEPTED)

One additive official migration materializes forecast fitting/holdout values, keeps saved inputs while compacting immediate execution, and adds intelligence-only budget indexes. Six-series equivalence, saved-input retention and exact rollback 13/13; final exact-engine isolation and full local data-directory recovery 47/47. Source-link browser 4/4 and real-Auth continuation 67 recorded checks; full regression 1,471 passed/8 skipped (197 passed files/2 skipped). No roles or financial/banking/automation behavior changed.

Full approved matrix: 2,160 attempts, 1,692 completed/468 failed. Nine of twelve groups meet completion/P95; 50k ×5/10/20 fail. All nine operational readers exceed the 10% during-load threshold with actual errors. Shared client/testing windows are disclosed; failures are never relabeled as accepted work. After load, database connection pooler access failed. Stable-identity SHA-256 compares 471 protected function definitions/security/config/ACL and 52 policies identically; five financial sources/502 rows equal before/after load and the historical phase-two reference. Historical OID-based definition equality is not retroactively claimed.

Dependent phases 3/4/9 remain UNIMPLEMENTED because the mandatory gate failed. No production, publishing, bank/Wafeq/model calls or parallel automation. Synthetic retirement is UNVERIFIED: first cleanup failed in Auth restoration, a service-only attempt was cancelled after the connection outage; credential-free exact identifiers are retained in the package evidence. A bounded preflight/session-independent cleanup path was added but could not be re-exercised while the service was unavailable. Provider recovery and final acceptance remain blocked. Package report and SHA-256 evidence preserve these limits rather than claiming package completion.

## 2026-12-13 — Package-three recovery checkpoint (v2; BLOCKED)

Data read 151ms and Auth admin read 97ms responded; database snapshot 30 connections, zero waiting locks/old transactions; no unfinished load task observed. These are probes, not sustained stability or a root-cause diagnosis. Retired exactly the previously registered synthetic org and its two schools through the existing retirement RPC, removed its memberships, disabled all 22 registered test identities through Auth API, and verified all original access_audit/ie_events rows unchanged. Finance five tables/502 rows matches before, after and historical baseline; 471 protected function definitions/security/config/ACL match stable identities. No new app code or migration; no load, external messages or publishing.

22 Auth session rows remain. The approved per-identity session tool requires unavailable user consent; admin sign-in link minting was refused and no bypass attempted. Complete global revocation remains blocked. Provider historical connection logs/CPU/RSS and independent worker isolation remain unverified; dependent phases 3/4/9 have not started. The v2 report is explicitly a blocked checkpoint, not package completion.

## 2026-12-13 — Intelligence engine removed (final cancellation, rikaz2027 test only)
Verified backup first (560 tables/184,757 rows, Auth metadata 1,027, Storage 395 objects hash-checked). Forward migration 20261213142510 deletes 164 `perm_overrides` rows for section `intelligence`, restores pre-engine `perm_catalog`/`_perm_valid`, drops 26 ie functions and 10 ie tables without CASCADE, and self-verifies. Historical migrations retained unchanged. Protected bank_/sf_/fin_/au_ definitions (471 functions, 52 policies) compared per object: identical. Access audit kept.

Closure: 61 original sections passed in browser (P95 1.33s); no engine runtime traces; 22 test accounts disabled, global session revocation awaits owner decision.

## 2026-12-13 — Wafeq phase-two foundation (test only)

Verified pre-change public backup restored 550 tables/177,299 rows/1,020 public FKs in isolation. Two official migrations add ten RPC-only wf tables, encrypted Vault credentials, API Key/OAuth PKCE support, read-only references, mappings, durable operations/webhooks/audit, explicit deny policies and wafeq view/sync/reconcile permissions. Existing services UI now contains ten Wafeq sections; all D01–D23 remain unapproved and financial posting/worker are hard-disabled.

Acceptance: connector/server 70/70, isolated official SQL 27/27, real test Auth/RPC/webhook 33/33, desktop/mobile browser 17/17; strict typecheck and preview build OK. Five original financial table fingerprints are identical before/after tests and cleanup. Synthetic browser/test organizations retired and credentials cleared. No live Wafeq connection, invoice/payment/tax send, bank change, production edit or publication. Real Demo/OAuth/webhook acceptance remains unverified pending user-provided Demo credentials; phase three has not started.


## 2026-12-13 — Wafeq phase-three simulation foundation (test only, partial acceptance)
Verified public-data backup/isolated restore before forward migrations: 560 tables, 177,364 rows, 1,036 public FKs; alternate UNIQUE targets now restored. Corrected OAuth contract/cookie+actor/revision binding, organization pagination, connection/branch scope, raw-webhook bytes, incremental per-page reads/checkpoints and independent transfer approval. New source-derived snapshots/fact locks/fencing/unknown review simulate only; financial and tax posting plus worker remain disabled.

Two official migrations: 20261213171018 and 20261213171445. The second fixed a measured branch-reader timeout using the same authorized school set. Live synthetic acceptance 36/36; 2,000 history operations, owner P95 68.45ms and delegate 82.36ms, not financial-worker throughput. Browser 18/18 with all ten sections, 23 unapproved structured policies, actual source preview/simulation/Excel download and 390px layout. Banking 45 table fingerprints identical; original finance five tables identical excluding only registered synthetic fixtures. Protected synthetic organizations retired when immutable history prevented purge; no forced finance deletion.

Status PARTIALLY VERIFIED: no external Wafeq/Demo/OAuth/tax send, full provider recovery, worker concurrency/CPU, or complete corrective/advance/intercompany journey. Five guarded public RPC SECURITY DEFINER warnings intentionally retained with internal helpers service-only; general old security review deferred. No production changes, publication or phase four. Final regression/RLS counts appended from their logs in the report evidence appendix.

Final shared permission suite: RLS 96 passed/0 failed; isolated 37/37. Full regression at 17:19 was 1656 passed/8 skipped, followed by additional streaming and checkpoint tests; final release count is recorded in phase-three report after that run.

Final release regression: 1659 passed, eight existing provider tests skipped, zero failures; 198 test files passed and two skipped.

## 2026-12-13 — Wafeq phase-three completion v2 (test only, partial acceptance)
Shared Wafeq interface now has three technical sections in integrations and eight accounting sections in existing finance (?v=wafeq), shared URL connection/filters, safe legacy redirect and academic-year-independent rendering. Owner browser 19/19 and delegated/cross-group 5/5; real Excel download and mobile screenshots. Invalid connection selection no longer falls back to another connection.

Forward migration 20261213174209 adds guarded durable refusal facade, richer existing worker claim, signed-event review and synthetic fenced recovery. SQL isolated 47/47; original live 36/36; scoped live delta 9/9 and recovery persistence 2/2. Worker dispatch uses official writable contracts through isolated provider only; HTTP factory exercised through injected fetch only. Corrective plans remain blocked by unresolved policies/original IDs; they are not complete source-to-provider financial journeys. Original policy-field mismatches corrected without approving any policies.

Fresh public backup/restore: 560 tables, 177449 rows, 1036 FKs. Typed Auth/account/password/identity restore 8/8 in offline PostgreSQL (not hosted Auth service); 395 Storage binary copies/hash/size checks match after correcting metadata interpretation; independent application encryption-key re-entry/decryption succeeds (not Vault root recovery). Full extension/catalog/provider restore remains unverified: local prepared PostgreSQL lacks pg_cron and related required extensions. Keep failed recovery attempts in evidence.

In-process worker tests 2000 operations at concurrency10/20 have zero duplicate/missing/failure; scoped remote reads 100 requests each at concurrency10/20 have zero failures (same delegate session, not independent users). These do not establish complete worker database or provider-scale acceptance. Security linter1651 includes 1650 existing findings and intentionally guarded wf_checked_call; no clean-security claim. Raw finance totals add retained registered synthetic history; excluding only this registered fixture the five original table hashes match. All45 banking hashes match exactly; enabled real-posting connections=0. Test fixture retired and credentials cleared; no production, Wafeq calls, ZATCA or publish.

Final v2 regression1711 passed/0 failed/8 pre-existing skipped,202 passing test files; browser19+5,build OK. Final status remains partial with source orchestration/full recovery/independent-user worker acceptance explicitly open.

## 2026-12-13 — Wafeq phase-four safety and acceptance checkpoint (NOT ACCEPTED)
Added deployment-owned Demo read approvals, exact OAuth origin enforcement, per-page connection checks, safe blocked-state guidance and discovery-message preservation. Moved injected financial HTTP exercises outside application code. No database migration, external Wafeq request, installed read approval, financial posting, production change or publication.
Fresh regression: 1728 passed/8 existing skipped; SQL47/47, test-project integration36/36,RLS96/96; owner browser21 and delegate/isolation5. Independent 10/20 Auth-user RPC load has zero failures/scope violations; not worker throughput. Five original finance and45 bank hashes match. Full catalog/Auth/Storage/Vault service recovery, atomic read fencing, token rotation, least-privilege webhook context, real worker/orchestration and external accounting acceptance remain unfinished; do not grant final readiness.

## 2026-12-13 — Wafeq Phase 04 completion v2 checkpoint (PARTIALLY VERIFIED)
Simplified API Key creation; saved-connection read approval and optional Webhook management. Forward test migrations add transactional read approval IDs, fenced pages, generation/uncertain refresh leases, signing-only context, checked test/callback completion, real-worker claims/recovery, current-state event completion and operation dependency/outbox links. Real transport/runner and status reader are connected but financial posting remains disabled. No external Wafeq request, original financial/bank source write, production modification or publication.
Database security26/26; actual browser17/17 including saved connection and desktop/mobile; local SQL/snapshot71/71; original RLS96/96. Final full regression1754 passed/8 preexisting skipped; final delta118/118 is included. DB-backed simulation processed2000 student-source contacts with10/20 independent Auth owners:0 errors/duplicates, P95 243.6/287.9ms. Not multi-document financial-worker or service restart acceptance. Exact5 financial/45 banking fingerprints match. Synthetic credentials cleared and registered fixtures retired; immutable audit retained.
Still open: complete multi-document financial journeys, dynamic dependency ID substitution, durable periodic/event orchestration, safe uncertain Webhook setup reconciliation, semantic decimal/nested-document matching, true real-worker load/restart and hosted Auth/Storage/Vault restore. External accounting acceptance absent. No ready-for-key or production-ready claim.

## 2026-12-13 — Wafeq Phase 04 v3 checkpoint (PARTIALLY VERIFIED)
Real synthetic guardian/two-child/two-collection sources produced contact→two invoices→payment→advance documents on the isolated alternate provider. Official allocation IDs, stop/resume, replay dedupe and contact update passed 13/13; all rows stayed simulation-only. Exact decimal/nested matching and bounded pagination added. Affected Wafeq tests73/73; build OK. No external request, posting, publication, original student-balance change or ZATCA.
Not rerun: full regression, RLS96, isolated71, security26, browser17, finance/bank fingerprints. Corrective/opening/intercompany/procurement/custody live journeys, 2000-operation worker restart/fault load and 18-step browser journey remain open. v3 is not final acceptance and does not request a Wafeq key.

## 2026-12-13 — Wafeq programming continuation, test only
Replaced partial graph writes with atomic service-only staging; fixed per-node source identity, repeated/recovered dependency IDs, semantic keys, existing-original corrections, and unclaimable-item isolation. Added event-attempt fencing, review disposition for malformed events, safe sync exhaustion, durable Bill/Expense representation lock, same-connection original-reference validation, approved opening-journal and saved-credit source contracts. Installed simulation runner can use the alternate HTTP provider; unknown responses recover by unique full-document read without another write.
Evidence: saved alternate graphs31/31 (payload-only corrective/procurement/custody nodes retain an isolated guardian root, not full source lifecycles); sync/rollback/lost-response21/21; database security26/26; original RLS96/96; prior-chain isolated71/71; connection browser17/17 and real-screen sync/preview/simulation/replay/export14/14. Two installed-simulation load runs2000 each at10/20 independent Auth users: zero errors/duplicates, P95 318.1/397.6ms. Five original finance and45 bank fingerprints unchanged. No external Wafeq calls, production writes, publication or ZATCA. No new standalone report issued.
Remaining engineering acceptance is not an owner credential prerequisite: full actual procurement/custody lifecycle, paired intercompany coordination, service kill/restart with durable alternate provider, and varied multi-document fault load remain unverified. Hosted Auth/Storage/Vault/catalog restore and actual Wafeq acceptance require an authorized independent environment and secure Demo credentials. Old1651 linter findings were not introduced by this continuation and remain deferred.
Final recheck: full regression1812 passed/8 provider skips; updated browser journey17/17 including original invoice/credit selectors and explicit opening/advance policies. Cleanup now accepts both teardown flags; the real browser fixture a891ce66-5cff-4cff-8924-c1d07d856bc8 was retired and its connection credentials cleared, users removed/banned. Finance comparison excludes only registered retired journey orgs8a870d3f-0a8a-4085-9230-8b7df015a335 andd51fe5be-d872-4de1-a6ca-eaa039ebda69: all five original hashes identical. This is not complete-integration acceptance.

## 2026-12-13 — Four remaining Wafeq engineering gates (test only)
Procurement/supplier/expense/custody/advance/settlement lifecycles 24/24, supplier identity 4/4, supplier payments 5/5, internal needs 5/5; intercompany denials 6/6; process-kill restart 17/17 plus payment restart 4/4 (read-only recovery); multi-document load 2,000 docs at 10 users and 2,000/3,000 docs at 20 users, zero duplicates. Final regression 1,836 passed/8 provider skips; Wafeq 394/394; browser movement source 3/3. Five original finance and 45 bank tables unchanged. No external posting, publication or production change.

## 2026-12-14 — Wafeq OAuth organization discovery on the existing connection
Actual owner OAuth completed and encrypted access/refresh tokens exist. Authorized read-only probes against the current credential returned an empty accessible-organization list from GET /v1/organizations/ and HTTP403 from GET /v1/organization/; this is not a parser or redirect failure. Empty discovery now records and displays a fixed actionable owner/admin/API-plan error, and the callback no longer claims organizations were discovered. Existing token and connection preserved; financial_posting_enabled=false and sync_enabled=false. Targeted callback/connector/read-approval/discovery regression 117/117. Signed-in browser recheck is unavailable for the user-managed backend; final organization selection remains blocked until Wafeq returns an eligible organization.
# 2026-12-14 — Release verification includes its isolated restore helper

The Linux verification image now copies `scripts/restore-test-backup.ts`, which is invoked by the existing empty-inventory and alternate-key restore tests. The helper restores synthetic public data into PGlite only; its imported cleanup policy was already included. The tests allow bounded 15/45-second startup budgets around their existing 10/30-second child-process deadlines: cold WASM initialization exceeded Vitest's default five seconds on Linux. Assertions and production runtime files, migrations, credentials, authorization and external posting gates are unchanged. Full release checks remain required before deployment.

The isolated desktop/mobile Wafeq journey also found that the Lovable-only logo URL returned 404 outside its asset host. The original 5,974-byte project SVG is now served from public/wafeq-logo.svg, without changing its bytes or importing an external credential. SVG content is checked for executable tags, event handlers and external references. This makes the same Wafeq vocabulary portable to VPS and Lovable.

## 2026-12-14 — Actual Wafeq localized reference names
The existing Demo connection returned branches with `name: {ar, en}`, while accounts already use `name_ar/name_en` and bank/tax resources use plain `name`. The UI formerly treated the localized object as text and fell back to `br_*` IDs. Shared normalization now preserves the raw provider payload and external ID while deriving `name_ar`, `name_en` and `display_name` before atomic reference persistence and when rendering older cached rows. Selectors show the clear name with the ID retained as the option value; reference cards retain the technical ID secondarily. Organization discovery, policy account selectors and school branch/cost-center selectors use the same rule.
Actual read-only re-synchronization on the existing connection succeeded: organization 1, branches 4, accounts 76, bank accounts 2, payment accounts 11, tax rates 10, financial settings 1; cost centers, customers, suppliers and items returned zero official rows. All 105 persisted rows retain distinct resource-scoped external identities and derived-label fields. The four real Arabic branch names are rendered in component tests. Existing OAuth tokens, connection revision 1 and connected status remained; `financial_posting_enabled=false`. No Wafeq writes, financial-source changes, publication or production changes. Wafeq regression 424/424; typecheck and preview build passed.


## Dec 14 2026 — Wafeq automatic sync and monitor (test)
- Migrations: wf_reference.removed_at, wf_sync_runs, _wf_reference_snapshot/_mark_removed, _wf_sync_run_start/_finish, _wf_sync_monitor, _wf_sync_set_enabled (service-only), 10-minute schedule, read approval up to 30 days, owner notifications (3 failures, approval within 24h of expiry).
- Live API (read-only): 78 accounts incl. 417/418 REVENUE posting. Stored copy 76 — last sync 09:28, current approval covers discovery only.
- Tests: vitest 1,879 passed / 8 skipped (provider acceptance needs real credentials); monitor refuses non-owner and anonymous callers.

## Dec 14 2026 — Phase 2 slice 1: additional fees
- Added sf_extra_types/sf_extra_fees (RPC-only), sf_extra_setup/type_save/fee_save/preview/apply; dues reuse sf_obligations kind `extra:<fee id>`.
- Rolled-back SQL acceptance on «الضاحية للبنات» as org owner: draft refused, preview 25, apply 25 then 0 duplicates, amount locked after dues, optional needs selection, partial cash 50/150 → 100 remaining, disabled type refuses new fees, history kept. Nothing persisted.
- Typecheck OK; student-finance unit tests 51/51. Not yet browser-verified; Wafeq mapping per extra type pending.

## Dec 14 2026 — Phase 2 slice 2: collection methods, outlets and staff authorization
- New: sf_pay_methods, sf_outlets, sf_outlet_methods, sf_outlet_users, sf_channel_settings, sf_channel_log; sf_collections gains method_id, outlet_id, collector_id, collect_school_id. RPCs sf_channels_setup, sf_method_save, sf_outlet_save, sf_channel_delete, sf_channels_set_enforced, sf_my_channels; trigger _sf_collection_channel.
- Rolled-back acceptance (owner on «الضاحية للبنات»): own outlets only listed (صندوق 1، جهاز مدى 1); cash via صندوق 1 stored outlet/collector/branch; mada via POS ok; other employee's outlet refused; unsupported method refused; missing outlet refused when enforced; disabled outlet refused; used outlet delete refused; unused deleted; balance 300→150 remaining; 15 audit rows; setup lists 7 schools, 15 staff, 13 synced payment accounts. Nothing persisted.
- Typecheck OK, finance unit tests pass. Not browser-verified.

## Dec 14 2026 — Phase 2 slice 3: accounting customers
- New wf_customer_settings, wf_customer_links; RPCs wf_customer_model_set, wf_customer_matches, wf_customer_link, wf_customer_unlink, wf_customer_history.
- Rolled-back acceptance on connection «اختبار» (real synced Wafeq customer co_gDepxGe7whRnbwA8sSGx8C): Rikaz-reference match suggested; same-name guardian got 0 suggestions; double link of one contact refused; manual without reason refused; wrong model refused; model change refused after a link; pending-create recorded; unlink kept history with reason; 0 students created. Typecheck OK. Not browser-verified.

## Dec 14 2026 — Phase 2 slice 4: cash boxes and POS commissions
- New sf_box_sessions, sf_pos_settlements; outlet commission/account fields; RPCs sf_box_open/close/decide/list, sf_pos_settle.
- Rolled-back acceptance: closed box refuses collection; double open refused; close with difference needs reason; self hand-over refused; expected 1000, counted 990, difference −10; closer cannot approve; receiver approved; POS preview/save 10,000 gross, 80 fee, 12 VAT, 9,908 net (2 txns); repeat returns existing; student balance shows full 11,000 paid. Typecheck OK. Not browser-verified.
- Slice 4b (rolled back): deposit before approval refused; reject → closer recount 900→1000 with reason → approve; deposits 600+400 = counted, extra 500 refused, duplicate reference refused; log open/close/reject/recount/approve/deposit×2.
- Slice 4c deposit matching (rolled back): POS net 9,908 offered only the 9,908 bank line (9,900 excluded); wrong amount refused; double match refused; no new collection created; unmatch with reason made it matchable again.

## 2026-12-14 — Wafeq phase 2 final three engineering slices (test only)
- Approved box corrections remain append-only; original expected/counted/difference unchanged, reason and audit required, opener/closer cannot self-correct. Synthetic test school only: balanced shortage/surplus journal preview is staged once in wf_operations, blocked with zero external attempts.
- Added real posting-operation report under financial reports with date/state/source/send/search filters, summaries and shared Excel/PDF/print rows. New internal RPCs are service-only; authenticated server functions verify session and current authority and pass the verified actor for a second database check.
- Rolled-back full cycle 16/16: transfer, close/approve, permissions, immutable originals, balanced/idempotent correction preview, POS actual commission+VAT/diff approval, duplicate settlement/deposit refusal, deposit and split-POS bank matching, overmatch refusal, unmatch/rematch, report data and denial. Post-test synthetic counts all zero; general posting remains false; no Wafeq financial send, production change or publication. Signed-in browser/download acceptance unavailable on the user-managed backend.

## 2026-12-14 — Extra-fee type tax separation / discoverable opening receivables (test only)
- Reused the existing catalog/editor/validator/document engine. General revenue.extra saves account only; type tax comes from approved tax.extra.<type> or the existing approved per-type revenue mapping. Missing, draft, expired or unavailable type tax blocks the document. Preserved existing uniform approval.
- Opening receivables are discoverable in Accounts and Customers/Services with a direct editor button; synced112 save/readback tested. Existing permissions/audit unchanged.
- Targeted SQL13/13 rolled back; mapping units4/4; real-component browser harness3/3. Browser used read-only actual catalogs and stubbed source transport plus captured save payload; genuine RPC saving was separately rolled back. No claim of complete authenticated app journey: agent-session minting unavailable on user-managed Auth. Dev WebSocket warnings only, no page errors. No financial sends/publication/posting activation; no remaining test mappings.

## 2026-12-14 — Current phase-two Work collections and worker closure
- Retained three marked collections on the two synthetic Dahia girls students through sf_collect/sf_transfer_submit: POS250 and150, pending bank100. Two frozen approved uniform dues250 each; no class placements retained. Dummy guardian ID1999999990, verified synthetic links only. Original non-synthetic obligations/collections and approved mappings hash-identical.
- Actual worker now uses linked student contacts, recorded116 outlet, existing415/type VAT, separate guardian custom fields and approved discount mappings. Four blocked invoice/payment DAG nodes retained, zero real attempts; replay9/9 stable. Missing policy decisions remain blockers, not defaults.
- Current lifecycle15/15 rolled back (manual bank approval/replay, reversal original/refund gates, actual five-percent sibling rule, proportional paid discount5.26); new400 POS/terminal10/10 rolled back (3.20 fee+.48 VAT,218 documentary recoverability, balanced journal/staging/replay, dead_letter refusal without activation). A missing revenue account for sibling discount remains an owner decision.
- Actual PostingReport with actual saved rows, stubbed read transport: four browser checks passed including filtered Excel/PDF downloads and source/ref filters; PDF inspected (one image page, school branding, two filtered rows). Full authenticated route not verified. No report attachments made; downloads are /tmp test output only.
- Existing custody/deposit/matching tests not repeated. Actual Wafeq custom-field display and VAT-return acceptance remain unverified until authorized sending; collection-reversal/refund journey cannot be accepted without official original snapshots and evidenced cash return. General posting remains false; no provider request/publication/production or phase3.

## 2026-12-15 — Isolated release replay for the retained phase-two fixture
- Kept applied migration `20261214200922` and its source unchanged; its synthetic student/fee setup is classified as a one-time cloud-only data operation. Empty-schema QA replays its verified `SELECT 1` substitute, while source-hash and applied-ledger checks remain mandatory.
- Added release-policy regression coverage for the classification. This changes neither database rows nor permissions, and it does not send documents or enable posting.

## 2026-12-15 — Administrative MOCK account creation path
- Added a test-backend-only action in banking administration that creates a synthetic MOCK account for an explicitly selected school. It pre-fills a generated valid-format test identifier, forces the MOCK provider and synthetic flag, and keeps guardian visibility off.
- Reuses the existing owner-checked `bank_account_save` RPC; its server checks reject non-MOCK synthetic accounts and MOCK accounts without the synthetic marker. No role grants, real bank link, external movement, or posting capability was added.
- Added a regression test for generated identifiers. Targeted gateway tests passed 6/6 and `tsc --noEmit` passed.
- Extended `scripts/bank-access-e2e.ts` for the girls test branch: owner success, accountant refusal, forced synthetic flag/guardian-hidden state, zero bank transactions/connections, and an egress guard permitting only the test Supabase origin. Result: 44/44; generated-identifier unit test 6/6; TypeScript check passed.

## 2026-12-15 — Owner-authorized MOCK financial test-path linking
- Added the actual edit-dialog switch and separate “حفظ ربط الاختبار” action. Persists through bank_account_test_path_set and independently reads bank_account_test_path before success. Only active synthetic MOCK accounts on the approved test database are eligible; actual session owner authority is checked inside both RPCs.
- Private per-account owner authorization preserves org/school/account identity; legacy registered-sandbox scope remains supported. Global bank_test_environment.ready stays false, existing financial permissions remain required, Wafeq flags/connections unchanged. Linking is not financial execution approval.
- New SECURITY DEFINER public RPCs are intentionally callable by authenticated users, with mandatory auth.uid()+is_org_owner and exact MOCK/environment validation. The two linter notices are expected entry-point warnings, not unguarded internal helpers. Historical findings remain deferred.
- Isolated bank-ui-fixture: server14/14, component3/3, actual signed-in browser4/4 (option, save, reload, absent on real account). No existing business account was inspected/modified by these tests, no external bank/Wafeq requests, no publication. Test scope disabled and removed before fixture teardown.

## 2026-12-15 — Existing banking-account visibility
- Read-only verification confirms Dahia girls MOCK `baaeff34-897d-4f34-ac2c-9eb00d0bce61` is saved and active in Al-Malki group, with its school and organization active. All five existing group accounts remain present. The installed owner-guarded listing includes MOCK without a synthetic exclusion; no banking permission change was needed.
- Reproduced cross-organization retained school/search filters: regression failed before remounting sections by organization and passed afterward. Added explicit current-group label, filter reset and refresh. No account writes, replacement records or posting changes.
- Two component regressions passed. Four authenticated browser checks on a separate registered fixture passed: current-group label/list, filtered-empty→reset→existing rows, MOCK edit switch visible, real-account switch absent. Fixture cleaned through its existing teardown. Automatic build OK. The user's original browser session/request was unavailable, so this reproduces a verified failure path, not proof of their precise prior filter state.

## 2026-12-15 — Single approved Wafeq test-operation execution path
- Added an authenticated owner-only action for one selected invoice/payment operation on the already authorized Dahia girls MOCK scope. It never drains the queue and requires the existing demo «اختبار» connection, active synthetic MOCK account and `financial_posting_enabled=false` before every provider request.
- Reused permanent operation identity, source/mapping hashes, dependency resolution, claim fencing, official readback and unknown-result read-only recovery. A saved success replays without another claim or external request. No real bank account, other school, general posting or production authority was opened.
- The target remains the existing 250-SAR inclusive invoice `8e84d24d-52d6-4ab4-a9ae-9dfb74359f8e` and its existing 250-SAR payment `d286920e-72be-4245-b6cb-578a10c6b7a1`; the separate 150-SAR pair was not executed. Live scope checks accepted the owner for those two operations and denied anonymous/unrelated identities; helper/worker ACLs remain service-only.
- Targeted tests 35/35 and automatic build passed. Actual Wafeq sending was NOT performed: the user-managed Auth backend refused to mint an agent session. The owner must invoke the scoped action from the preview operations screen; official document IDs and external tax acceptance remain unverified.

## 2026-12-15 — Existing Wafeq draft identity reconciliation
- Complete GET-only invoice enumeration found exactly one reference match, inv_YCQjau2YC8SJG9u8bz7Fs3, in org_jCBmR86vFM3esU. Full readback: DRAFT, amount/balance 250 SAR, tax 32.61, journal null. All requested accounting fields match; provider custom_fields is empty while guardian details remain in notes.
- Audited administrative reconciliation saves the existing operation ID without claiming an owner session, changing source amounts, clearing review, resolving the payment or sending anything. Review reason retained as provider_custom_fields_not_persisted; provider status is available in the owner-scoped existing list.
- Payment d286920e-72be-4245-b6cb-578a10c6b7a1 remains blocked with attempts=0. Provider draft-payment acceptance is unverified; official lifecycle/payment docs describe allocation by invoice ID but do not establish draft acceptance.
- Verification: 9/9 targeted identity/scoped-execution tests passed; live GET-only verifier matched the saved ID/status/250/32.61/balance250 and confirmed payment attempts0, writes0, general postingfalse. Automatic build OK; signed-in user screen was not exercised this turn. Existing database linter findings predate this change.

## 2026-12-15 — Approved guardian-field correction
- GET /custom-fields/ on demo «الراء» returned count0: document values require cf_* definition IDs, not Arabic labels. Added the owner-authenticated «تصحيح حقول ولي الأمر» action for the single linked existing draft; it creates/reuses two SALES TEXT definitions and PATCHes custom_fields only. Amount/tax/balance/source payload and all payment/posting paths stay unchanged.
- Claims/fenced authorization/finish are service-only and require the existing owner MOCK scope. Unknown creation is never automatically retried; another explicit attempt first enumerates definitions, refusing duplicates. The corrected document must remain DRAFT with 250 total/balance, 32.61 tax and no journal before success is saved.
- Actual provider correction was not executed: official auth-session explicitly refused this user-managed Auth project. No substitute owner session was minted. The owner must click the correction action on the existing draft in preview; no invoice or payment was sent.
- Verification: 19/19 targeted tests passed (7 installed-SQL gate/fence tests, 8 provider-transport correction tests, 4 component confirmation/cancellation/delegation tests). These are isolated tests, not live Wafeq correction acceptance. Existing live operation remains needs_review with the linked invoice ID; payment remains blocked/attempts0 and general postingfalse.

## 2026-12-15 — Explicit existing-invoice finalization approval
- The owner approves finalizing only inv_YCQjau2YC8SJG9u8bz7Fs3 (250 SAR) in «الراء» via «اختبار», then sending only existing payment d286920e-72be-4245-b6cb-578a10c6b7a1. Printed guardian details in notes are temporarily accepted; separate-field printing remains OPEN.
- Read-only live checks: invoice DRAFT, total/balance 250 SAR, VAT 32.61, journal null, two separate cf_* values saved. Complete provider-payment enumeration found no matching reference or invoice allocation. Account 116 is a payment-enabled POS clearing asset, not an external MOCK bank. No provider writes occurred.
- Added an authenticated owner finalization action for the linked existing invoice. Service-only exact-scope claim/fence/finish; only PATCH status=FINALIZED, official readback with unchanged accounting/guardian fields and a fully enumerated balanced invoice journal, then audit. A previously finalized result is recovered by read instead of another PATCH. The action never creates an invoice, sends payment or invokes tax reporting.
- The one saved payment now requires the finalized original, exact 250-SAR allocation and complete search excluding any prior invoice payment before dispatch. Unknown recovery remains read-only and saved successes never resend.
- Targeted verification: 33/33 (10 transport/pure, 7 applied-SQL permission/fence, 4 finalize UI, 4 saved-payment execution, 4 prior correction UI, 4 prior single-operation tests); automatic build OK. These are isolated tests, NOT provider execution or authenticated live-screen acceptance. Official auth-session refused this user-managed backend; no substitute owner identity/session was manufactured. Actual finalization/payment/zero-balance/customer-voucher/journal acceptance awaits the owner's UI execution. Existing 1719 database linter findings predate this migration; none were introduced.


## 2026-12-15 — Approved C-Smart canonical reference continuation
- Owner decision at 18:35 UTC: use exact students.csmart_no as immutable group-unique Wafeq student reference; existing wf_student_refs.address only. Applied to test database only. No alternate number, student address column, financial transport, item/branch change or publication.
- Actual data change: 258 existing C-Smart numbers copied to wf_student_refs with duplicate/reserved-number checks, without modifying existing numbers or addresses. Independent readback:258 exact references,0 mismatches,260 students,260 missing addresses,2 missing numbers,2 missing student identities and2 without complete guardian data;0 ready for customer creation,0 verified student links,0 approved service bindings and0 provider contact attempts. Existing contact write scope is present; financial_posting_enabled=false.
- Canonical server-only sync and automatic connected-demo-org insert/update triggers preserve existing addresses; bound C-Smart values cannot be changed/cleared and group duplicate/reuse conflicts are refused. Both old owner and delegated reference-save facades now require the canonical exact value.
- Added explicitly confirmed authenticated-owner contact-only execution: current allowed demo connection plus contacts.write, complete student/guardian/address data, complete provider identity/dual-reference scan, exact legacy missing-field repair, immutable persistent one-dispatch claim, before-request authority/source/field rechecks and verified provider readback/local link. Unknown/rejected runs never auto-resend; existing exact contacts recover by GET/link, never another creation. No actual contact was created because every student's address is missing and agent sign-in is unavailable.
- Service-save responses reread stored dimensions and current connection before reporting persistenceVerified; no service choices/approvals were invented. Existing financial draft/credit simulations and official document controls remain protected; mixed-tax/separate-account and unproven header-credit allocation remain blocked.
- Current official GET:65 items,64 exact approved map matches; actual number/term definitions and four approved branch links remain unchanged; four extra workbook rows retain their explicit course/disabled status. No Wafeq writes.
- Verification:49 targeted new/affected tests pass, including applied ordered SQL via PGlite (canonical persistence, auto-save, immutability, group conflicts, permissions, one-dispatch recovery and data readiness), contact execution with isolated transport, partial legacy repair, exact service-save reread and affected UI/financial simulation rules. Actual app remains sign-in protected; isolated actual-component browser verifies readiness/address filter/locked000158/explicit confirmation/saved link reload without repeated request. These are not live owner-session Wafeq acceptance. Build OK. Agent auth-session explicitly refused this user-managed backend; no session was fabricated.
- Closure remains OPEN pending real addresses, two numbers/identity/guardian data, explicit offered service selections/approval, actual owner-session saves/provider-contact verification and official student document downloads. Financial external execution requires independent approval; courses and mixed-tax accounting decisions remain owner choices. Existing1719 linter findings predate these migrations; none introduced.

## 2026-12-16 — Wafeq phase-two contact address requirement correction
- The approved continuation clarifies that residential address is not a student-link identifier. Contact matching and contact creation now accept a missing address; payloads omit address unless a value already exists in wf_student_refs.address. Invoice readiness still uses the separate address requirement, and the readiness summary continues to count missing addresses explicitly.
- Updated _wf_p2_contact_claim and _wf_p2_readiness: claim checks still require canonical C-Smart, student identity, and complete guardian identity/mobile, while missing address no longer blocks a customer contact. The configured migration tool succeeded and a read-only database check confirmed the new definitions and migration version. The database environment label was not exposed, so its formal test/production classification cannot be independently verified here; no production publication was performed and no provider records were changed.
- Fresh aggregate read for the connected demo organization:260 students,258 exact references,0 internal reference conflicts,260 missing addresses,2 missing C-Smart numbers,2 incomplete guardian records (overlap),258 pass current Rikaz-side contact data/reference/group checks,0 verified Wafeq contact links,0 approved services, financial posting remains disabled. The 258 are candidates only; Wafeq-side duplicate and billing-identifier checks are not complete.
- Affected tests:40/40 pass (contact payload/matching, guarded execution, simulation and canonical reference SQL fixtures). No Wafeq contact or financial document was created. Actual authorized owner-session execution/readback remains unverified.
- Reviewed current public Wafeq API docs; they do not establish the field described in the UI as «معرّف الفوترة», its API property, or searchable/writable behavior. Do not equate it with external_id without a live, authorized organization read and supported API contract. Current existing code still maps C-Smart to external_id and the verified CONTACTS text field «رقم الطالب»; identity-field compatibility remains unresolved.
- Migration linter reported 1,719 pre-existing findings, not introduced by this migration. They remain outside this task and require separate authorization to review.

## 2026-12-16 — Direct phase-two execution and live read acceptance
- Used the configured backend matching connection-test-policy and the existing owner-authorized read fences for diagnostics; no user session was fabricated. auth-session --self refuses the user-managed Auth backend; actual authenticated application saves remain unverified.
- Fresh live GET evidence:4 field definitions (CONTACTS student TEXT and SALES term/guardian fields),3 contacts. All258 complete canonical student candidates are missing in Wafeq;2 are incomplete. Thus no existing matching customer can be linked under the requested one-existing-customer prerequisite. No new contacts, old-contact updates or financial documents were dispatched.
- Current database counts:258 saved student references,0 verified active student links,0 approved service links,0 registered suppliers; financial_posting_enabled=false. The two missing-number synthetic students also lack identity and complete guardian data. Four approved branches and64 exact item identities remain unchanged.
- Existing invoices:3 SENT read successfully; credits/payments enumerate0. Downloaded3 official invoice PDFs under current read fences, validated PDF signatures and parsed each as1 page. This proves owner diagnostic provider reads/download support, not student/family path acceptance or permission to create financial documents. No invoice status/amount/payment changed.
- Closed code gaps: contact matching/preview now scans every contact category and rejects custom-number reservations by another identity or a different nonempty external reference; legacy empty external reference with matching identity remains repairable explicitly. Student link persistence rereads canonical identity/field proof before save and exact contact/number/organization afterward; supplier save likewise verifies exact persisted supplier/contact/organization/revision.
- Billing identifier remains unresolved: current custom fields do not contain that label; current official contacts schemas expose writable code and external_id as distinct properties, which is not proof of the Arabic UI label or an instruction to change an existing code.
- Verification for this turn:37 targeted tests pass across contact execution/matching/read fences/student persisted-link proof/supplier persisted-link proof. Latest application build entry is OK. Browser verifies /app/integrations requires sign-in; authenticated save/reload was not exercised. Final independent counts remain258 references,0 verified student links,0 approved services,0 contact attempts and financial posting disabled.

## 2026-12-16 — Completed authorized remaining student contact execution
- Preserved original71 verified student links. Recovered interrupted unknown outcomes by full provider GET and exact identity/code/external_id/custom-field match, then persisted existing contacts without repeated creation. Sequential continuation stopped on429; the existing contact was read and recovered before completing the remaining55 eligible students with slower requests.
- Final independent read:260 students,261 total provider contacts including3 pre-existing unrelated contacts,258 verified active student links. All258 match canonical C-Smart in Rikaz and all three Wafeq identifiers and national identity;0 proof failures/conflicts,258 succeeded attempts,0 unknown/sending outcomes. No customer was created for the two incomplete students.
- Excluded «طالبة تجريبية 1 – اختبار وافق» and «طالبة تجريبية 2 – اختبار وافق»: each lacks student number, student national ID/iqama and required mobile. Guardian identity is present; no replacement number, identity, mobile or address invented.
- All41 approved service links remain saved and cover current offered sources (39 tuition grade sources and2 base transport choices); no further eligible source links found. Four approved branches and64 verified item identities unchanged. Missing course items are not created; inactive far-transport rows remain untouched.
- General financial posting remains false; provider reads show3 existing invoices,0 credits and0 payments. No financial document created, no phase three or publication. Actual verified-student document read succeeds with0 matching documents; authenticated application-session acceptance was not exercised in this continuation.
- Phase two remains OPEN for the two students' missing data,260 invoice addresses,absent course items,empty supplier registry and independently authorized financial-document acceptance. No app logic changed or unaffected tests rerun in this continuation.

## 2026-12-16 — Direct phase-two closure work, address/course/automation corrections
- Preserved all258 verified student contact links and41 approved service links. Independent final read:258/258 triple identifiers and identities verified,0 conflicts,258 succeeded contact runs,0 unresolved; four approved branch IDs unchanged and financial_posting_enabled=false. Provider documents remain3 existing invoices,0 credit notes and0 payments; none was created or modified.
- Official current invoices_create schema contains no invoice address property or general address prerequisite. Removed the unsupported address blocker from contact/invoice readiness while retaining wf_student_refs.address as optional visible data. A live source preview no longer reports missing address; existing financial policy/source blockers and realSendAllowed=false remain.
- The two course items were found already present when the authorized execution ran: DHB-COURSE-ACH=itm_75NnnDCr8WSoLBFGv6jKJB and DHB-COURSE-APT=itm_ehXGeMMfuYvfVmGgkPFdEf, both active, non-inventory, account417=acc_CLMAoz344Ly9JTdJhveAEq and15% sales VAT=tax_Ykun2b5GEeMZFZTMpvBQ32. The execution reused them after complete GET proof; no item POST/PATCH or external_id/price change occurred. Item-attempt storage remains0. Base64 item identities and FAR transport decisions unchanged.
- Added durable new-student contact outbox and scheduler integration reusing the existing owner-checked actual contact executor. It does not backfill258 existing students, recovers expired claims GET-first, and marks failures review rather than repeating unknown writes. Later guardian-link/data completion can requeue review rows. Live worker claimed0 because no new student was inserted; actual next-student provider acceptance is not claimed.
- Added approved extra-fee service-source mapping for the two exact course names/items only, with account/tax/branch proof and persisted readback. No course link was created because current Rikaz has no approved «دورة القدرات»/«دورة التحصيلي» fee source. Existing41 links were not rewritten. Registered-supplier actual creation now has independent owner confirmation, exact registry identity, durable one-dispatch recovery and verified saved-link readback; registry remains0, so no supplier was created.
- Verification:88 new/affected tests passed, including ordered SQL outbox/item-attempt permissions and replay guards, automatic worker behavior, course accounting/readback, extra-fee service proof, supplier actual create/unknown recovery, contact/invoice/document controls. Latest preview typecheck/build OK. No actual new-student insertion, financial document, production publication or phase-three work. Phase two remains OPEN for actual course fee sources, real supplier records, two incomplete students, next-new-student observation and separately authorized financial acceptance.

## 2026-12-16 — Actual new-student and phase-two acceptance continuation
- Added «طالب قبول وافق 1797404696574» through the real Rikaz single-student screen with C-Smart0004696574 and an existing active guardian (no new guardian-account message). Actual screen result: academic/guardian/account stages completed. The durable outbox used the existing approved owner; one worker run created Customer co_Nue7DWRczxmomvz5GxCFbf and saved the verified link.
- Independent Wafeq/Rikaz readback proves is_customer=true, code=external_id=custom student field=0004696574 and national identity match. Worker replay processed0 and manual execution reused the existing contact; provider contacts stayed262 before/after. Actual reloaded contacts UI shows one row and «تطابق نصي تام للرقم والهوية ومعرّف الفوترة والحقل المخصص». Network-after-write uncertainty remains isolated-test evidence, not a real provider outage.
- Real role checks: owner read/preview, delegated staff read/preview without discount/reference authority, guardian own-child read only; guardian preview, outsider read, other-child read and cross-document download denied. Owner/staff/guardian performed real student-scoped reads (0 current documents). Guardian display of an actual student DRAFT is not observed because none exists; filter tests deny DRAFT/FINALIZED/other-child/branch/organization.
- Fixed proven tax defect: Wafeq returns15% VAT as0.15, previously interpreted as0.15%. Fractional rates now normalize to percentage basis points. Concrete regression:1575 transport→236.25 VAT; existing15% fixtures/inclusive calculations retained.53 affected tests plus18 isolated acceptance checks pass; latest build OK.
- Actual multi-source preview remains blocked by mapping:policy.D18, financial_period_unapproved_or_closed, carry_is_existing_debt_not_new_revenue, missing historic service/enrollment and tax mappings; no bypass or financial write. Persistent isolated acceptance used the actual source amounts: transport1575+236.25 and tuition7500−375=7125, total8936.25 SAR, two distinct verified service items. Repeated/recovered DRAFT kept one document ID and saved/read back one simulation; linked credit on the transport line preserved15% tax, original ID and one recoverable ID. These are isolated results, not Wafeq financial acceptance.
- Existing official provider documents reread:3 SENT invoices250/575/1000 SAR,0 credits/payments;3 official PDFs downloaded and signature-validated. No invoice/status/amount changed. Final independent audit:261 students,259 verified links with259 triple+identity proofs and0 failures,259 succeeded contact runs,41 approved services,66 verified items,4 unchanged branches,financial_posting_enabled=false. Two incomplete students remain excluded.
- Temporary owner/staff/guardian/outsider users, memberships/grants/platform-admin entry and additional guardian link removed; student/contact/original guardian/link/simulations preserved. No real DRAFT/credit/payment, supplier/course fee, branch/item/service change, general posting, publication or phase three. Phase two remains OPEN pending independent financial authorization, actual source/policy readiness and real financial/family-DRAFT acceptance.

## 2026-12-16 — Native line-discount correction and actual-source proof
- Fresh actual-source audit found27 non-carried250-SAR uniform obligations dated2026-12-14 and one2400-SAR non-carried transport obligation without a due date, belonging to another student/year. No same-student/year/term group has two dated eligible sources, and no active sf_applied discount exists on these non-carried sources. No source, fee, discount, customer, service, branch or old invoice was changed.
- Current official invoices_create schema defines native line.discount as a numeric percentage and has no line discount_account property; discount_account belongs to the document-level discount when applicable. Removed the incorrect native-line account blocker. Saved Rikaz source discounts still require their approved upstream account mappings, and mixed-tax discounts remain on their own service lines.
- Actual uniform obligation f5cc6afa-e574-4a19-a739-6dbe998d45ac passed a DRAFT-only isolated preview with an explicitly unapproved10% test discount:250 gross,25 discount,195.65 net,29.35 VAT,225 total. One synthetic document ID was saved/read back/replayed, while a changed20% request was refused. This is persistence evidence, not an approved discount or a qualified multi-line invoice.
- Verification:53 affected tests pass; latest build/typecheck is checked separately. Independent provider reads remain3 previous invoices,0 credits and0 payments;259 verified student links,41 approved services and financial_posting_enabled=false. The temporary owner was deleted. Signed-in browser recheck was unavailable on the user-managed Auth backend; no session was fabricated.
- Phase two remains OPEN. A real multi-line discounted invoice requires an actual second eligible source for the same student/year/term and actual approved service-specific discounts. Any provider financial document still requires separate explicit approval of the exact qualified preview.

## 2026-12-16 — Evidence-only 2027/2028 academic continuation
- Re-audited all 195 active original students without placements. None has an enrollment, student-placement audit event, promotion item, withdrawal or grade-linked fee obligation. Existing placement audit events cover 63 other students, not this cohort. The only uploaded XLSX teacher report belongs to «ابتدائية الضاحية الأهلية» and contains employee contact data, not girls-school grade rosters, subjects, loads or assignments. No grade was inferred and no additional student was placed.
- Copied only verified school records into target year 7c8b1afe-ed01-46a8-b9c5-ce1d1ac79c05: two teacher loads (21 weekly/5 daily), three middle-school English courses (four weekly periods each), and three approved assignments for teacher 4315ac23-448e-4989-bcbf-7af82bf15b05. The four source courses and16 source slots remain unchanged.
- Created inactive draft timetable c096e432-f345-4800-b185-ade5738df1c2 for the target first term with12 slots copied exactly from the prior active school timetable for matching grade/section names. The guarded owner-authorized transaction called the server timetable validator and would have rolled back on any slot, teacher, load or weekly-count error; it completed successfully. Independent reads confirm three courses/three approved assignments/four slots each, two loads and12 draft slots.
- Final counts remain258 original students and51 target-year active placements. The draft is not a complete school timetable: primary subjects, other middle-school subjects, their weekly plans and teacher assignments are absent from actual source records, and the195-student grade roster is still missing. Nothing was published and no financial/provider document or role permission changed.

## 2026-12-16 — Additional sections and explicitly fictional target-year tuition
- Added one second section for each of the nine target-year grades at capacity30; independent readback confirms18 sections and540 seats. No student was moved or assigned to an unknown grade.
- Updated the nine approved target-year tuition setups to explicitly fictional amounts requested by the owner: SAR1000 per term for six elementary grades andSAR1200 per term for three middle grades, with notes identifying them as fictional. Existing financial history was not repriced: all51 target-year placements and51 obligations totalingSAR397500 remain exactly unchanged.
- Full placement and timetable completion remain pending explicit confirmation that arbitrary grade assignments and invented course/teacher plans may also be synthetic. The12-slot evidence-backed timetable remains an unpublished draft; no provider document, publication or role permission changed.

## 2026-12-16 — Approved synthetic placements and full academic plan
- Following explicit owner approval for synthetic grade distribution and subject/teacher planning, placed the remaining195 active original students deterministically by C-Smart order into the least-filled available target sections. Existing51 placements stayed in their original sections. Independent readback:246 active placements across18 sections, every section within capacity30; section populations are12/13 except the preserved30-student second-elementary and21-student second-middle first sections.
- Automatic first-term obligations:195 new fictional rows (135 elementary×SAR1000 plus60 middle×SAR1200=SAR207000). Target totals are246 obligations/SAR604500, while the51 original obligations remainSAR397500. No provider financial document was created.
- Built a synthetic plan of35 weekly periods per section:11 subjects,186 courses and186 approved assignments. Added27 teachers explicitly named «معلمة تجريبية 2027/2028 - NN», each with weekly30/daily7; their assigned loads do not exceed30. The documented English teacher covers six middle sections at24 periods with daily5. Existing three English courses/assignments and12 draft slots were retained.
- Two failed plan attempts (ambiguous SQL alias, then a detected35>30 load caused by non-divisible weekly allocation) rolled back completely. Corrected per-teacher course-count allocation succeeded; independent reads confirm186 courses/assignments,27 new synthetic teachers and35 periods for every section. No placement, fee or role permission changed during the plan correction.

## 2026-12-16 — Complete validated synthetic timetable, unpublished
- A sequential slot-placement attempt stopped at a course with no conflict-free position and rolled back completely, retaining12 slots. Official generation run346ee485-83c7-4ad3-b32f-fad51a2042bc then captured the server input hash. The repository deterministic constraint solver returned done with618 new slots in118ms/767 nodes; independent model verification over618 new+12 kept slots returned0 errors and0 incomplete courses.
- Applied the exact result through tt_gen_finish(done) and tt_gen_apply. The server rechecked the input hash and every inserted slot; the run is applied. Server tt_validate returned no issue. Independent SQL reads confirm630 slots, exactly35 for each of18 sections,0 section conflicts,0 teacher conflicts,0 weekly overloads and0 daily overloads.
- Timetable c096e432-f345-4800-b185-ade5738df1c2 remains status=draft,is_active=false,published_at=null. Final academic totals remain246 active placements,246 obligations/SAR604500,186 courses/approved assignments. No provider financial document, application publication, role grant or current-year activation occurred.

## 2026-12-16 — Unified Wafeq phase-two review (not closed)
- Retained258 verified links/excluded two incomplete students without deletion; preserved41 services/four branches/three historical invoices. Items(3):64 base+ACH/APT verified; two inactive FAR remain absent; blank-SKU uniform is outside the workbook map. Address count0/259; group supplier registry0.
- Fixed read-only `_wf_p2_read_check` for payments+journals. Real linked-student statement=matched0.00/zero movements and document read=zero rows/paymentError null, provider writes0. Added statement/settlement/sibling tests; affected Vitest20/20 and release prerequisites29/29 passed.
- GitHub replay logging/data-operation declarations added but no successful post-fix GitHub run yet. Eighteen-case matrix is in RIKAZ-WAFEQ-PHASE-2-REPORT.md. No real financial send, general posting, publication or phase-three work.

## 2026-12-16 09:41 — Final tax decisions and isolated closure work (still open)
- Read current test data rather than reinitializing it: target-year transport prices2400 round-trip/1575 one-way and automatic tuition sibling5% exist. All246 target tuition obligations have null due_date; corresponding price due1/due2 are also null. Student وسن/C-Smart5158 has1000 tuition, no transport subscription/obligation and no applied discount. No new fee, student, item, transport enrollment or provider document was created.
- The initial attempted separate D05 service-policy insert was refused by overlapping-mapping protection, leaving no new row. Updated the existing D05 policy through the owner-checked RPC instead: retained its ID, existing uniform item, effective interval and old-year treatment; added pricing_by_year for2027/2028 (tuition exclusive; transport/extra inclusive). Fresh actual application preview confirms TAX_EXCLUSIVE and removal of the D05 blocker. D18/date/tax-identity blockers remain.
- Mixed pricing previously rejected a tuition-exclusive/transport-inclusive invoice. It now normalizes only the provider document to exclusive values, preserves source/display prices and native service-line discounts, and refuses any cent-loss unit/VAT conversion. General transport VAT no longer depends on citizenship; tuition still requires verified eligibility and the approved education rate/reason.
- Real GET confirms the same Wafeq contact co_5Ucesra4HfZmntefsXEdrU and code/external_id/custom number5158. Real student statement matched0.00 from0 journal lines; documents0/credits0/payments0 with paymentError=null. Selected student has0 linked identity files and no recorded tax verification; all246 target students are tax-unverified. No nationality was guessed from an ID prefix or file name. Optional wf_student_refs.address remains empty0/259; active group supplier registry0.
- Authenticated GitHub log from existing workspace connector identifies failure at20261215081021: empty closed replay has no bank-test install identity. Added a hash-pinned QA-only marker before that migration, ready=false, refusing a live container or active production connection. Historical migrations/runtime gates are unchanged. Retained PostgreSQL diagnostics and public failure annotation. No post-save green run is yet observed; the ordinary save-triggered GitHub check must verify the correction.
- Signed-in browser check was refused by user-managed Auth; no session or account was fabricated. Tests are tracked in the report; financial acceptance remains simulation/read evidence, not real provider creation. Phase two remains OPEN; no publication, posting enablement or phase three.

## 2026-12-16 10:15 — Approved existing250 payment, actual single-send result
- Fresh complete payment enumeration proved no receipt for the existing collection b76d5167-cc61-422e-b43c-36784d8a83c4. Existing operation d286920e-72be-4245-b6cb-578a10c6b7a1 retained its ID, reference, idempotency key and first failed attempt; narrow owner-approved requalification retained the entire previous row in immutable audit, refreshed the current mapping snapshot and added the already-proven invoice contact. Service-only dispatch consumed approval20261216T1015Z once; the database forbids another sending attempt. Six new isolated acceptance tests passed; previous unaffected suites were not rerun.
- One POST /payments/ at10:20:20 returned201. The existing scoped worker completed as succeeded; receipt pay_DgB595ZWAUND7roCvKxSBB and journal jou_aJfkz6TgfSRbiM4WruNut5 were reread from Wafeq. SAR250 went to the unchanged POS collection account acc_gsscEKbWX6kAjStPXz7rWM and allocated wholly to existing SENT invoice inv_YCQjau2YC8SJG9u8bz7Fs3. The invoice balance is now0. A second complete GET enumeration found exactly one matching receipt; no second send occurred.
- Receipt-save trigger persisted the same Wafeq ID on the original sf_collections row, accounting_confirmed=true, and emitted payment.receipt.saved. The ordinary finance balance reader returned gross/net250, cash/recorded250, remaining0 and credit0. Official receivable-account lines are original invoice+250 and receipt−250, net0; the receipt journal separately debits the existing POS account250 and credits receivables250.
- The selected legacy synthetic student is630090f1-9b34-45bd-8295-f7500a9ee55c, already linked to co_6An5hYk3qj8C7TEEfJzdQ2 but with verified_at/wafeq_organization_id absent and no C-Smart/ID. Therefore the stricter phase-two official statement/document view still rejects the link; its authorization/identity guard was not bypassed, and the student was not relinked. The original collection's stored status remains pending_accounting with accounting_confirmed=true; no separate accounting-status procedure or policy was altered. The existing ordinary finance balance and official invoice/receipt reads were verified; no signed-in browser/PDF acceptance was claimed.
- No new collection, invoice, student, customer, item, branch/service link, general posting, publication or production change. Approval is exhausted; any further provider POST is forbidden under this approval.

## 2026-12-16 10:30 — Current receipt display and ordinary collection repair
- Fixed missing verification metadata on existing link375f4945-81ef-493c-a58e-d3ab37b6686b after fresh GET proof of contact co_6An5hYk3qj8C7TEEfJzdQ2, posted receipt pay_DgB595ZWAUND7roCvKxSBB and the existing PAID invoice. Existing operation/collection/source/dependency and unique contact ownership matched. Only verified_at and wafeq_organization_id changed; audit student.legacy_link.verified preserves the previous row. The student still has no C-Smart/national ID; none was invented.
- Actual shared server reads now show the existing receipt and PAID invoice, paymentError=null. The statement previously summed all contact-tagged revenue/VAT/bank lines, which could falsely clear an unpaid invoice; it now uses expanded official ACCOUNTS_RECEIVABLE definitions within the same student-scoped journal read. Actual statement has exactly2 receivable movements: invoice250 then payment250, closing0.00. Contact/branch/currency and fresh-link checks remain. No broader account-read grant was added.
- Actual official receipt download succeeded:1-page PDF,163827 bytes, PDF signature/text verified including250. Shared WafeqStudentInvoices component tests exercise scoped receipt/detail rendering, prepare-before-click and the print callback. The original stored receipt ID is exposed on the collection. Deferred local receipt issuance retains an already-verified Wafeq receipt rather than treating the payment as failed.
- Ordinary sf_collect completion and sf_transfer_decide approval now notify the existing authenticated worker through processRecordedStudentCollection. Posting=false returns queued without staging/sending; already-confirmed250 returns the existing ID. Future authorized immediate execution targets only that collection graph, not the entire backlog. Unapproved bank/bank-matched sources never freeze a pre-approval operation snapshot. General outbox reads use stable paging beyond the old50-event window and expose event-specific issues. Terminal sends remain blocked and unknown operations remain read-only recoverable at the attempt ceiling.
- Collection transport/receipt failures retain the original request key and saved ID. Lost collection responses first query the original key; an empty read after a lost response remains unknown because the first transaction may still commit. Only a definitive PostgreSQL refusal or the found original row resolves it; unresolved results disable another recording until a positive read. Receipt reload is read-only, never another sf_collect. No ordinary-method approval was added; bank review and bank matching remain mandatory.
- Local affected acceptance:81 unique TypeScript tests passed (worker/source, permissions, handoff, statement, paid/family isolation, receipt/print component);5 new isolated replay tests passed, exercising all9 pinned historical data blocks and refusing live/nonempty/changed-hash inputs. Full authenticated browser acceptance was unavailable: the existing auth-session command explicitly refuses user-managed Supabase; no account/token was fabricated or requested.
- GitHub actual latest prior check:run49774545321,commit edcd4705b,failed at cloud replay version20261215095905; subsequent checks skipped. That fixed test-data reconciliation expects a populated test connection, incompatible with an empty replay, as do8 later academic test-data blocks. Added empty_data_replay.py: exact version/source hashes, empty/closed/network-none QA installation only; omit execution of those pinned data blocks while retaining schema statements and exact ORIGINAL migration ledger bytes. Historical migrations/live behavior are untouched. Five safety tests passed; a full Docker/GitHub replay of the amended candidate is not yet confirmed (Docker is unavailable in this sandbox; new GitHub check follows platform code sync). No green GitHub result is claimed.
- Existing150 collection7e38dc7d-7463-477e-b252-ca521373bf42 remains blocked: obligation6afb01b1-667b-4b36-ab4f-24c44a262e65 has no linked invoice, and full official invoice reading found no exact source-reference match. It is not a qualified additional send candidate. No new collection/invoice/student/contact or financial provider write, no250 resend, no general posting or publication occurred. Final automatic financial acceptance remains untested/unapproved, so activation is not signed off.

## 2026-12-16 11:48 — Independent collection acceptance (not closed)
- Cash50bc0aa9-893e-473f-94da-26a683092529 belongs to فايزة ابراهيم حسين البغيل, Dahia girls,200SAR/2026-12-16,request29ddaf62-dc7f-4d37-8f50-dea4f9841cde; collection pending_accounting/unconfirmed. Event59424922-115f-4796-8987-046052abe631 remains one blocked outbox/attempts0, no payment.create. No outlet or method ID; tuition4c9c894c-98d4-4066-8590-eb404ea79ce8 is1000 in2027/2028 with null due_date. Complete official reads find no source invoice/payment. D18 effective interval is only2026-12-14; no payment.cash mapping or cash outlet/account exists. These are actual missing inputs, not corrected by changing dates or inventing an advance.
- Mada7e38dc7d-7463-477e-b252-ca521373bf42 is150SAR/2026-12-14 for existing synthetic student5a055a4b-ec58-4286-8806-666fdded1f57. Retains method6e43a38e-b75b-4f05-aea1-89d68e22ed9b/outlet2ae3f538-960c-4b96-8a8e-c342604ed678/account acc_gsscEKbWX6kAjStPXz7rWM. Official account GET proves code116, payment enabled/posting true. Original250 obligation6afb01b1-667b-4b36-ab4f-24c44a262e65 is dated2026-12-14 but no linked/exact-reference official invoice exists. No send/reclassification.
- Proven new channel defect: method grant inserted broad outlet membership, exposing other absent-restriction methods. Fixed exact method grant separately in discovery/collection, preserving all old memberships. Outlet facade formerly accepted any active group member; it now checks non-family branch membership and retained grants on a move. Test migration20261216115217 succeeded without new linter findings;1719 pre-existing findings remain deferred under the owner constraint.
- Proven recovery gap: after a lost collection response, positive original-key lookup displayed only an ID without resuming handoff or refreshing balances. Recovery now calls the existing authenticated handoff, reads the original receipt and invalidates SF/Wafeq queries; never records again.
- New isolated normal-screen tests cover actual cash/mada/bank RPC routing and original-key recovery; SQL channel tests cover exact-method access, revocation, invalid branch/family grants and atomic failed moves. Three new PGlite cycle cases use a separate database and actual sf_collect/sf_transfer_submit, asserting one collection/allocation/event/receipt per replay, unchanged request snapshot, correct decreasing balance, and review only for bank. Final44 affected component/policy/handoff tests plus3 isolated cycle tests passed (47 total); existing39 unrelated cases skipped for the cycle run. Latest platform build OK; git diff --check passed.
- Browser1280x1800 cash and390x844 mada actual StudentFinance+ConfirmHost: one stubbed collection each, original source/outlet/method/key preserved; failed channel read zero collection requests. All external services blocked. This is isolated UI evidence, not authenticated live user acceptance. Auth-session explicitly refuses user-managed Supabase; no fabricated account/token or requested credentials.
- Existing250 GET-only: saved receipt pay_DgB595ZWAUND7roCvKxSBB remains confirmed, official PDF163827 bytes, student statement two receivable movements+250/−250,closing0.00. Provider financial writes0; no new current student/invoice/collection/configuration data, posting or publication.
- GitHub48e5488a1 run49788305683: cloud replay success at11:54:25, VPS replay running at11:56; no failure or green final candidate is claimed. Final amended candidate requires a fresh successful run after platform sync. Phase two remains open pending that result, qualified real inputs, specific send approval and live-user printing acceptance.

## 2026-12-16 11:23 — Six-task ordinary collection / methods closure order
1. GitHub7054778 actual run49783528818: cloud and VPS schema replays PASSED; financial acceptance FAILED. Downloaded the existing release-candidate artifact and read postgres-error.log: duplicate key bank_test_environment_pkey(id=true). bank_finance_setup.py now preserves the existing project marker with an upsert only after closed qa_root/network-none/synthetic-org checks, without modifying runtime functions. Four Python guards pass. A full amended GitHub run cannot be observed until platform sync; green is NOT claimed.
2. Actual latest group cash collection50bc0aa9-893e-473f-94da-26a683092529 = SAR200,2026-12-16, ordinary student. One collection_record event59424922-115f-4796-8987-046052abe631; sf_outbox blocked/attempts0; no payment.create operation. Original payload has no method_id/outlet_id; current snapshot has no cash payment account. Source allocation is tuition obligation4c9c894c-98d4-4066-8590-eb404ea79ce8 for2027/2028,amount1000,due_date null. Complete official reads find no invoice for that source and no payment for that collection. Preview blockers: policy.D18/financial period closed, payment.cash mapping missing, invoice dependency unresolved, paid_through_account absent. Posting remains false. It is invoice settlement, not a proven advance; no reclassification, source edit or send occurred. Existing150 remains mada, not cash, with its unresolved invoice dependency preserved.
3. Existing five methods and sole POS outlet retain IDs/names/base methods/branches/accounts; no method, outlet, link, user grant or economic row was created or changed in current data. Added configuration schema only (six categories,type,network,provider,settlement days,due terms) and method+outlet staff lists. Owner facade is existing sf_outlet_save; new internal writer is service-only, table denies direct authenticated access. Grants validate group/branch membership; ordinary collect permission remains mandatory, owner access retained. Existing outlet joins are preserved during edits so method restrictions do not disappear. Method snapshot is a separate collection column, never a modification to original request payload/retry identity. Explicit incomplete selections are rejected on the server. New linter issues resolved; remaining1719 findings predate this task and were not expanded.
4. Existing «وسائل القبض والتسويات» now mounts CollectionChannels with method/outlet editors and method-specific staff search/multi-select. Advanced matching/tariffs/test tools remain collapsed, not deleted. Custom name required; category-dependent fields distinguish network/provider from outlet. Ordinary CollectDialog waits for scoped channels, blocks read failures/configured-empty lists/stale explicit choices, and does not silently fall back. Bank transfers alone keep accountant review. Cheques/COD/deferred require actual collection confirmation+reference before recording; setup alone is not external integration. Handoff now explains disabled posting/bank review/unconfirmed receipt without asking for another payment.
5. Actual GET-only existing250 acceptance: receipt pay_DgB595ZWAUND7roCvKxSBB visible; saved collection ID/accounting_confirmed retained; existing PAID invoice balance0; exactly2 receivable movements +250−250,matched0.00. Official PDF downloaded163827 bytes; already-accounted handoff returns same receipt without staging/sending.83 affected TypeScript tests PASS: method authorization/configuration/idempotent source, normal handoff, bank-only permission, partial and advance source, unresolved invoice refusal, sibling-only recovery,1000−20−3=977, receipt persistence/detail/print callbacks and scoped worker. Four Python setup guards PASS. Desktop1280×1800/mobile390×844 browser checks exercised actual CollectionChannels with intercepted synthetic RPC data: dynamic fields, required save disabled, no page overflow; screenshots checked. This is isolated UI evidence, not authenticated live acceptance. Browser auth-session explicitly refused user-managed Auth; no new account/token was fabricated. Preview checks report build OK.
6. NOT CLOSED / NOT ACTIVATION-READY: qualified actual cash source needs approved cash outlet/account, existing issued source invoice, actual period/due setup, and separate financial-send approval. No new current student/invoice/payment/financial document was created; no250 resend, no posting activation, no publication, no phase3. End-to-end normal-screen external payment, real deferred settlement/advance allocation/sibling bank posting and physical print remain untested. GitHub full amended candidate result remains pending platform sync; fixed prior failure is not a green result.

## 2026-12-16 12:00 — Final phase-two order, independent acceptance completed; NOT CLOSED
- Started from87eeea72b. Read GitHub49791237572 twice during independent work: exact candidate SHA87eeea72b0d5cd622a1a69ac680c1f22a1a78a56; guards, transactional/concurrency/backup and MCP checks passed; cloud replay remains in_progress, following steps pending, no proven failure to repair or rerun. Final green is unverified.
- Enumerated all21 existing group collections and all official invoices/payments using GET-only provider transport. No unaccounted collection has a qualified source preview. The only existing invoice-source match belongs to the already-paid250 receipt, never a resend candidate. No inferred customer/amount/date match was used to relink a different obligation.
- Cash200 collection50bc0aa9-893e-473f-94da-26a683092529: date2026-12-16 unchanged; method/outlet IDs null; no cash account mapping/outlet; tuition obligation4c9c894c-98d4-4066-8590-eb404ea79ce8 (1000SAR,2027/2028) due_date null, no linked or exact-source official invoice. Approved D18 only2026-12-14 does not cover payment date. No approved data exists to complete these links; no historical edit/new invoice/advance reclassification.
- Mada150 collection7e38dc7d-7463-477e-b252-ca521373bf42: date2026-12-14 within D18, preserved outlet2ae3f538-960c-4b96-8a8e-c342604ed678 «جهاز نقاط بيع تجريبي – الراجحي»,method6e43a38e-b75b-4f05-aea1-89d68e22ed9b. Fresh official account GET confirms account116 acc_gsscEKbWX6kAjStPXz7rWM «وسيط تحصيل أجهزة نقاط البيع - الراجحي», payment_enabled/posting true. Original dated250SAR extra obligation6afb01b1-667b-4b36-ab4f-24c44a262e65 has no linked/exact-source official invoice. Sole preview blocker invoice_dependency_unresolved; no guessed link or advance.
- Extended only3 existing channel-cycle cases in student-finance.test.ts (39 unrelated successes skipped). Cash/mada/bank actual SQL paths each retain one collection/allocation/event/receipt and original request payload; bank alone opens review. Reopened a dumped isolated PGlite database, recovered the same committed request through authorized sf_get, verified statement closing900/800/700, refused guardian collection and unrelated-child disclosure, and verified no second row. All3 extended tests passed. No current app database financial writes.
- Browser actual ReceiptButtons + StatementButton consume the receipts/finance results from those same3 isolated cycles, not invented receipt snapshots. Six print-button clicks opened student-specific rendered print documents; all6 A4 PDFs are one page and contain the correct student; representative receipt/statement images were visually checked. This verifies printable document delivery, NOT physical printing or an authenticated live end-to-end Wafeq issue. External services blocked. auth-session --self explicitly refused user-managed Supabase; no fabricated account/token or new test user.
- Existing250 receipt pay_DgB595ZWAUND7roCvKxSBB re-read visible, official PDF163827 bytes/1page/250 amount, statement exactly+250/−250=0.00. Source collection retains saved receipt; provider financial writes0; general posting false. No re-link/re-send/new financial transaction/publication/phase3.
- Evidence under /tmp/wafeq-final-1200/{read.json,receipt.pdf,cycles.txt,*-cycle.json} and /tmp/browser/final-cycle-print/{out.txt,*-receipt.pdf,*-statement.pdf,*.png}. Current blockers exceed send approval/live operation testing: no qualified unaccounted existing source, missing real cash setup/invoice/period, missing mada source invoice, and final GitHub success pending. Phase two remains OPEN.

## 2026-12-16 13:20 — GitHub run 49792958820 (8d2d21952) failures fixed
- wafeq-financial (lines 33, 93): fixtures predated the fbab70868 student-contact guard (no student_id / linked_student_customer). Fixture now carries a linked contact; guard unchanged; new test proves another student's, unlinked or contactless customer still blocks with payment_contact_mismatch.
- ws21 i18n (line 13): KIND_LABEL proxy (extra-fee support, 1bd6dff38) had no ownKeys, so spreading/enumerating it was empty. Added ownKeys/getOwnPropertyDescriptor over the base kinds; translations unchanged.
- Local: the 3 tests pass; full suite 277 files / 2293 tests pass. No payment, invoice or runtime data touched; no publish/posting.

## 2026-12-16 16:46 — Follow-up GitHub run 49806754323
- Confirmed candidate 41cf35c2c: all 2293 unit tests passed on GitHub; the remaining failure is TS7022 on pagination URL locals in wafeq-invoice-fields.server.ts:55 and wafeq-invoice-finalize.server.ts:64.
- Added explicit URL types to break circular control-flow inference through the reassigned pagination URL. No runtime behavior, contact authorization, translation or financial data changed. Final remote success remains pending a post-save run.
- Verification: targeted129/129 pass; full suite2293 tests in277 files pass (existing8 tests/2 files skipped); latest platform build OK. No financial acceptance outside the requested suite, runtime data write, provider send or publication. GitHub starts the new candidate after platform sync; no new run was observed before the closing reply.

## 2026-12-16 16:55 — Attached final closure order, independently executable work completed
- Confirmed GitHub49851195253 targets a5db9ff8207f4535cf6e586c4a56b0807d05faa1. Revisited after independent work at17:03: guards/transactions/MCP/cloud replay pass; VPS replay still running, subsequent checks pending. No new failure is proven and no duplicate workflow run was triggered.
- Fresh authorized test-only reads:21 collections;3 official invoices (250 PAID balance0,575/1000 SENT);1 existing250 receipt pay_DgB595ZWAUND7roCvKxSBB with original source b76d5167-cc61-422e-b43c-36784d8a83c4, exact allocation250. All other original obligation references have0 exact provider invoice matches. Saved150 operation blocked/attempts0; saved250 succeeded; no unknown payment operation. No candidate can safely be sent.
- Cash200 retains16Dec, no method/outlet/account, tuition1000 source due_date/invoice null, D18 only14Dec. Mada150 retains14Dec, existing POS outlet2ae3f538-960c-4b96-8a8e-c342604ed678, account116 acc_gsscEKbWX6kAjStPXz7rWM (live GET is_payment_enabled/is_posting true), original250 extra-fee obligation6afb01b1-667b-4b36-ab4f-24c44a262e65 has no linked/exact-source invoice. No historical edit/guessed link/advance/new financial record/provider financial send.
- New fallback test wafeq-final-synthetic-scenario.test.ts passed once after fixing its own initialization timeout/Node Blob environment. Synthetic100 cash, linked synthetic1000 invoice/contact/outlet/account and period16Dec; shared preflight, isolated worker commits once then loses response; PGlite dump/reopen/read-only recovery twice retains one receipt, statement1000−100=900. Network spy0; providerAcceptance false. This complements rather than reruns existing SQL/channel/permission acceptance.
- Local browser actual compiled ReceiptButtons/StatementButton consume that same fallback: desktop1280×1800/mobile390×844 preview,4 actual print-button popups,4 A4 PDFs each1 page/correct synthetic student. Egress blocked; screenshots viewed. This is printable document delivery, not physical printing or live authorized Wafeq issuance. auth-session --self refused user-managed Supabase; no account/token fabrication.
- Evidence: /tmp/wafeq-1655/{read.json,scenario.json}, /tmp/browser/final-fallback/{out.txt,*-receipt.pdf,*-statement.pdf,*-preview.png}. New synthetic fixtures never entered actual accounts. Shortest actual-readiness path is a verified original invoice for existing150; current read proves absence, so creating one would require a separately authorized real invoice, not this order. Cash also requires approved real cash setup/period inputs. Phase two remains OPEN pending data, final GitHub and authorized live acceptance.

## 2026-12-16 17:22 — Comprehensive sections09/10 final acceptance cycle
- Requirement register: prior valid evidence retained as PASS; no unaffected acceptance suite was rerun. Newly reproduced UI defect FAILED→fixed: CollectDialog kept its request key/unknown state only in memory, so a reload after a lost response could present a new recording form. A scoped transient session record now restores the original key and uncertain/recorded state, blocks submission until reload-safe recovery is available, resumes the same handoff/receipt, and clears only when the user finishes. No economic/server policy changed.
- Affected UI evidence: new unmount/remount test proves the exact original request key is queried and only one sf_collect plus one handoff occurs. sf-ordinary-screen8/8 and sf-channel-policy23/23 (31 total) pass; typecheck and diff checks pass. New SQL-isolated cases separately prove electronic cheque, COD and deferred each refuse missing confirmation/reference with zero rows, then accept only confirmed+referenced evidence. Existing five methods, one POS outlet, one outlet-method link and one user grant remain unchanged.
- Actual channel/account reads: five original methods and the existing POS outlet remain. Active local bank accounts exist but all connection_status=not_connected; the POS outlet retains its existing local bank-account link. No cash outlet/payment.cash mapping exists. Official account reads verify116 acc_gsscEKbWX6kAjStPXz7rWM payment-enabled/posting OTHER_CURRENT_ASSETS,525 acc_8KyNrkSfLHrrQZzNLmB999 posting EXPENSE,218 acc_YcdkCbVz3mM9aCADCXtb7w posting VAT. No account/method/outlet/bank configuration was changed.
- New1000/20/3/977 full isolated cycle in scripts/sf-phase2-pos-977-rollback.sql: actual sf_collect and sf_pos_settle, one collection/receipt/settlement and replay identity. Student recorded1000/remaining0/credit0 before and after settlement; saved gross1000, fee20, VAT3, net977. Worker journal has exactly525+20,218+3 with documented purchase tax,116−23, balanced sum0. No wf_operation/provider write; posting=false. Final rollback read proves0 fixture collection/obligation/settlement/tariff rows. Earlier fixture-setup attempts rolled back on uniqueness/channel/value assertions; only the final corrected acceptance is PASS.
- Fresh GET-only mada150: collection7e38dc7d-7463-477e-b252-ca521373bf42, dated250 obligation6afb01b1-667b-4b36-ab4f-24c44a262e65, collected150, expected source remainder100. Complete provider enumeration finds no exact original invoice; payment preview retains only invoice_dependency_unresolved. Source-backed DRAFT preview (not sent) has contactco_LUQLd6yRZfNprVNVjDpfCy, branchbr_PXkHQUgRqcUirChVrviAuL, account415 acc_4jk9zHBwUHGyipVVqo6jDm, itemitm_oQfWDYwGEPUPBDPfpRBnPa, tax15% tax_Ykun2b5GEeMZFZTMpvBQ32, gross250/net217.39/VAT32.61 and invoice date/due2026-12-14. It is BLOCKED, not send-ready: student number, national identity and mobile are missing and the existing contact link lacks required verified reference evidence. No invoice/customer/link was created or changed.
- Fresh cash200: collection50bc0aa9-893e-473f-94da-26a683092529 retains2026-12-16, no outlet/method/account, tuition1000 source4c9c894c-98d4-4066-8590-eb404ea79ce8 has null due_date and no exact invoice. D18 remains approved only2026-12-14; blockers are policy.D18/period, payment.cash/account, invoice dependency and paid_through_account. No historical date/period/source edit or advance conversion.
- Existing250: complete provider read still has exactly one pay_DgB595ZWAUND7roCvKxSBB allocating250 to inv_YCQjau2YC8SJG9u8bz7Fs3; invoice PAID/balance0. Saved operation succeeded/attempts2; no POST/resend. Prior official-PDF and isolated print evidence retained; signed-in live/physical printing remains BLOCKED because user-managed Auth cannot mint a session.
- Candidate result: all21 existing collections and current invoices/payments were checked; no unaccounted collection has an exact linked original invoice plus complete source/outlet/period/verification evidence, so zero qualified real-send candidates. Shortest path is completing the150 student's real reference/identity/contact verification and approving its exact250 DRAFT preview; after an issued original invoice exists,150 remains a partial allocation with expected remainder100. This needs specific owner approval for the financial document and later payment, not performed here.
- GitHub: prior a5db9ff82 run49851195253 completed cancelled after supersession. Current58b197afb run49854202678 has application guards/transactions/MCP/cloud replay PASS; VPS replay remains in_progress with later checks pending, no proven app failure. VPS/Docker/hosting work stays assigned to Codex and untouched. Final new candidate requires its own remote success; phase two remains OPEN.

## 2026-12-16 18:09 — Independent collection approval preview
- Owner explicitly superseded the old150/200 focus: neither collection was modified. Fresh complete Al-Raa invoice enumeration has250 PAID0 and575/1000 SENT unpaid. There are no linked sf_obligations in the target school; the two unpaid invoices belong to legacy synthetic guardian contactco_gDepxGe7whRnbwA8sSGx8C with no student link. No name-based attachment or replacement contact was made.
- Prepared offline independent synthetic preview SYN-P2-20261216-01: proposed student «طالبة اختبار التحصيل المستقلة», invoice250 inclusive15% (217.39+32.61), existing active uniform item/account415, one proposed100 mada payment on verified payment-enabled account116 and existing POS outlet, expected balance150. The proposal stores no government identity/mobile fiction, student/collection/provider document IDs remain null and payload IDs are explicitly unresolved placeholders. This is preparation, not a created/verified case or an eligible send.
- Fresh GET verified account116, active itemitm_oQfWDYwGEPUPBDPfpRBnPa/revenue account415, SALES rate0.15 and current contact fields. Tax-rate detail endpoint404 was replaced by the official complete list, without changing application code or provider data. Current D18 remains approved only14Dec, so proposed16Dec requires explicit scoped period approval; no backdating or policy change.
- Ran the new offline preparation through shared invoice/payment contract validation and saved a hashed frozen proposal in scripts/fixtures/wafeq-independent-collection-preview.json. No old acceptance tests rerun, new current DB rows, contacts, invoices, collections, provider writes, general posting or publication. Actual receipt/statement/print acceptance waits for exact fixture/invoice and later send approval; previous250 evidence is not a new end-to-end test.

## 2026-12-16 18:14 — Existing student replaces cancelled synthetic proposal
- Cancelled SYN-P2-20261216-01; removed its generator and frozen proposal and superseded roadmap/memory. No synthetic student/contact/financial document was ever created by that proposal.
- Selected existing non-synthetic Aryam10021, student9ff7971a-c01c-4fa8-b50f-62336f4b9b8e. Current phase2Students/read and complete contact scan verify all required student/guardian/mobile fields and exact number/code/external_id/CONTACTS custom field plus national identity, contactco_h3SnzgGdRo695Uq4PtShck. No personal identity/mobile values are committed to the replacement fixture. Existing unrelated700 mada collection is not a payment on the selected obligation and remains untouched.
- Approved existing uniform fee d705a876-1d6b-4265-96ee-0052e4d3cb33, obligation2d72c2a6-95ec-4205-b553-705a18f03122:250, term1/year59b4d685-e7eb-4005-a695-476ae790bed6, due14Dec, approved snapshot, zero allocations. Complete provider invoice scan finds no customer/exact-source invoice. Shared phase2PreviewSource returns no blockers, DRAFT RZ-TEST-2d72c2a6-95ec-4205-b553-705a18f03122 with original source date/due14Dec, account415, uniform item, inclusive15% totals217.39+32.61=250. No newly invented fee, student edit, date change or invoice creation.
- Proposed full250 payment: actual enabled «مدي2» method6e43a38e-b75b-4f05-aea1-89d68e22ed9b on existing POS outlet2ae3f538-960c-4b96-8a8e-c342604ed678. Fresh official account116 GET confirms payment-enabled/posting. Complete official payment search/retrieve finds0 receipts for this customer. Expected selected-invoice remainder after real full payment is0, not a claim that the student's whole account is0.
- A scoped payments read using reference action was refused by authorization; it was not bypassed or changed. Complete GET-only provider reads subsequently supplied receipt-absence evidence. Preview only: invoice needs exact creation approval then issuance/readback; actual confirmed collection and separate send approval remain mandatory. D18 covers14Dec only, not a new collection today; no backdating or policy change. No student/balance/financial write, provider send, old150/200/250 change, publication or infrastructure work; prior successful acceptance tests not repeated.

## 2026-12-16 18:17 — Approved existing-student DRAFT executed
- Owner «موافق» interpreted narrowly as exact prior250 uniform DRAFT invoice approval; no FINALIZED issuance, collection/send, period change or general posting permission. Fresh full contact/source preview matched the prior payload exactly and complete invoice search proved absence before staging; normal _wf_stage_preview created operation34ef76d6-d158-47f7-aa55-fd18df3acf94 with approved request/source hashes.
- Existing test worker allowed only synthetic students. Forward test-only exact-scope guard authorizes only this existing student/source/operation/DRAFT/request-hash/source-hash, current verified customer, untouched allocations and one initial attempt, retaining owner/MOCK/test/section/organization checks and previous synthetic scope. No second claim after failed attempt; unknown recovery is read-only. All19 new PGlite scope tests passed. Existing permission grants were not widened to authenticated or anon.
- Normal runApprovedWafeqTestOperation sent exactly1 POST /v1/invoices/, response201; official exact-source complete search/retrieve proved exactly1 DRAFT inv_2c27vTz9eZHADuev6XhsJe, invoice RZ-TEST-2d72c2a6-95ec-4205-b553-705a18f03122, contactco_h3SnzgGdRo695Uq4PtShck, gross250/VAT32.61/balance250/journalnull. Source date/due14Dec preserved. Normal _wf_fin_finish saved same ID in wf_operations, state succeeded/attempts1/fence1/no error. The successful helper's fallback code field is not a provider rejection; provider response201, persisted success and complete readback are decisive.
- Student row plus every obligation/collection and selected-source allocations were SHA256-identical before/after (full matching hashes retained in frozen evidence). No actual payment, change to prior700 collection,150/200 or250 receipt, new student, general activation, publication or infrastructure work. Re-running same operation returned saved invoice/replaytrue/externalSendfalse with0 financial writes.
- Separate issuance approval and real collection evidence/separate payment approval remain required; current D18 does not authorize today's new collection. Phase remains open.1719 pre-existing database advisory findings were unchanged; no migration-introduced finding was reported, and general historical security review remains deferred by owner.

## 2026-12-16 18:27 — Conditional final100 acceptance refused before financial writes
- Owner explicitly permits FINALIZED existing Aryam10021 invoice plus a single100 mada/account116 test collection only if isolated from real financial data; if it would affect original financial data, execution is prohibited. This condition supersedes the prior proposed full250 payment and is not an unconditional send/period-change authorization.
- Fresh official GET/retrieve: inv_2c27vTz9eZHADuev6XhsJe remains DRAFT, gross250/VAT32.61/balance250/journalnull. Complete official payment search/retrieve has0 invoices-linked/customer receipts. Current source projection and SQL rows show existing non-synthetic student, original approved uniform obligation2d72c2a6-95ec-4205-b553-705a18f03122, amount250/pending/due14Dec/no allocations/payment operations. Demo provider organization and disabled general posting do not isolate the original Rikaz student debt.
- Read installed sf_collect: writes sf_collections for the existing student and sf_allocations against the original obligation; _sf_balance/_sf_balances uses that ledger for remaining balance. Recording fictional100 would change her original finance, so owner's isolation gate failed and no FINALIZED PATCH/collection/payment POST was attempted. Original250 balance remains250, not a claimed150. D18 is still approved14Dec only and no date/period was changed.
- Initial read_query call to _sf_balance was denied by service-only helper permissions; no grant was changed. Authorized read-only _wf_source_projection and direct financial rows plus function-definition reads supplied the source evidence instead. No new test/receipt/student, no old150/200/250 change, no repeat of prior successful acceptance tests, general posting, publication or infrastructure work.100 receipt/statement/print/real replay acceptance remains NOT EXECUTED, and phase two is OPEN pending genuinely isolated ledger and an authorized period.

## 2026-12-16 18:31 — Owner-clarified test scope: real-provider100 collection passed
- Owner explicitly confirmed all current Rikaz test-scope student/fee/obligation/balance/collection records including Aryam10021 are entirely test data, superseding the prior isolation blocker. Approval covers exact existing250 invoice issuance, correct16Dec test period and one100 mada/account116 send. No student/database/invoice duplicate created, original14Dec invoice/due date retained, general posting false.
- Fresh phase2Lookup verified linked identity. Complete invoice search and original readback proved unique current invoice and no earlier payment. Service-only exact owner/source/student/organization action claim/fence plus consumed dispatch audit authorized only1 PATCH of existing inv_2c27vTz9eZHADuev6XhsJe to FINALIZED. Readback returned SENT250/VAT32.61/balance250/journaljou_MHvLfuAKucTU5ZRfRCa8DG and exact accounting payload match, saved in audit. Original normal invoice operation34ef76d6-d158-47f7-aa55-fd18df3acf94 remained succeeded.
- _wf_mapping_save owner RPC extended existing approved D18 effective_to to16Dec, preserved effective_from and original data dates, logged decision. Exact service-only owner delegation calls original sf_collect with fixed request keyb8e25909-57d8-4a30-bab0-c8db038d7b1b, existing Aryam/obligation, amount100/date16Dec/mada «مدي2»/outlet2ae3f538-960c-4b96-8a8e-c342604ed678. Normal method/branch/collect checks execute with delegated owner identity; collectiona5509d42-f735-4f0b-b4fa-f55da2518fbf, not a privileged alternate ledger.
- stageWafeqSourceJourney reused existing invoice and created exactly one100 operationa112a5d1-d609-430b-a474-d0fae2992863 with0 blockers, account116 and allocation100 to current issued invoice. Narrow source/request hash test authorization preserves original synthetic and owner/MOCK/test/section scopes and allows no second attempt. Normal inspect/preflight/worker dispatched1 POST /v1/payments/ →201, official pay_U4M3XzdTAiBLQtgD3nfPCe with journaljou_b6RemhBntnJPht2Z3UCmHB. Persisted operation success/attempt1 and sf_collections.wafeq_id/accounting_confirmedtrue; existing local status pending_accounting is not a missing provider confirmation and was not force-rewritten.
- Complete same-reference provider readback proved1 receipt and invoice PARTIALLY_PAID balance150. _sf_balance returns gross250/cash100/remaining150; phase2StudentStatement matched closing/providerClosing150 with exact invoice250 and receipt100 official AR movements. phase2Documents returns1 invoice/1 payment, no payment error. Same sf_collect request replay returns original collection/count1, same normal worker operation replay returns saved receipt/externalSendfalse, enforced0 financial writes. No second payment, old150/200 or250 receipt change.
- Corrected new observed PARTIALLY_PAID omission in familyIssuedDocument and isIssuedInvoice; finalized-with-journal also retained as issued. Same-student/branch/organization and posted-journal guards remain. New partial-payment visibility regression passes;6 exact finalization and9 exact-payment scope tests pass, without repeating previous acceptance suites. Corrected new finalization test isolation to allow selected tests without prior claims.
- _sf_receipt_issue issued local RC-000022 once for same collection. phase2Download fetched official165850-byte receipt PDF; official printed serial SYS-CUS-PAY-3, date16Dec, amount100, recipient Aryam and paid-through account116 verified in1 page. Actual official file rendered and electronically printed to1 A4 page using headless browser; this does NOT prove signed-in screen or a physical printer. lovable auth-session --self refused user-managed Supabase tokens; no session/credentials fabricated. All financial acceptance succeeded; full phase closure remains pending live signed-in UX/physical print if required and final remote CI. No publication/general activation/infrastructure work.1719 pre-existing database linter findings unchanged; broad old security review remains owner-deferred.

## 2026-12-16 19:00 — Historical receipt display and complete A4 printing
- Read-only live SQL confirmed RC-000022 / collection a5509d42-f735-4f0b-b4fa-f55da2518fbf / Aryam10021: amount100, original closed year1449/1450, frozen recorded100/remaining150. No rows, balances, years, grants, provider documents or posting settings changed.
- Confirmed causes: StudentFinance calls sf_get with the selected year and renders only that collection array; receipt allYears was transient useState(false) and WorkspaceYearContent remounts when the top year changes. Existing Gregorian formatter also renders1449/1450 as2027/2028, hiding the original-year distinction.
- Student collection history now rechecks year_allowed and reads existing sf_get per authorized year, deduplicates collection IDs, keeps current-year summary untouched and displays original frozen receipt year. Receipt register defaults to all readable years, persists receiptYears in route search, passes null for all-years, and shows original fee-year names. Unknown or partially unauthorized frozen years fail closed in displayed receipts. Existing RPC/role/RLS authority unchanged; no permission widening claimed.
- Official PDF printing renders the original already-authorized bytes at high resolution, trims only empty paper margins, retains footer/marks and fits each source page on A4. Original PDF downloads remain untouched. Shared print waits for fonts/images; no reconstruction from local amounts. Local receipt keeps frozen data and original year.
- Python Playwright on localhost used actual current shared ReceiptsList/StudentFinance/ReceiptButtons and actual print helper with read-only saved RC-000022 data and intercepted read responses. It exercised all-years against a changed top-year prop, selected-year exclusion, restoration, student-account historical receipt, detail open, local print and official PDF print. Both generated outputs independently read by pypdf:1 A4 page. Official screenshot inspected. These are isolated UI checks, NOT authorized live-session acceptance.
- lovable auth-session --self refused user-managed external Supabase tokens; no user session minted, credentials requested, Auth rows edited or substitute account created. Authorized actual full-route verification and physical-paper output remain unverified; owner can open existing10021 account / all-years register and RC-000022 to complete this evidence.
- Observed unavailable Wafeq connection response could crash account via .find on non-array; guarded array shape so a failed connection does not blank the finance account. No change to document authorization.

## 2026-12-16 19:45 — Final Wafeq phase sections11–15
- Owner declared phase two functionally closed while preserving unproven cases as non-successes. Work remained within sections11–15; no phase four, publication, general-posting change, new provider financial document/payment or CI/VPS/Docker change.
- Student statement now combines complete verified-contact receivable journal movements with an independent issued-document control (invoices+credits−payments), due/unallocated amounts, last-read time, movement kinds and date-period opening/closing. Incomplete/invalid reads fail visibly instead of manufacturing zero/matched balances. Original-year history remains intact.
- Fresh GET-only Aryam10021 read:4 provider reads/0 writes; invoice250 on14Dec, receipt100 on16Dec, opening0/closing150, independent document closing150, due150/unallocated0, matched. Date-only16Dec view opens250, records−100 and closes150.
- Operation log now returns organization/branch/outlet, operation reference, accounting/sync presentation, actual audit-derived attempt/success times and allowlisted public error codes only. Existing external_id retained for compatibility. Request/source payloads and raw provider errors are not exposed; owner/delegated-school authority and internal helper restrictions unchanged. Added audit connection/time index; no worker behavior changed.
- Removed out-of-scope procurement/supplier/correction/opening operations from this final operations filter; retained required customer, invoice, payment and credit paths. Official API support matrix and exclusions documented in docs/RIKAZ-WAFEQ-FINAL-PHASE-ACCEPTANCE.md.
- Affected verification:38 permission/statement tests,24 statement/sync/log/control tests, then10 final focused tests after compatibility alias; all passed. Latest preview builds OK. Existing evidence reused without repeating unaffected cases. PGlite proves sensitive payload/error concealment and anonymous/unauthorized refusal.
- Acceptance12 official PREPAYMENT cycle remains BLOCKED pending provider enablement/live proof and separate financial approval. Acceptance06 live supplier cycle is NOT TESTED because no complete actual supplier record exists; isolated contracts pass without inventing one. Signed-in full-app session remains unavailable because user-managed Auth refuses session issuance; physical paper printing remains user-side. Other cases retain their stated local/isolated/live evidence levels. Final phase is NOT READY FOR CLOSURE until these blockers are evidenced.
- Dec17 2026 supplier acceptance06 preparation: owner-created registry supplier f074843f-1a18-4dcf-b182-847d9df6c9f0 (SP-2026-0001) read-verified; GET-only duplicate proof on demo «الراء» (5 reads/0 writes: 262 contacts, 0 suppliers, 0 exact-reference/name matches, 0 Rikaz links/runs) saved in docs/wafeq-final-acceptance-evidence/supplier-step2-duplicate-check.json. Supplier contact creation (step2: one POST + id readback, no link) and Rikaz link persistence (step3: read proof + link, no provider write) are now separate owner-confirmed actions; 9 supplier tests pass. Nothing was created; both steps await separate approvals.

## 2026-12-17 — Internal hover and integration lateral navigation
- Replaced shared internal-section white hover surface with a quiet teal tint; outline/ghost buttons use secondary feedback. Selected sections preserve primary contrast. Shared collapsed headings have clear direction cues, focus indication and differentiated open state.
- IntegrationSections retains all ten destinations and existing authorization/navigation; IntegrationsPage and central banking host it in one lateral RTL workspace. Overview remains the existing default, no duplicate navigation rendered.
- Reviewed collection advanced controls: enforcement, readiness, matching windows and dated POS tariffs are not duplicated by method/outlet fields. Kept their functionality under named settlement panels instead of a generic advanced section; no save/RPC/permission changes.
- 22 existing affected tests passed across navigation, sections, matching and channel UI. Actual-component isolated browser checks at1280x1800/390x844 verified ten destinations, overview default, sidebar geometry, final teal hover color, active contrast, banking navigation, expandable contents, unified add dialog and no horizontal overflow. Synthetic fixture only, zero operational/provider writes.
- Full signed-in integrations route redirects to /auth; live authorized user verification remains unavailable. Build log OK after edits; no publication or general-posting change.

## 2026-12-17 — Correct integration sidebar placement
- Owner clarified that the ten integration destinations belong under the existing platform main sidebar integration heading, not in a second lateral content panel. Added shared IntegrationSections to that existing submenu; removed it and the lateral wrapper from integration/banking content. Overview default, existing routes and role checks unchanged.
- Three navigation tests pass; isolated actual NavigationSection/IntegrationSections browser check confirms nested destinations, selection, services/banking navigation and collapse with zero writes. Full route still redirects to auth, so authorized full-app appearance remains unverified. Build OK; no publication.

## 2026-12-17 — Collection input and section refinement
- POS default commission percentage/fixed charge/VAT and ledger accounts now appear directly inside unified addition/editing, not advanced details. Existing outlet fields and sf_outlet_save payload remain unchanged; no tariff calculation, balance, history or permission changes.
- Method/outlet input panels use readable headings/help,44px inputs/selects, decimal keyboard for fees, branch tiles and a scrollable dialog body with fixed header/save-cancel footer. Unique addition action now lives in page header; card actions reuse WafeqActions without expanding card height.
- Existing saved POS outlet editing exposes the original dated PosTariffs panel scoped to that outlet and its linked methods. New creation retains default-commission fields; dated tariff creation remains the existing separate procedure on saved devices, never implicit during channel save.
- Shared WafeqSection headers use section icons, description and one directional control; scoped group names avoid nested section chevrons reflecting ancestor state.
-20 affected tests passed, including new POS2.25/1.50/15 payload assertion with exactly one outlet save. Isolated actual-component browser at1280x1800 and390x844 confirms direct POS fields, no advanced toggle, conditional cash fields, decimal input, no dialog overflow and persistent actions. Full authorized page redirects to auth; no substitute identity, operational/provider writes or publication.

## 2026-12-17 — Single POS tariff editor
- External dated tariff section is read-only; it opens the existing device/method dialog. Add/end actions remain only inside that dialog through unchanged sf_pos_tariff_* procedures. New device creation clearly separates default commission from dated tariffs, which require a saved device. Scoped dialog history excludes other devices; failed reads remain visible.
- Verification:19 affected tests pass; isolated actual-component browser at1280x1800 and390x844 confirms no external tariff write controls, same device dialog, visible dated entry and fixed save footer without overflow. No operational writes; full route requires sign-in.

## 2026-12-17 — Carried arrears receipts
- Confirmed sf_receipts authorizes financial view and includes original-year allocations carried to the selected year; sf_student_receipts authorizes student finance/guardian identity. Removed extra client snapshot-year gate in register and collection receipt controls, not academic-year checks. Original-year labels, scoped sums/exports and RPC denial behavior retained.
- Verification:11 affected tests pass; actual isolated register and student components show/open the carried receipt with current-year selection and denied old-year account read. Server year_amount40 retains scoped total while face amount100/history150 remain untouched. Desktop/mobile browser passes with zero writes; full route redirects to auth, so live staff-session acceptance remains unverified. Project monitoring tool unavailable outside editor; no finding status recorded.

## 2026-12-17 — Matching readiness and acceptance evidence correction
- Read-confirmed261 active/260 documented links, Ahmad9246 already verified, and two explicitly identified incomplete test students; presentation separates259 data-ready from documentation counts without writing records.
- Read-confirmed existing supplier contact/link co_gCDBMrHxDsQsbSNorjYv2T in Al-Raa, verified06:04:09Z. Existing prepayment-step4 evidence proves full115 deduction, final balance115/available0 and no new payment. Removed obsolete supplier/prepayment blockers while keeping case15, authorized role journeys and final closure open.
- Verification:11 affected tests pass; isolated actual readiness component passes at1280x1800 and390x844 with one fixture read/no writes. Full route requires sign-in; authorized role acceptance is still unverified. Build OK; no student/customer/link/financial writes, posting or publishing.

## 2026-12-17 — Reverse Wafeq documents and independent branch review
- Installed isolated RPC-only review storage, independent proposal/approval catalog actions, immutable original-document semantics and audited decisions. Restricted review procedures to service-only authenticated application calls; final migration reports no new security warnings. No user grants or operational review records created.
- Added shared cached document/reverse reconciliation screen, financial/line_amount normalization, Arabic statuses, prior-document details, meaningful legacy-finding explanations, and synchronization→document navigation. Student list/details/PDF share reviewed scope and all-allocation checks; stale scopes/contacts/permissions fail closed.
- Live GET: existing case15 invoice115/tax15/paid50/balance65 and payment50 read correctly; one copy each. Invoice journal3 lines have no branch; payment journal2 lines include one DHG branch and one missing. No safe automatic whole-document branch claim; no saved display approval. Two provider PDF GET200/signature-valid files are available; application-user download remains NOT TESTED.
- Local09:10:47UTC read: one1000 obligation,0 collections/receipts/events since task start,0 matching operations,0 approvals. Posting remains false. No student/customer/link/economic/provider write, production change or publication.
- Verification:47 focused tests+5 new access tests passed; latest full suite2410 passed/8 skipped (296 passing files); final focused59/59 covers shared-branch scoping and all latest touched paths. Actual-component desktop/mobile details/XLSX/named-school proposal/search pass; route remains auth-protected and session issuance refused for external user-managed Auth.
- Detailed final report: docs/WAFEQ-REVERSE-COMPLETION-20261217.md. Case15 PARTIAL, not closed; actual role sessions and saved scope approval remain open. Future-run stats now retain only allowlisted new/updated document IDs after page persistence (1000-ID explicit cap), with authorized detail buttons; old runs are never guessed/backfilled.

## 2026-12-17 — Final readiness and real synthetic-session refusal checks
- New acceptance-discovered defect: owner-authenticated perm_apply rejected branch review delegation although the catalog advertised it. Forward migration20261217092505 adds only proposal/approval validation, keeping approval org-only, old checks and service-only execution. The new synthetic approver grant then succeeded; no original user grants changed.
- Seven fresh synthetic Auth users/two-school registered org: owner RPC group creation, invite_member/accept_invitation and owner-only perm_apply.14 actual RLS/direct-RPC refusals and35 app-browser list/detail/invoice-PDF/payment-PDF refusals pass for foreign-org targets; getUser validated every session. The fixture and all seven identities were safely removed after checks.
- GET09:25:45–09:25:46UTC reads ALL rows for each exact journal, without a contact filter: invoice3 lines+115/-15/-100, payment2 lines+50/-50; both balanced, full pagination and exact journal IDs verified. Missing branches remain missing; no whole-document branch inference from the one cash line.
- Cache09:31:21UTC still shows115/tax15/paid50/balance65/PARTIALLY_PAID and one copy per existing document; posting=false. Local09:29:37UTC: one1000 obligation, no updates/collections/receipts/events/related operations, no saved approvals. Two provider GETs, zero provider writes; no production or financial changes/publication.
-25/25 affected tests pass. Prior2410-pass/8-skip full suite preserved, not rerun. Eight skips individually traced to opt-in isolated WATI/Agora/Sanad/worker fixtures, not counted as successes. All18 original acceptance IDs remain unique and ordered;17 prior PASS at their documented evidence levels,15 remains PARTIAL.
- Final report and safe JSON evidence: docs/WAFEQ-FINAL-READINESS-20261217.md and docs/wafeq-final-acceptance-evidence/closure-20261217/. Genuine target-owner display approval, positive user PDF/export/UI, same-org child/branch checks and independent origin evidence remain required; no false closure.

## 2026-12-17 — Post-approval read-only continuation
- Confirmed saved payment approval09:38:37UTC/invoice approval09:38:43UTC for DHG school, exact connection revision/organization and recorded identities. No repeat proposal/decision, original-document change, user grant or financial write.
- Current cache:115/tax15/paid50/balance65, one invoice/payment each, allocation50 unchanged and both original branches missing; local obligation1000/collections0/receipts0/events0 since08:50UTC. ConnectedDemo/general posting=false.
-46 tests pass in7 focused files; actual dev browser redirects finance to/auth and staff sign-in entry responds without sending an OTP or runtime errors. User-managed Auth refused owner-session issuance. This does not establish positive PDFs/export or same-org family/branch acceptance.
- Case15 remainsPARTIAL; saved scope blocker removed, authorized-session evidence and independent origin still required. Prior journal/full-suite/optional-skip evidence retained without rerunning completed financial work.

## 17 ديسمبر — استكمال واجهة النسخ الأصلية،11:08–11:18UTC
- التقرير الحالي: docs/WAFEQ-FINAL-UI-READINESS-20261217.md؛ أدلة docs/wafeq-final-acceptance-evidence/ui-originals-20261217/.
- إصلاح التجهيز داخل التفاصيل وأزرار الأصل والطي وRTL ومنع نسخة متأخرة لمستند آخر. Excel يعيد القراءة المصرح بها قبل التصدير ولا يصدر صفوفًا قديمة عند الرفض. لا منح/RLS/موافقة جديدة.
-50/50 اختبارًا متأثرًا ناجحًا. قراءة أصلين حقيقيين عبر المسار الخادمي بهوية اختبار متحققة،18GET/0كتابة؛ ليست جلسة متصفح. واجهة معزولة ببيانات10000 الأصلية: تنزيل153415/226176بايت مطابق، XLSX فعلي بصفين115/15/50/65 وRTL، كمبيوتر وجوال ونافذة أصل للطباعة. لا طابعة أو هاتف فعلي.
- التطبيق الحقيقي: الرابط المباشر يرفض غير المسجل وخمس واجهات خادم تعيد401. الإيجابي المخول وخصوصية الطفل/الطالب/الفرع داخل المجموعة الأصليةNOT TESTED؛ إصدار الجلسة رُفض ولا طلب لبيانات الدخول أو تغيير للمستخدمين الحقيقيين.
- الاعتمادان ما زالاapproved والنسختان فريدتان والمبالغ115/50/65.15PARTIAL؛18يحفظ نجاحه السابق بحسب مستوى الدليل فقط، لا قبول متصفح كامل.01–18 محفوظة، لا اختلاق دليل منشأ/فرع ولا إعادة أعمال مالية ناجحة أو نشر/إنتاج/ترحيل عام.

## 17 ديسمبر — استكمال المرفق: المعاينة داخل ركاز والإجراءات المباشرة
- التقرير الأحدث: docs/WAFEQ-ATTACHMENT-CLOSURE-20261217.md، والأدلة docs/wafeq-final-acceptance-evidence/attachment-20261217/.
- معاينةPDF أصلية داخل ركاز مع تكبير/تصغير/صفحات؛ أصلان منزّلان مطابقان بالبايت للأصول المقروءة سابقًا. جدول كمبيوتر وبطاقات جوال، فلاترURL مستقلة، تنقل بين الزوج، رأس/إجراءات ثابتة،115/15/50/65 ومؤشر43.5% دون اختلاق مبلغ أو فرع.
- Excel فعلي بصفين: المال خلايا رقمية ورقم10000نص،RTL، حقول السند غير المنطبقة فارغة؛ التصدير يعيد القراءة ونفس الفلاتر.61/61 اختبارًا متأثرًا ناجحًا؛ فحص واجهة معزول ناجح1280×1800/390×844، وليس جلسة مخولة أو طباعة ورقية.
- التطبيق الفعلي رفض الرابط وخمس واجهات لغير المسجل ب401. لا منح/RLS/قرار جديد؛ رمز الحساب من المرجع المطابق فقط. فقد المستند في قراءة جديدة يغلق تفاصيله، والضغط المتكرر لا يكرر الطلب الجاري.
-15PARTIAL؛18يحفظ نجاحه السابق على مستوى الحدود فقط، وقبول المجموعة الأصليةPARTIAL. جلسات الأدوار/خصوصية المجموعة الأصلية/المنشأ المستقل/تدقيق جميع عمليات العرض والتصدير غير متحققة. الثمانية المتجاوزة اختباراتQA اختيارية لخدمات أخرى، لا نجاحات. لا نشر/إنتاج/ترحيل/أرصدة/مستندات/اتصال جديد/إعادة اعتماد.

## 17 ديسمبر — ترقيم الطلاب الرباعي واختبار مسار وافق
- أضيف `students.student_no` كرقم مستقل من أربعة أرقام، مع سجل حجز خاص بالخدمة وقفل على مستوى المجموعة يمنع تكرار الرقم بين مدارسها. حُجزت 253 قيمة C-Smart رباعية موجودة دون تغيير السجلات القديمة أو أرقام C-Smart.
- اختبار قاعدة الاختبار: طالب اصطناعيان أُضيفا بالتوازي عبر مدرستين في المجموعة نفسها حصلا على 0001 و0002؛ النقل أبقى 0001. اختبارات الترقيم والربط 17/17، وبناء التطبيق ناجح. أزيلت سجلات التزامن المؤقتة ومهامها؛ بقي سجل اختبار اصطناعي واحد «منسحب» ورقمه 0001 لأن مرجع C-Smart غير قابل للحذف، بلا ولي أمر أو مهمة أو رابط وافق.
- عامل المزامنة راجع السجلات الاصطناعية غير المكتملة دون إنشاء روابط أو إرسال جهة اتصال إلى وافق. لم يُثبت القبول الفعلي لجهة اتصال Demo؛ مسار العامل المجدول محمي ولم يُتجاوز تفويضه. لا مستندات أو أرصدة أو حسابات مستخدمين حقيقيين تغيّرت، والترحيل المالي العام بقي معطلًا.

## 17 ديسمبر — استمرار جهة الاتصال وحقول الفاتورة
- التقرير: docs/WAFEQ-CONTACT-CONTINUITY-20261217.md. أُضيفت حقول «رقم ركاز» وولي الأمر والبيانات الدراسية إلى مسار جهة الاتصال نفسه، والعام الأصلي إلى معاينة الفاتورة، مع قراءة لاحقة لازمة ومنع الحقول المكررة والتعارض والكتابة المجهولة.
- أُصلح إيقاظ العامل للطابور، وإعادة التسكين/ولي الأمر، وتاريخ محاولات التحديث مع قفل التزامن. حالة ملف الطالب تستخدم جلسة وصلاحية القراءة وتُظهر التحديث المعلق رغم الرابط القديم. أُغلق منح الدالة المباشر الجديد، والفحص الأمني لم يضف تحذيرًا جديدًا.
- إنشاء فعلي جزئي: جهة واحدة `co_e2FSPpEFnhPxJLkJ8sADzo` للطالب الاصطناعي 0002 أثبتت C-Smart والهوية والهاتف والعنوان والرابط. لم تحفظ النسخة القديمة للعامل الحقول الجديدة؛ التحديث الفعلي والحقول الإضافية غير مثبتة، والفحص الأخير وجد جهة واحدة فقط والطابور review.
- 99/99 اختبارًا متأثرًا وbuild OK. رفض الروابط بلا جلسة والعامل بلا رمز ناجح. فاتورة10000 الأصلية115/15/65 وcustom_fields فارغ ولا حقول مخصصة في PDF بصريًا. لا إنشاء/تعديل مالي أو نشر/إنتاج/ترحيل عام أو تغيير صلاحيات/أرصدة/سجل0001.

## 17 ديسمبر — متابعة عامل جهة الاتصال بعد تحديث المعاينة
- الاستئناف الفعلي16:07 استخدم العامل المنشور السابق:200 وcontacts.completed=1، لكنه أعاد التحقق من الرابط فقط بلا field.requested أو تشغيل تحديث. المعاينة الخاصة ردت401 عند بوابتها قبل التطبيق؛ استُعيدت الوجهة السابقة الموثقة، والطابور review/current_preview_worker_gateway_401. لا نشر أو تجاوز حماية.
- قراءة وافق الفعلية أثبتت جهة واحدة co_e2FSPpEFnhPxJLkJ8sADzo وأربعة تعريفات فقط؛ لم تُحفظ الحقول الموسعة أو العام SALES. لم تُنشأ جهة أو تُرسل PATCH. حالة ملف الطالب بجلسة مخولة NOT TESTED لرفض إصدار جلسة Auth التي يديرها المستخدم.
- الفاتورة الحالية قراءة فقط: تفاصيل115/15/65 وcustom_fields فارغ مطابقة تمامًا؛ PDF أعيد توليده بوقت جديد فقط، والنص والصورة متطابقان ولا حقول ولي أمر/عام/فصل. إعدادات القالب لم تُقرأ أو تُعدّل؛ التوثيق الرسمي يوجه إلى قوالب المستندات ويؤكد أن تغييرها للمستندات الجديدة.
- صُححت fixtures ثمانية اختبارات تنفيذ قديمة وأُضيف اختبار إنشاء/قراءة12 تعريفًا غائبًا قبل جهة الاتصال.111/111 في11 ملفًا وbuild OK. لا أرصدة أو مستندات أو صلاحيات أو إنتاج أو ترحيل عام تغيّر.

## 17 ديسمبر — إصلاح عائق العامل وتنفيذ الحقول الفعلي
- ثبت أن بوابة المعاينة الخاصة/المسار الداخلي ترفض قبل التطبيق. أُضيف مسار عام للعامل يستخدم المنفذ وفحصBearer نفسيهما؛ الرفض المحلي بلا رمز401 قبل أي مهمة، والمسار الداخلي والوجهة الحالية محفوظان. النسخة167b4a8aa محفوظة، لكن المعاينة الثابتة بقيت86e452c5/404 عند آخر فحص، فلم يُحوّل المجدول ولم يُدّع نجاح بعيد.
- إصلاح مفتاح الحقول إلىUUID الموثق أتاح إنشاء ستة تعريفات CONTACTS فعليًا وقراءتها. عند إجمالي10 تعريفات رفض وافق الحقل الحادي عشر «الصف» بـ403 وسُجل الرمز فقط؛ توقف التنفيذ قبل PATCH. جهة co_e2FSPpEFnhPxJLkJ8sADzo واحدة ولم تتغير قيمها، والعام SALES غير منشأ.
-113/113 اختبارًا متأثرًا في12 ملفًا وbuild OK. قراءة الفاتورة115/15/65 وcustom_fields فارغ، صفر عمليات مالية جديدة وposting=false.15/18 والجلسات المخولة والمنشأ المستقل لم تُغلق؛ لا نشر أو ترحيل أو أرصدة أو صلاحيات تغيّرت.


## 17 ديسمبر — أمر الإغلاق النهائي،16:40UTC
- عدل المنفذ لاستخدام الحقول القائمة فقط وتأجيل غير المتاح، دون إنشاء أو حذف أو ترقية. PATCH فعلي واحد لجهةDemo الحالية،GET كامل ورابط محفوظ وإعادةGET-only أثبتت جهة واحدة وعشرة تعريفات ورقم0002/ولي الأمر/المدرسة/2027–2028/المرحلة. سجل التشغيل والتدقيق ناجحان؛ أزيل سببreview القديم للمهمة الاصطناعية بعد إثبات الحفظ.
- المسار العام صار متاحًا401 من التطبيق دون رمز؛ تشغيل المجدول المخول/تحويل وجهته غير مثبتين لعدم توفر إدارة الرمز المحمي. لم يتم تجاوز المصادقة أو تشغيل الطوابير العامة.
-259/259 معزولة في24 ملفًا بعد إضافة فحصي حمايةworker،صفر فشل أو تجاوز. قراءة أصل115/15/65 والدفعة50 وبنود القيدين115−15−100 و50−50 أثبتت التوازن. صفر مستندات مالية جديدة وposting=false.15/18 وجلسة ملف الطالب والدورة الحية الكاملة غير مغلقة. التقرير الواحد المحدّث:docs/WAFEQ-CONTACT-CONTINUITY-20261217.md.

- فحص بقية المواضع كشف مسار تصحيح المسودة القديم الذي ينشئ حقولSALES غائبة؛أصلح للتأجيل قبل أي كتابة،19/19 في3 ملفات.المجموع278/278 في27 ملفًا.لم تُنفذ الدالة على فاتورة فعلية.اليدوي والتلقائي والمطابقة والقراءة وملف الطالب وtriggers راجعت شيفرتها؛النتائج الحية لا تتجاوز الأدلة المحددة.


## 17 ديسمبر —فحص الدورة التلقائية16:53UTC
-غياب حقلالعامSALES لم يعد مانعًا للمعاينة وحده؛التأجيل محفوظ فيالجمع متعددالبنود وواجهةالطلاب المشتركة،وتعريفاتمكررة/غيرمتوافقةأومصدرعام/تقويمناقص مازالت تمنع.93/93في12ملفًا ناجحة قبل تعديلوصفcatalog،مع فحص لاحق له.
-قراءةمعاينةفعلية للطالبالاصطناعي0002/استحقاق1000:DRAFT،عام2027/2028،فصل1،عائقpolicy.D18/فترةمالية/تواريخ/تحققالهويةالضريبي.لاحقلمؤجلضمنالعوائق،ولاإذنإرسال.لاتغييراتمصدرية.
-المجدولSQLنشطوناجح،HTTP200القديمليسدليلالنسخةالجديدة.جلسةAuthمرفوضة،لاcallbackschedulerخارجي متصل.15/18والدورةالحيةغيرمغلقة.صفرعملياتمالية/تحصيلات/تشغيلاتجهاتجديدة،posting=false.تقريرواحدمحدثفيWAFEQ-CONTACT-CONTINUITY-20261217.md.

## 17 ديسمبر — تحقق أمر التنفيذ17:04UTC
- قراءة المصدر المعتمد: استحقاق1000 بلاdue_date، والسعر المعتمد نفسه بلاdue1/due2؛ حقول توثيق الجنسية التعليمية/وقت التحقق/المتحقق للطالب الاصطناعي فارغة. لا توجد قيم معتمدة يمكن نسخها لإزالة العوائق دون اختلاق أو اعتماد جديد.
- D18 موجود لكنه انتهى16ديسمبر ويقصر القرار على عملية أريام10021 السابقة؛ استبعاده من snapshot الحالية صحيح. لم تُمدد السياسة ولم يُرجع تاريخ الاستحقاق للخلف ولم يُفترض تحقق ضريبي من رقم الهوية.
- GET فعلي حديث أثبت جهة واحدة وعشرة تعريفات وحقول0002/ولي الأمر/المدرسة/2027–2028/المرحلة محفوظة؛ لم تتكرر الكتابات المكتملة. المعاينة1000 ما زالتDRAFT/realSendAllowed=false وبالعوائق الأصلية فقط، والعام المؤجل غير معطل.
- المجدول نجح17:02–17:06؛ آخرHTTP200محفوظ16:58 أثبت مزامنة مرجع واحدة لا دورة مالية ولا جهة جديدة. المسار العام الحالي401 بلا رمز؛ الجلسة المخولة رفضت لأنAuthيديره المستخدم. لا تجاوز أو تعديل وجهة أو نشر.
- صفر عملياتمالية/تحصيلات جديدة منذ17:04،posting=false.15/18والدورةالكاملةغيرمغلقة؛ لا اختبارات معزولة معادة أو نجاح مالي مستحدث. النواقص تتطلب جلسة قبول مخولة ومصادر معتمدة ثم موافقة مستقلة على العملية المالية المحددة.

## نموذج إضافة طالب جديد — 17 ديسمبر 2026 18:30UTC
- قاعدة الاختبار: حقول الاسم الإنجليزي/الجنسية/العنوان، جنسية ولي الأمر، student_intake_challenges ودوال verify/save/due. اختبارات الوحدة 7/7، scripts/student-intake-e2e.ts 15/15 على المدرسة التجريبية (رفض مستخدم آخر، رمز خاطئ، رسالة غير مرسلة، حفظ قبل التأكيد، تكرار الحفظ؛ حفظ مطابق للبيانات المؤكدة ورقم رباعي وربط ولي أمر وتسكين).
- غير متحقق: قواعد الرسوم (فصل واحد/تاريخ استحقاق الطالب) لعدم وجود سعر معتمد في المدرسة التجريبية؛ الإرسال الفعلي عبر واتي بانتظار اعتماد القالب rikaz_student_intake_confirm.

## 2026-12-17 19:26 UTC — نموذج إضافة الطالب: فصل رسالة البيانات عن رمز التحقق (بيئة الاختبار)
- قالب البيانات `rikaz_student_intake_confirm` (Utility، معتمد): 10 متغيرات، لا يحتوي رمزًا. قالب الرمز `rikaz_student_intake_otp` (Authentication، معتمد): متغير واحد.
- الكود يرفض قالب البيانات إن حمل متغيرًا حادي عشر أو صُنّف Authentication، ويرفض قالب الرمز إن لم يكن Authentication.
- إرسال فعلي عبر `sendIntakeCode` إلى رقم تجربة حدده المالك، على مدرسة «مجموعة ركاز التجريبية»: `scripts/student-intake-live.ts` 12/12 — قبول الرسالتين، قراءة نصيهما من واتي (رسالة البيانات بلا رمز)، رفض رمز خاطئ، تأكيد بالرمز المستلم، حفظ طالب اصطناعي برقم 0002 ثم سحبه، ومنع الحفظ المكرر.
- لم يُجرَّب عبر المتصفح بعد خطوة الرمز؛ لا سعر معتمد في المدرسة التجريبية (fees=0).

## 2026-12-17 19:57 UTC — توثيق ضريبي تلقائي من الجنسية + تعديل بيانات الطالب وولي الأمر (بيئة الاختبار)
- مشغّل `students_tax_identity_zauto`: الجنسية السعودية مع هوية تبدأ بـ1 ← «سعودي»، جنسية أخرى مع رقم لا يطابق الهوية السعودية ← «غير سعودي»، والجنسية الفارغة أو المتعارضة ← غير موثّق. قراءة فعلية: الطالبة التجريبية 0002 (الضاحية بنات) ← saudi؛ اصطناعية في المدرسة التجريبية: EG+2… ← non_saudi، ثم SA+2… ← غير موثّق.
- نافذة «تعديل بيانات الطالب وولي الأمر»: تجربة متصفح بحساب تجريبي على طالبة اصطناعية — تعديل المدينة واسم ولي الأمر، حفظ، إعادة فتح بالقيم الجديدة. 11 اختبارًا داخليًا ناجحًا.
- الاختباران 15 و18: لم يتغيرا؛ رحلة المستخدم المخول داخل ركاز تحتاج جلسة مدير النظام.

## 2026-12-17 — Archived gradebooks: ended assignments no longer read (test DB)
- Finding lov_finding_1c74da45ec298b37: `_gb_read` had an extra branch accepting any approved assignment without `assignment_live`. Removed it; teacher access now comes only from `_gb_teacher` (live approved assignment). Owner/principal/vice/dept head/supervisor paths unchanged; no data deleted.
- Evidence: scripts/assignment-validity-e2e.ts 12/12 on isolated data (live assignment reads its gradebook, ended-yesterday assignment does not, owner reads both). Fixture updated for the offered-grades rule (school_year_grades_set). An earlier failed fixture run left one retired synthetic org (protected history).
- Test DB only; production not changed. The related warning «Former teachers can still see students’ records» is a separate finding and stays deferred.

## 2026-12-17 — Owner data decisions on test DB (المالكي group)
- Nationality by national ID for students without one: 240 → SA (ID starts with 1), 21 → YE; tax identity followed automatically (242 saudi, 21 non_saudi, 2 synthetic without ID unverified).
- Due date 2026-12-17: 222 pending obligations of 2027/2028 in الضاحية بنات + their prices, each with an sf_events due_apply row. Closed year 1448/1449 (128 obligations) refused by the closed-year guard and left untouched. Amounts unchanged; nothing sent to Wafeq; financial_posting_enabled=false.
- General posting: owner chose to open it only after the single trial (invoice 1000 + payment 500, student 0002) succeeds.

## 2026-12-17 — Wafeq: execute refresh, owner posting switch, service-specific new connection (test DB)
- Owner's execute attempt on operation 1a9aaaca failed with policy_or_dependency_missing: saved preview predated the due date / tax identity / period. runApprovedWafeqTestOperation now re-stages a never-attempted blocked student preview first. Unit tests 6/6.
- Posting switch: check constraint replaced by trigger _wf_posting_guard + owner RPC wf_posting_set (reason, approved years, audit). Direct update attempt → 42501 posting_owner_switch_required. Worker sends only student sources of approved years (wafeq-posting-scope.test.ts 3/3). Switch remains OFF on all connections.
- New-connection dialog: service fields shown directly; Playwright on demo owner: Maqsam, Wafeq API key, Wafeq OAuth, WATI, fingerprint — 5/5, no page errors. No connection saved, nothing sent.

## 2026-12-17 — إصدار الفاتورة تلقائيًا عند حفظ الطالب
- قرار المالك: «تلقائي عند الحفظ» — الفاتورة تُرسل فور حفظ الطالب بلا زر، والسداد عند تسجيل التحصيل (المسار القائم).
- `issueStudentInvoices` + `issueSavedStudentInvoices`: يرسل فواتير الطالب نفسه فقط، بشرط فتح الإرسال واعتماد العام وصلاحية وافق للمستخدم؛ غير ذلك تبقى محفوظة مع سبب ظاهر في شاشة الإتمام.
- الدليل: `src/test/wafeq-student-save-invoice.test.ts` (4/4). لم يُجرَّب إرسال حقيقي لأن الإرسال مغلق حتى تنجح تجربة الطالبة 0002.
- 23:49: قرار المالك «تُرسل من أي مسجِّل» — المسجِّل بلا صلاحية وافق يُرسل بتفويض من فتح المفتاح، ويُسجَّل باسمه `worker.student_save_handoff`. اختبارات 5/5.

## 2026-12-17 — رفض وافق لفاتورة الـ1000 (الطالبة 0002)
- السبب المثبت: خريطة `revenue.tuition` لمدارس الضاحية بنات تشير إلى الصنف `itm_9uYXiVrkZw87BhPn5Cdq6A` المحذوف من وافق منذ 2026-12-15 (`wf_reference.removed_at`). حقلا ولي الأمر ليسا السبب: الفاتورة `8e84d24d` قُبلت بالأسماء نفسها.
- الإصلاح: مسار الإرسال يستخدم صنف الصف المعتمد من `wf_phase2_service_links` (DHG-TUI-EARLY-02 لصف «ثاني») ويمنع أي فاتورة صنفها محذوف. السجل يحفظ اسم الحقل المرفوض.
- اعتماد المالك («ابدأ» 20:54Z): إعادة إرسال واحدة للعملية `1a9aaaca` عبر `db/wafeq-invoice-once.sql`.
- ملاحظة: اختباران في `wafeq-phase2-link-readback.test.ts` فاشلان من قبل هذا التغيير (لا علاقة لهما بالملفات المعدّلة).
- مراجعة بقية المسارات (21:06Z): كل مسارات التجهيز والإرسال (`stageWafeqSourceJourney`, `stageFinancialPreview`, العامل العام, التنفيذ المنفرد, الحفظ التلقائي, التحصيل) تمر على `applyServiceItem`؛ فحص أخير قبل الإرسال `sendsRemovedServiceItem`. تغطية 2027/2028: 248/248 مستحق رسوم دراسية لها صنف صف معتمد حي؛ مستحقا المواصلات (round_trip، 4,800) بلا ربط خدمة وصنف خريطتهما محذوف ⇒ يُحجزان. لا حسابات أو نسب ضريبية محذوفة في الخرائط المعتمدة.
- 21:12Z: زر «اعتماد إعادة إرسال واحدة» لم يكن يظهر (قائمة العمليات تعرض رموز الأخطاء العامة فقط، لا `dead_letter`)؛ صار شرطه حالة الفشل وعدم وجود مستند، والخادم يعيد فحص الباقي. اختبار واجهة مضاف.
- 21:12Z بموافقة المالك («نعم»): ربط خدمة معتمد round_trip → DHG-TRN-RT-BASE لعام 2027/2028 في الضاحية بنات عبر `_wf_p2_service_save` (سجل `phase2.service.save`). تغطية المواصلات 2/2.


## 2026-12-17 — Saved500 for synthetic student0002 (21:44UTC)
- Confirmed collection ad5d07a0-a096-4371-8884-db2de15aa440, student1c885d90-4135-458c-a2b8-02c881114550, mada500, pending_accounting, allocated to existing f301821e1000 obligation; no official receipt ID/operation. Kadi's collection unchanged.
- Root cause of generic handoff warning: server wrapper tried direct sf_collections SELECT although RLS has no policies. Actual read-only transaction as recording user's authenticated role: direct0 rows, sf_get one exact500, sf_can collect=true. Wrapper now reads sf_get and verifies both student and collection IDs, then existing collect/bank-approve permission. Original-request recovery paths fixed identically (no new recording).
-30 tests passed across wafeq-collection-permissions, wafeq-recorded-collection, sf-collection-handoff and sf-ordinary-screen. Build OK. Signed-in browser unavailable: auth-session --self refused for user-managed Supabase; no credentials requested.
- GET-only complete unique invoice search/retrieve: inv_Akdvrb5e85muWvmRWDNArr, SENT, amount1000, balance1000, journal present, provider writes0. Local invoice operation1a9aaaca remains unknown/null official ID, so this is not successful local reconciliation or receipt acceptance.
- Attempt to stage only saved collection through existing stageWafeqSourceJourney rolled back with journey_plan_changed when rebuilding the unresolved invoice dependency. No new payment operation committed, no provider write, no collection/student/production change or publication. Receipt remains open pending exact issued-invoice reconciliation preserving its immutable plan; no blind resend or general activation.


## 2026-12-17 — Issued original repaired and saved500 receipt completed (21:57UTC)
- Exact live cause: invoice inv_Akdvrb5e85muWvmRWDNArr existed uniquely and was manually SENT, but original request had DRAFT and Arabic custom-field labels; actual custom_fields was empty. Strict readback left operation1a9aaaca unknown, and rebuilding that dependency for500 hit journey_plan_changed. No permission/account/fee guess.
- Added fixed service-only _wf_issued_invoice_repair with existing owner/test/MOCK gates, revision/fence/lease, exactly one audited field-PATCH, fixed issued1000/0VAT/balance1000 identity and verified SALES IDs. Read complete current SALES definitions, patched only the two existing guardian fields once on the existing invoice, then checked unchanged accounting fields, original balanced journal and both values before marking the same operation succeeded. Request, plan hash, source hash and attempts unchanged. No invoice POST/status PATCH or field-definition create.
- Future worker invoice previews now map guardian labels to unique active SALES TEXT IDs through the current caller/source-scoped read; reference errors block instead of sending labels. Both single-preview and source DAG paths share it; payments are untouched. Strict generic recovery matching was not weakened.
- Current user request to fix and complete the same saved500 followed the approved single trial. Fresh complete payment search found no receipt and preflight proved amount500/SAR, mada, recorded18Dec date, account acc_gsscEKbWX6kAjStPXz7rWM, contact co_e2FSPpEFnhPxJLkJ8sADzo and exclusive allocation500 to the issued original. Exactly one scoped payment POST returned201; operation78deea43-82f8-43d9-bef9-df978a434c3f succeeded with pay_NjqKWZM6RUeE62UaqRijFn and official journal jou_drX68WeUTgSrLir3X9NBjg.
- Readback: invoice amount1000, remaining500, PARTIALLY_PAID. Rikaz collection ad5d07a0 still the same500; accounting_confirmed=true, wafeq_id saved, one operation and one receipt RC-000024. Repeat completion with every provider request forbidden returned that saved ID (replay=true). No new student/obligation/collection, Kadi correction, general posting, production change or publication.
- Shared phase2Documents/phase2DocumentDetail returned that exact receipt and invoice for0002. Shared phase2Download returned official PDF226644 bytes. Actual signed-in browser remains unavailable on user-managed Auth; these are server/read/official-file checks, not a claimed browser login.
-93 focused tests passed in11 files, including exact issued-original/field checks, replay/no-resend, wrong student/amount/reversed collection, non-owner and production guards. Migration linter reported no new findings; pre-existing general review stays deferred.

## 2026-12-18 Riyadh — Internal receipt preview duplication
- Confirmed cosmetic root cause: ReceiptsList rendered its own view button/dialog alongside ReceiptButtons, and its dialog embedded ReceiptButtons again, enabling a second nested preview of the same saved receipt.
- Read-only database proof: collection ad5d07a0-a096-4371-8884-db2de15aa440 has exactly one stored receipt, c1c14ac1-e7f9-4408-8b25-658cfa117422 / RC-000024 /500. No collection/receipt update or Wafeq call.
- Removed register-specific duplicate view/dialog; all account/family/register previews use the existing shared viewer. Viewer identifies receipt and collection IDs and explains that equal amount/date do not establish duplicate payments. No row merging or amount-based deduplication.
-12 tests passed (sf-history-ui and sf-receipt-history), including one dialog per selected saved receipt, independent equal-amount collection identity, and RPC calls restricted to sf_receipts while opening/reopening previews. Build OK after source edit.
- Signed-in browser check unavailable: auth-session --self refused because backend is user-managed. Actual owner page not claimed as verified. No payment execution, general posting, production change or publication.

## 2026-12-18 Riyadh — Sending switch on current connection page
- User approved displaying the switch, not opening it on their behalf. Mounted existing WafeqScopes posting-only presentation at «الاتصال والفروع» in WafeqPhase1Workspace; existing wf_scope_status and wf_posting_set remain the authorities. Keyed by connection to prevent carrying selected years between connections.
- Replaced unconditional disabled warning/indicator with a neutral page-open notice; actual open/closed state now comes from selected connection status in the switch.
-12 tests passed (posting-switch4, connection-selection4, phase1 map4). Mocked switch tests prove read-only mount, explicit year prerequisite, confirmation cancellation without writes, selected-year-only existing RPC call and absent control for non-owner. No real opening/send was performed. Build OK.
- Read-only database check after tests: connection «اختبار» financial_posting_enabled=false. Signed-in browser verification remains unavailable due user-managed Auth session issuance refusal already confirmed this conversation. No publication.

## 2026-12-18 Riyadh — Excel student import matches intake and hands off invoices
- Student workbook adds English name, student/guardian nationalities, full address, one/two-term choice and per-term due dates alongside the existing identity/C-Smart/grade/section/guardian columns. Blank legacy terms remain both; blank student nationality follows the owner's approved ID rule (1→SA, otherwise YE). Blank display/English names are suggested on save; Rikaz number remains generated.
- Validation accepts Arabic country/nationality labels or ISO codes, rejects malformed dates, unsupported terms, dates for unchosen terms and invalid short addresses. Result table and downloaded workbook now carry separate fee and Wafeq columns with plain outcomes; no provider detail leaks on failure.
- New students/placements call the existing issueSavedStudentInvoices sequentially. Existing unchanged students/placements skip fee/invoice writes on re-import. There is no parallel invoice or privileged bulk posting path.
- prepareImportedStudentFees verifies the session's can_edit_students, can_place_students and exact active enrollment before service-only _student_import_fees. The writer rejects paid/accounting-linked tuition and logs term/date changes. The initial authenticated-definer linter warning was removed by dropping that public function and using the caller-checked service-only design; the follow-up migration reported no new finding.
- Evidence: 33/33 focused Vitest checks (people-import25, student-import-invoice3, existing student-save invoice5). Latest build entry OK.
- Actual test-only browser journey in an isolated synthetic org used the generated workbook: one valid student, full intake/address/guardian data, first term100 SAR due2027-09-15. Five browser checks passed: page/open, parse, fee result + visible closed-Wafeq outcome, actual XLSX report download, zero provider requests/browser errors. Report readback found both new columns and no formula errors.
- Eight DB readbacks passed: one student, automatic names/number, nationality/address/C-Smart, chosen fee/date, unchosen term not charged, guardian identity/nationality, and zero Wafeq connections/operations. Re-import then reused the student and skipped fee/invoice writes; the same readbacks remained green. Both isolated orgs were retired through the registered cleanup path because protected history is retained. No real student, real payment, provider write, production change or publication.

## 2026-12-18 Riyadh — Edit permitted schools/years without closing sending
- Added owner-only «تعديل المدارس والأعوام المسموح إرسالها» on an open connection. Editor preselects all saved years, retains saved entries omitted by refreshed options, and offers cancel without writes. Existing shared switch covers current connection page and legacy scope view.
- Explicit confirmation/reason saves the full selected set via one existing wf_posting_set call with _enable=true; no temporary disable, financial execution, or new grant. Confirmation names removed school/years; empty selection cannot save.
-15 tests passed: posting-switch7, connection-selection4, phase1 map4. New mocked interaction tests prove adding second school keeps first selected, cancel restores saved choices without RPC write, and removing a school keeps the remaining one enabled in the submitted scope. Build OK.
- No actual connection scope change, financial send or publication. Actual signed-in owner page remains unverified because user-managed Auth session issuance is unavailable, as confirmed earlier this conversation.

## 2026-12-18 Riyadh — Nine selected security findings fixed
- Guardian checkout no longer accepts or displays an editable amount. Both test and VPS forward `pg_begin` paths derive the entire current remaining obligation balance under row lock; retries reuse only the same computed amount. The browser and HTTP inputs contain no amount. No payment was created by these tests outside PGlite.
- ID sign-in responses contain only the challenge ID; web and native replies no longer return masked phone digits and show a generic sent message. Existing WhatsApp transport was not expanded or changed.
- Sanad role labels and staff/family mode come only from caller-readable active memberships; request-supplied role labels are ignored.
- Bank claim drafts are allowlisted in the shared model and inside the database validation function. Unknown root/allocation fields are removed before any protected-field/integrity check; direct SQL tests prove this independently of the browser.
- Manual webhook dispatch requires both the existing safe public HTTPS check and an exact origin in the server-only allowlist. Empty/malformed lists, lookalike hosts and unapproved destinations fail closed. No automatic sending was enabled.
- Organization activation state is guarded by a database trigger: only platform admins or service administration may change it; owners retain unrelated permitted edits. Teacher student reads now require an active, unsuspended teacher membership in the teacher row's school in both the direct helper and the bulk read set.
- Non-owner WhatsApp inbox users can send only an active owner-managed quick reply selected by ID; arbitrary text/files are rejected and the stored/sent body is rebuilt server-side. Staff template values are rebuilt from current conversation contact/branch facts after fresh assignment access; owners retain their existing template editing.
- Evidence:243/243 focused tests in23 files, including PGlite SQL suites for both payment paths, bank allowlist, owner/platform activation and immediate teacher revocation. Latest platform build OK. All nine requested active finding IDs were marked fixed with the management tool; no unrelated finding was fixed or ignored.
- Three migrations were applied to the test database; its linter reported only the pre-existing deferred general notices. The VPS payment fix remains an unapplied forward migration. No real data, provider messages, financial operations, production settings or publication were changed. Positive signed-in browser acceptance still requires legitimate role sessions.
- Public browser evidence: guardian and staff ID-sign-in tabs both render their expected headings, ID input and send-code control; switching between them works, with zero page/console errors. Screenshots inspected. No sign-in code was requested and no external message was sent.
- Separate scope note: the existing ID sign-in implementation has no SMS fallback provider; only WhatsApp sending is present. This was not silently added or changed and awaits the owner's decision.

## 2026-12-18 — Wafeq final acceptance rerun (test only)
- `_wf_sync_claim` previously aborted on an unavailable authority row (`42501`), preventing later valid rows from running. It now defers only permission/unavailable-approval conditions, preserves unexpected errors, retains locks/leases and stops after eight attempts. Two forward migrations were applied to test only; authenticated/anon still cannot claim.
- `runWafeqSyncWorker` treats a stale failed finish as deferred instead of crashing all automation.39/39 security and21/21 actual alternate-provider sync/recovery checks passed; a dedicated PGlite regression proves next-valid claim, resource filtering, retry ceiling and unexpected-error propagation (4 checks).
- Current five-tab setup now reuses existing revoke/delete server functions and read-only connection audit; archived settings are disabled. No new permission or deletion authority. Browser acceptance is recorded separately, not inferred from backend lifecycle33/33.
- Latest affected regression1023/1023 in109 files; separate PGlite suites55/55,27/27 and47/47. Advanced source24/24, supplier-payment5/5 and pair-refusal6/6 passed; their combined command stopped during cleanup timeout, so restart cases and cleanup completeness are not promoted to success.
- Official GET-only evidence: approved-year backlog0/0 SAR;252 unique successful invoice operations/source IDs/provider IDs. First batch invoice is DRAFT1000/balance1000. Trial invoice is PARTIALLY_PAID1000/balance380, reflecting existing confirmed500+100+20; the separate50 collection remains unconfirmed and was not executed. Existing500 receipt identity remains unchanged. Three provider GETs, zero provider writes.
- Full-screen journeys were updated for collapsed sections, search-pickers, policy-school selection and toast messages. Partial successes do not close positive download/export or real-group privacy acceptance15/18. Load500×10/20 first attempt hit statement timeout; a diagnostic rerun is separate.
- Existing1724 linter notices predate these migrations; the general review remains deferred by the owner. No production changes, real student updates, posting-scope change, new actual financial document/payment or publication.

- Follow-up browser finding: lifecycle actions themselves passed, but after deleting an unused connection the setup briefly reselected the stale cached row, causing wf_details/wf_scope_status403 requests. The current setup now evicts that row and its detail queries before selecting the new-connection state, matching the existing financial workspace behavior. Clean full lifecycle rerun is still in progress;23 affected tests passed and latest build OK. Three separate student-import invoice checks also passed.

- Final full alternate-provider browser journey passed17/17: actual connection test, eight accounting tabs, account sync/readback, original-credit/invoice search pickers, school-scoped policy forms, saved source preview, installed simulation, reload persistence, no repeated operation, actual Excel download,390px no horizontal overflow, audit and no key exposure/browser provider calls/runtime errors. Desktop/mobile screenshots inspected. The simulation action is reached through the current «الإجراءات» popover; no financial send. This is synthetic positive browser acceptance, not target-group invoice/payment15 or child privacy18.
- Lifecycle clean rerun timed out at a disabled action and cleanup encountered a statement timeout; registered teardown retry retired org7dca1f1d-700a-47fa-92d8-10e399e5b629. Completion of its Auth cleanup is not confirmed.

## 2026-12-18 — Final load diagnostic outcome (22:43 UTC)
- Background task ended with exit1 after11m32s. The10-user case completed500 actual synthetic source journeys and3000 simulated financial documents with0 failures and0 duplicates; source p95=1511.49ms, source phase40.71s, worker phase186.16s,30 rounds, bounded429 recovery. This is alternate-provider evidence only, not official Wafeq financial sending.
- The20-user case prepared its500 sources but failed48 journeys with `procurement_journey_failed:canceling statement due to statement timeout`; it did not reach successful worker acceptance. The combined10/20 requirement remains FAILED, not100% complete. No blind retry or timeout increase was performed.
- Read-only diagnosis: `_wf_stage_journey` takes a connection-wide `FOR UPDATE` lock before staging its nodes. Query statistics show10001 calls, mean285.82ms and max7585.72ms for this RPC. These are cumulative statistics, not isolated20-user timings; the lock is a candidate bottleneck, not a proven sole cause. Removing it without concurrent supplier reuse/dependency/replay proof would risk duplicate documents and was not attempted.
- Registered cleanup retired synthetic org52f9b9b7-16b0-4764-9113-5388bece0ce7 because protected history prevents deletion; full Auth cleanup is unconfirmed. No real student, existing payment, posting scope, official provider document or publication was changed. Remaining target-group15/18 sessions and latest-code autonomous deployment still require the previously recorded separate approvals.

## 2026-12-19 — Financial-only scheduler wake and retry gates
- Found that `_au_worker_kick` ignored staged financial operations unless file, synchronization or contact work also existed. The existing scheduler now also wakes for eligible financial work: connected demo + posting enabled + nonempty approved years, no blockers/terminal failure and a due retry. Collections require every allocated obligation year to be approved; null/empty year lists are explicitly refused.
- The worker query now applies the same due-time filter before claim. Six isolated PGlite checks cover financial-only wake, year/connection scope, blockers/terminal/future retry, mixed-year collections, existing wake paths and service-only privileges; the scheduler due-filter regression also passes. Full Wafeq regression:1018/1018 in109 files; focused final rerun16/16. Latest build OK.
- Three forward migrations applied to the authorized test backend only. Read-only proof after activation: eligible financial wake rows0; legacy blocked250/150 operations c62d05b7/cc0836c1 remain blocked, attempts0 and wafeq_id null. No provider request, financial execution, real-student change, posting-scope change or publication.
- Self-session retry was refused because the external user-managed Auth tokens cannot be minted by Lovable. No credentials requested, substitute real-org membership or impersonated session; positive target-group display/privacy acceptance remains separately open.

## 2026-12-19 — Load and connection lifecycle closed (08:45 UTC)
- 20-user load passed after the staging lock change: 20 independent authenticated users, 500 actual synthetic source journeys, 3000 simulated financial documents, completed 3000, failed 0, duplicates 0, source p95=1509.39ms, source phase 28.19s, worker phase 202.60s, 32 rounds, fault case «committed lost response then read-only recovery». Alternate provider only; fixture org 18e367a2 retired by registered cleanup.
- Lifecycle: backend 33/33 and browser 10/10 on a fresh fixture, zero console/page errors, zero external provider calls, no secret in page text; teardown complete. Root cause of the previous unclean run: `wf_scope_status` refuses archived connections (by design, `_wf_conn_of`), but the setup screen still mounted the posting switch for an archived connection and refetched it right after archiving, showing «الاتصال غير موجود». Presentation-only fix: archived connections no longer mount the posting switch, scope card or bulk-invoice panel, and archiving updates the cached status and drops the scope query before refresh. No SQL or permission change.
- Regression after the fix: 1015/1015 in 108 Wafeq test files; build OK.
- Read-only running-state evidence at 08:43 UTC: scheduler job `rikaz-automation` ran 60/60 times in the last hour with 0 failures; demo connection connected, last sync successful 08:36; 257 succeeded operations, 0 duplicate source/operation pairs; 2 legacy operations remain blocked outside the approved year, untouched. No financial document was sent and nothing was published this turn.
- Still open and not claimed: positive display/download/privacy acceptance with real target-group sessions (external Auth, no impersonation), and scheduled execution of the latest unpublished code (needs publishing approval).


## 2026-12-19 — Approved publication and isolated role acceptance
- User approved publishing and chose isolated trial accounts. Publish tool scheduled current committed app; expected URL https://kalmalki.lovable.app returned HTTP200 afterward. Availability does not prove deployed commit identity. Later changes in this turn are evidence/scripts only and were not part of that publication.
- New registered test fixture and repeatable browser journey:32/32 installed SQL scope checks with five independently authenticated test identities;43/43 browser checks through the actual app and original authenticated server functions. Owner covers three students/two branches; read-only finance staff covers own two students; guardian and student cover only their linked/own student; stranger covers none. Direct document-read and forbidden PDF requests return no payload; family preview/reference/discount and forged service-helper call refused.
- Fixture correction: sections require a term, and provider organization identity must be unique across retained connections. Accountant fixture requires explicit people_family.view as well as student_finance.view because the original connection function first reads the RLS-bound student. No production permissions or app logic changed to make tests pass.
- No provider link/document was created or stubbed. Authorized document requests stop honestly at missing verified student link; positive official invoice/payment display and PDF remain NOT TESTED. This closes isolated role/privacy evidence only, not official case15 or100% external acceptance.
- Registered cleanup completed for all three attempts; groups retired because protected history prevents deletion, identities removed/parked by existing test pool. No genuine account, balance, approved posting scope or financial document changed. Download/invoice-batch/worker-kick29/29 regressions pass and latest build OK; desktop guardian/accountant screenshots inspected.
- Scheduler read-only check:10/10 runs in last10minutes,0 failures,last08:53 UTC; two legacy operations remain blocked,attempts0,provider ID null. No eligible financial execution was performed, so autonomous execution of the new published version is not claimed.


## 2026-12-19 — Official synthetic document and published autonomous invocation (09:00 UTC)
- Read existing synthetic student1c885d90-4135-458c-a2b8-02c881114550 and its persisted verified contact co_e2FSPpEFnhPxJLkJ8sADzo without changing either. Exact official invoice inv_Akdvrb5e85muWvmRWDNArr is PARTIALLY_PAID, amount1000, balance380; existing receipt pay_NjqKWZM6RUeE62UaqRijFn is500. Three provider GETs, zero writes. No receipt replay, collection, new document, source change or link transplantation.
- Official invoice PDF downloaded149413 bytes; signature, one parseable page, wrapped exact invoice number and rendered customer/amount visually verified. Wafeq Demo watermark preserved. This proves official download through an administrative read-only check, not a signed-in app download button.
- Actual published browser sign-in page rendered with no page/console errors; unauthenticated POST to existing worker returned401/unauthorized. Five served JavaScript fingerprints prove the latest archived-connection guards and scope-cache eviction are present; module /assets/wafeq-DqNfLOGO.js SHA256cef6c701a158d93b715f2939edf211275cfaff0d5ed406954fb584dff2d2a230. No exact Git revision is asserted from a deployment header.
- Read-only net HTTP evidence:10/10 scheduled responses between08:51 and09:00UTC, failures0, all contain the financial path result. Latest scheduled financial result enabledtrue/connections1/processed0/deferred2; original automatic sync finished08:58:10UTC successfully. This proves autonomous handler invocation and reference read-sync, not a new eligible financial send. Legacy operations c62d05b7/cc0836c1 remain blocked, attempts0, no provider ID.
- Remaining acceptance: existing officially linked synthetic student has no login; the approved separate isolated-group accounts have no official provider link. Do not add those accounts to the protected original group, change the student user_id, reuse genuine sessions or forge a verified link without an explicit narrow approval. Full positive role-screen/download and eligible financial execution remain NOT TESTED;100% is not asserted.
- Regression33/33 in four affected download/batch/scheduler/auth files; published browser and PDF checks passed. No production schema promotion, financial send or additional publication.


## 2026-12-19 — Approved linked student and document read correction (09:07 UTC)
- Owner approved exactly one temporary student account linked to existing synthetic student1c885d90-4135-458c-a2b8-02c881114550. Created a student-only membership and conditional NULL→temporary user link; no guardian/staff/owner grant, financial source, official contact or document change.
- Initial genuine signed-in request failed: _wf_document_scopes called _wf_doc_context, whose review-write guard refuses financial_posting_enabled=true. Forward migration separates only the scope reader from that guard, preserving fixed Demo connection/org, active org/section, exact student authorization, revision, current contact and approved branch checks. Propose/decide still call the original write guard; internal reader remains service-only. Test database only, no production promotion.
- Shared accounting documentWorkspace now invokes the read-only scope validator instead of the review-write helper; this source change is not republished.61/61 regressions across five files, including enabled-read/blocked-review-write and inactive/archived refusal SQL tests.
- Real temporary Auth+app server functions returned the existing invoice1000/balance380 and500 receipt. Original WafeqOfficialDocument component mounted in a browser-only test harness (no added route or changed student navigation) rendered and downloaded official149413-byte, one-page PDF; desktop/mobile controls and other-student/other-org refusals passed; no page/console errors. Screenshot inspected. No mocked provider response or replacement PDF.
- Deliberate boundary: students have no financial navigation under existing owner rules, and synthetic_isolation hides this test student from directory/home. These safeguards were not bypassed or widened; harness evidence cannot be relabeled as normal student-page acceptance or independent Wafeq-origin case15.
- Cleanup restored student.user_id to NULL, deleted only the registered temporary membership and ended/parked its pooled account. No real account or financial record touched; original blocked250/150 operations still attempts0/provider ID NULL.
- Existing1724 linter notices predate the migration and remain under the owner's deferred general-review scope; no new notice introduced. No new financial send or additional publication. Full100% external integration is not asserted.

## 2026-12-19 — Remaining acceptance checked after publication approval (09:30UTC)
- Publication approval for the current document read correction was given after09:07 and publishing was requested in the preceding turn. This turn's real published browser check returned HTTP200 with no page/console errors and rejected an uncredentialed worker POST401. It does not identify the deployed server implementation or justify another blind publish.
- Affected regression58/58 in6 files passed: document review17, document access8, official download13, invoice batch10, scheduler wake6 and worker authorization4. These are separate from previously recorded full/load/lifecycle runs; no inflated cumulative total.
- Read-only net evidence:10/10 successful responses in the last10minutes, all containing financial results, latest09:26UTC. No authenticated manual dispatch or newly eligible financial execution was performed.
- Case15's existing pair, not a replacement: four official GETs returned invoice inv_9HeAfb37h2cqewvTJAvHk7 total115/balance65/PARTIALLY_PAID and payment pay_P2Cn4w7BG5ggwSDzjwe2H2 amount50. Both original PDFs downloaded153415/226176 bytes and parsed as one page each. No POST/PATCH/DELETE. Owner-reported direct creation remains the provenance source; lack of a matching operation cannot independently establish it.
- Installed verified contact link resolves to student031e5328-55ee-4a5d-9ab3-9e558884acc2, is_synthetic=false, no user_id. This is not the synthetic student in the narrow temporary-login approval. No account, membership, permission, contact or scope was altered to manufacture positive in-app acceptance.
- Remaining: legitimate authorized case15 in-app display/download; independent confirmation of the deployed read correction; exact separately approved external financial scenarios/eligible autonomous send. Existing isolated case18 privacy and synthetic original-viewer evidence remain valid at their recorded scopes. Full100% remains unproven, not an observed connection failure.

## 19 Dec 2026 — Wafeq workspace reorganization (presentation only)
- Scope: components, navigation, display state and UI tests only; no database, RPC, policy, worker, schedule or posting change; not published.
- Baseline before/after (read-only SQL, no connection test or sync run): «اختبار» b95a27b8-6adc-4f04-b752-1b8e1d7850f5 connected, org_jCBmR86vFM3esU, demo, revision 1, 4 live school links, 15 mappings, 259 operations with the latest on 18 Dec; «test» c97f7b09 pending with no organization. financial_posting_enabled was true before and after — the request assumed it was off; it was not toggled.
- Moved functions: student/customer matching, supplier links, C-Smart reference fixing, items map and service bindings, collection methods/outlets, reference tables and prior-document review now open from finance; the services UI keeps connection, read approval, branch links, sync monitor, connection audit, and collapsed advanced diagnostics (single-resource reads, checkpoints, Webhooks, worker result) and lifecycle actions.
- Evidence: 11/11 new workspace tests; isolated browser journey 10/10 (implicit default, school carried both ways, missing item opens its panel with school+key, single operations table, mobile selector without overflow, unavailable connection, restricted accountant, unavailable school, draft guard) with 0 application requests and 0 provider calls. This is component+router evidence with synthetic data, not a signed-in acceptance.
- Not verified: real signed-in owner/accountant screens, keyboard-only traversal, expired read approval in the browser.
- Full Wafeq suite after the reorganization: 1026/1028 on first run; the two failures were test steps that clicked a now default-open primary panel (documents register, student matching) and so closed it. Steps updated to the approved open-on-entry behaviour; affected files rerun 29/29. No handler or permission change.

## 19 Dec 2026 — Wafeq full experience redesign (presentation only, preview)
- Scope: wafeq-ui/workspace-context/follow-up/operations/phase1/customers/phase2/sync-monitor and wafeq.tsx, new wafeq-operation-presentation.ts, wf_detail URL key. No database, RPC, worker, sending rule, connection setting or provider write.
- Baseline before/after by read-only query: identical except last_sync_at (scheduled read sync 10:04 → 10:15 UTC). General posting is ON (one approved year) — reported, not changed.
- Evidence: isolated browser journey 16/16 (owner and restricted modes, synthetic cache, zero app/provider requests), 10 new unit checks, 14 updated control checks; full Wafeq suite on the final version 1038/1038 in 111 files (first run 1024/1038: 14 control tests still clicked the old inline details; updated to open the new panel, then full rerun).
- Limits: no real signed-in session; page-local reference/status filtering; timeline limited to events the list service returns.

## 19 Dec 2026 — Wafeq sections in the application sidebar
- Owner requested every accounting-integration section as a main-sidebar child. Added WafeqSidebarSections under the existing SfNav Wafeq entry: Follow-up, five accounting-setup panels, Customers/suppliers, and Operations/Documents-differences/Financial audit. Removed the duplicate in-page destination tabs, desktop panel list and mobile selectors; technical connection tabs are unchanged.
- Existing wf_tab links and permissions remain authoritative. Legacy receipts/contacts/logs/setup values still normalize; sidebar navigation retains wf_connection, school, filters, year and branch, and clears only the open operation detail. No database, RPC, role, provider, posting or publishing change.
- Evidence: full Wafeq suite 1044/1044 in113 files, including three new sidebar checks. Actual SfNav+TanStack Router isolated browser journey4/4 verified all ten links, legacy active state, preserved URL scope/filters, keyboard order,1280×1800 and390×844 without overflow; screenshots inspected, zero app/provider requests. Latest platform build OK. Real signed-in owner/accountant acceptance was not available and is not claimed.

## 19 Dec 2026 — Wafeq non-accordion internal presentation
- Replaced Wafeq details/summary accordions with always-visible work cards: clear heading/description/action headers, nested technical detail panels and contained scrolling for long records. Applied to connection/setup sections, customer/supplier advanced options, service links, document filters/details/related records, findings, historical links, bulk-review rows, collection channels and synchronization records.
- Existing dialogs, editors, forms, saved drafts, links, permissions and financial/provider handlers are unchanged. WafeqRecords now renders its existing content directly inside a bounded vertical region instead of a show/hide button; the synchronization document shortcut scrolls to the already-visible register.
- Evidence: focused52/52 then final full Wafeq+collection suite1058/1058 in114 files. Real presentation-component browser4/4 at1280×1800 and390×844: no details/summary, document lines/reconciliation/source visible without clicks, long records contained, no horizontal overflow, zero application/provider requests; screenshots inspected. Latest build OK. Synthetic component evidence only; no real signed-in session, data/provider write or publication.

## 19 Dec 2026 — Complete Wafeq usability attachment
- Preview-only presentation work. Five-step setup guide separates saved connection, verified connection, live reading consent, actual school links, setup completion and posting. It opens only authentication-specific fields, resumes wf_step across financial editor round trips, and requires actual saved/verified evidence rather than opened steps. Direct numeric URL step parsing is covered by regression.
- Read-only baseline: «اختبار» b95a27b8-6adc-4f04-b752-1b8e1d7850f5; «الراء» org_jCBmR86vFM3esU; demo/connected, revision1, reading fixed until2027-01-13T15:32:37.267+00:00, sync enabled, posting enabled;4 school links,15 mappings,5 methods,1 outlet. No credentials were queried or logged. Posting stays as confirmed, never toggled.
- Canonical collection editor is finance→setup/follow-up→channels: searchable method/outlet table, school/type/state filters, method-to-multiple-outlet relationships, exact requested record, separate permission tab and commissions. Existing sf_method_save/sf_outlet_save validation, readback, uncertain-write handling and dated tariffs are retained. Added leave guard for dirty channel dialogs. Outlet-readiness failure is explicit, and an outlet problem opens that outlet's original dialog.
- Wafeq accounting setup→«ربط القبض بوافق» shows base-method mapping separately from outlet operational accounts. Existing eligibility picker and mapping save/approval remain unchanged. Cash/mada round-trip links retain wf_connection/wf_school/wf_step, method/outlet and ch_* filters. Client-safe URL state is separate from the screen so operational modules do not pull setup handlers into startup.

| Removed duplication / overlap | Canonical destination | Unique functionality preserved |
|---|---|---|
| Embedded CollectionChannels inside Wafeq payments | Finance→Setup/follow-up→Collection methods/outlets | Permissions, default commissions, dated tariffs, settlement/matching settings and original handlers |
| Separate sidebar missing-dues and bulk-dues entries | Finance→Setup/follow-up→Dues setup, two modes | Missing list vs confirmed bulk creation; legacy v=bulk and v=pending valid |
| Possible confusion between cash/POS operation and configuration | Collection configuration link from cash/POS screen | Cash opening/closing, custody, transfers, bank deposits and dated settlement stay in boxes |
| Duplicate full page headers | Shared Wafeq scope header | School/connection picker, true read/posting state, test date and cross-link |
| Always-exposed technical diagnostics and source evidence | Optional single-level collapse | Children remain mounted, drafts retained; primary search/tables/issues stay visible |

- Primary follow-up gives larger desktop space to recent invoices/payments, with top-priority missing actions alongside and issues first on mobile. Main-sidebar panels remain the only accounting navigation; no second in-page setup menu was restored. Accounting references include accounts/cost centers and a clearly named reference-only payment list.
- Isolated browser14/14 on real components/cache-backed TanStack Router: primary invoice/payment screen, mapping-only Wafeq, mada commission editor and round trip, cash exact-record/draft cancellation and round trip, separate permissions, no-connection auth-specific fields, real-missing-step guide, restricted accountant uncertain detail, consent expiry, failed readiness, invalid explicit connection, table filters,390px overflow and keyboard activation. Zero page/console errors and zero app/provider requests. Desktop/mobile screenshots inspected. This is synthetic presentation acceptance, not an authenticated real-data session.
- Focused tests27/27 passed; earlier complete Wafeq+affected finance suite1195/1195 in128 files. Final rerun and read-only after comparison recorded below when finished.
- Limits: user-managed Auth refuses session issuance, so actual owner/accountant signed-in acceptance is unavailable. No real connection creation, channel changes, external sync, financial send, database/server/worker edits or publishing. Browser did not perform save/approval or download official files; existing mock regression covers channel saves/mapping eligibility and protected document/download logic. Legacy dues parsing/menu is tested, not a full signed-in academic-year route. Existing operation list still returns50-row pages and has page-local status/reference filters; chronology is limited to returned recorded timestamps. Wafeq mappings do not support independent per-outlet account mapping. A unique legacy customer unlink/manual panel remains because the phase-two roster does not replace those handlers; no unsupported merger was invented.

- Read-only after comparison: every connection field, school link, mapping, method and outlet matched the baseline except connection.last_sync_at advancing under the unchanged scheduled synchronizer. No user-triggered sync or configuration write. Immediate channel dirty notification plus ref-backed navigation guard was exercised in the browser: leaving after editing showed the confirmation, cancel retained the exact cash-outlet draft. Final suite result recorded after its completion.

- Actual unsigned app /app/finance?v=wafeq redirected to the existing sign-in screen with student/guardian tabs and no page errors. No authorized session was minted; the isolated cached components do not substitute for real-role authorization verification. Added isolated connection-form tests for explicit creation/confirmation, separate saved-vs-tested result, failed read verification, OAuth-only fields, cancel with no save and exact saved-ID guide continuation. Final aggregate result follows.

- Final aggregate after the last implementation/test change:1199/1199 tests in129 files (all Wafeq plus affected student-finance/collection tests), exit0. Separate new connection-form3/3; browser14/14 plus unsigned real-app protection1/1; latest platform build OK. No pending executable work for the requested presentation scope; live-session and publication limits remain explicit.


## 20 Dec 2026 — Student Excel import fees outside test backend
- Confirmed prepareImportedStudentFees rejected every non-test SUPABASE_URL before its caller-bound checks. Removed only that restriction from local fee preparation; simulation, approved test operations and financial worker restrictions remain untouched.
- Added VPS migration 20261220050800_student_import_fees.sql: same service-only fee writer as shared migration 20261218150333, safely replayable and removes the legacy callable writer if present. Keeps exact school/year enrollment, selected-term voiding, per-student dates, fee audit, paid/allocation/accounting-history refusal. No production migration was applied.
- Missing RPC deployment now reports an explicit update requirement and rejects fee preparation; never falsely succeeds or permits the invoice loop to bypass failed fees. Existing row-wise import, financeNew retry carry, existing-record protection and saved-student invoice handoff are unchanged.
- Verified 56/56 tests in 6 files: non-test and test handler URLs, edit/place authorization refusal, unavailable student, exact-year enrollment, missing RPC, protected history, actual isolated PostgreSQL first-only/second-only/both-term dates, legacy blank dates, replay and grants; parser/template and invoice regressions. Build OK after implementation/test changes.
- Limits: isolated SQL uses minimal schema fixtures, not a full VPS migration replay. No actual VPS deployment, genuine authorized import, or Wafeq financial send was attempted. User-managed Auth refused session issuance. Production activation needs separately approved app + migration deployment; no historical records automatically repaired.

## 20 Dec 2026 — Reviewed cloud/VPS release parity

The release review starts at actual VPS image 79369e00 and main d032cf55. The cloud replay failed at 20261217092505 because its installation assertion requires one populated cloud test connection. Existing application migrations remain byte-for-byte unchanged. Five new VPS migrations install the independent schema in dependency order: 20261220063340, 20261220063957, 20261220063341, 20261220063342 and 20261220063344. The existing banking path validator permits only the established closed installation guard for three exact schema counterparts. The operational mapping validates the PostgreSQL AST of two exact, hash-pinned schema suffixes; their cloud assertions/reconciliation are never application migrations on VPS. Two fixed cloud financial test authorizations remain cloud-only. No test connection, finance scope, academic fixture, student, credential or cloud identity is seeded on VPS.

Verification completed before publication: 151 release guard tests (10 database opt-in cases remain for the full CI stage), both network-none schema replays, actual read-only cloud/VPS catalogs, and TypeScript. The full application suite exposed one stale CORS expectation: the approved phone-free request-code response no longer contains masked. Its test now asserts the exact public DTO and absence of both masked and phone; all origin/header validation remains. The targeted CORS/ID tests pass. Full CI remains required for the final commit.

The fresh encrypted production archive was authenticated off-host with its key sealed by Windows DPAPI. Its isolated restore verified Auth, 15 Storage binaries (7,764,368 bytes), and six independently re-encrypted Vault secrets. All 196 pending migrations committed on that restored copy (975 to 1171). Projections of the existing columns and types in 581 existing public/Auth tables stayed identical; newly added columns are deliberately not mistaken for rewritten existing data. No existing table/column/type/row was removed or changed. Wafeq connections/operations, bank connections/accounts and finance scopes remained zero, the posting trigger remained installed, and no cloud test-identity row appeared. This is database/service restore evidence, not a full-host RTO claim.

The existing reviewed coordinator upgrade includes its two newly imported QA helper modules; it does not change runtime configuration, MCP, database privileges or application state. WATI template metadata GET returned HTTP 200 and approved matching variables/categories for the three existing templates and both new student-intake templates; no message, OTP or financial provider request was sent. Production publication still requires successful final GitHub checks and the existing exact-manifest deployment workflow.

The original multi-row synthetic student fixture conflicted with the newer student-number registry: all BEFORE INSERT allocations could precede AFTER INSERT registration. The fixture now follows the application's existing row-wise import contract, with the same four synthetic students and real uniqueness triggers. Full-schema financial acceptance additionally asserts four distinct assigned registry numbers. All 190 financial/proofless-late-proof checks and the permission regressions pass on the network-none empty replay; this is not a genuine provider, user login or browser-upload claim. No product numbering function, data migration or original database was changed by this fixture correction.

## 22 Dec 2026 — Preserve the pending browser boundary fix before continuing PR 31

The isolated real browser failed before rendering connected services: client-side phase-two ledger/service helpers imported financial.ts, which imports node:crypto. The pending correction moves the exact existing money/moneyText arithmetic to a dependency-free module and re-exports it from financial.ts for existing server callers. Browser helpers import only that module. Server hashing, signatures, transport, credentials and authorization remain unchanged. The pre-pause isolated run passed 134 financial/client-boundary regression tests, including a Node-crypto refusal mock; actual browser acceptance and all checks must be rerun on the merged latest source. This entry records preserved work, not production publication.

The resumed review merges main 21e33a30 into the existing PR 31 branch, retaining both documentation histories and the latest equivalent money module. Original databases remain read-only. The initial latest-source Linux suite passed 3041 tests, but 21 checks failed because Dockerfile.verify omitted eslint.config.js and the newly tested C-Pay handoff files. The verification image now copies the real ESLint config and the five explicit, non-secret C-Pay review files. No assertions are removed or weakened, and the corrected full suite remains required. No application deployment, migration, receiver startup, certificate issuance, DNS change or production configuration change is authorized in this review.

On 23 Dec, GitHub check 51106178029's annotation confirmed "The job has exceeded the maximum execution time of 40m0s". Its replay, finance, permission, unit/TypeScript, TLS, integration, package, VPS and Lovable build stages had succeeded. The same isolated job now has a bounded 60-minute outer budget; no stage, assertion, network boundary, trigger, authority or deployment approval changes. The final exact-head check must still conclude success. Local acceptance already passed 3062 tests with eight explicit provider/private-fixture opt-ins excluded, both schema replays, 190 synthetic financial checks, 14 real-browser desktop/mobile checks, complete recovery and preservation of 585 original tables including private policy backup. No original data or production runtime was changed.

The read-only Storage inventory then found six existing private VPS buckets versus eight cloud buckets. The two absent buckets are au-files (20 MiB, PDF/XLSX) and org-logos (2 MiB, PNG/JPEG/WebP/SVG). Their exact private descriptors are now included in the existing storage-buckets.json; README records a one-time, explicitly approved Storage API creation/readback step, preserving all existing bucket metadata, policies and objects. The descriptor remains declarative: neither reading it nor the existing release workflow provisions buckets. No bucket, policy, file or original database was modified during this review. The missing-bucket operational step must be completed after approval before claiming storage parity.

## 20 Dec 2026 — Student role reconciliation (test DB only)
- Labels: vice_principal «وكيل المدرسة», student_affairs «وكيل شؤون الطلاب», counselor «الموجّه الطلابي»; display only, system permission templates shown by base_role, custom template names untouched.
- Migrations 20261220094138, 20261220094428 and the mixed-role guard: _att_approval_recipients feeds escalate_absence, create_pickup_request, _pickup_delegate_set, att_tick and pickup_arrived; _att_nonvice_base replaces the vice-only exemption in _perm_base_pre332. No placement, record-edit or guidance change.
- Evidence: student-role-reconciliation-e2e 38/38 (incl. 4 browser accounts), UI/guidance 58/58, vice-att 11/11, placement-perm 24/24, perm6 20/20. lesson-att-e2e did not run (fixture stops before checks). Report: docs/student-role-reconciliation-2026-12-20.md.
- Limits: production function definitions and grants not readable from here (migration list only); nothing published or promoted; behavior/misconduct work not started.

## 20 Dec 2026 — Daily attendance verification and security classification (test only)
- Owner approved keeping current vice placement unchanged. No production write or publication. A single test-only migration 20261220110141 corrects active-substitute read via _la_read for the same daily slot/date; existing readers and writer rules remain.
- Lesson fixture now uses owner-approved year and explicit offered grade; test backend mismatch refuses execution. Cleanup is current-run registered only; the historical prefix cleanup was refused with 926 foreign notifications, never bypassed.
- Re-run: roles 38/38 (incl. 4 real-session browser controls), vice-att 11/11, placement 24/24, perm6 20/20, six focused unit files 27/27. Final lesson 56/56 incl. 3 browser sessions and official-row readback; total latest scoped checks 176/176 (not adding repeated runs).
- Live linter: 1724 security notices = 340 INFO + 1384 WARN (1 extension, 2 anonymous definer calls, 1381 authenticated definer calls); separately 530 performance notices. Full per-item classification saved in docs/student-role-security-classification-2026-12-20.csv. No findings fixed/ignored or broad security changes.
- Read-only definitions/grants: new attendance helpers service-only with fixed search_path; key attendance/guidance/membership tables retain RLS with no anonymous SELECT. Archived deep/security/dependency scans are stale, not evidence of a fully secure current release.
- Historic daily administrative correction/exception and missing-student notice routing remain distinct from attendance.approve. The final report records the isolated diagnostic, not a security acceptance for that policy. No next development phase started.
- Post-migration role run repeated successfully: 38/38 with all 4 browser roles, synthetic org retired and accounts released. Before/after full security issue text was identical; latest build OK, browser page/console checks clean.

## 2026-12-20 — إصدار فواتير Excel يدويًا، مسار السداد، مستندات وافق بتصميم ركاز (بيئة الاختبار فقط)
- الاختبارات: المجموعة الكاملة 2708 ناجحة، وتعثر واحد سابق غير مرتبط (mobile-login-cors). اختبارات جديدة: sf-allocation 4، wafeq-payment-invoice-approval 6، wafeq-official-documents 4، wafeq-collection-progress 6، wafeq-selected-invoices 8.
- المتصفح (منشأة اصطناعية معزولة ثم أزيلت): شاشة السداد 6/6 على 1280 و390.
- قراءة وافق فقط للطالب الاصطناعي 0002: 25/25، 46 طلب GET وصفر كتابات، إعدادات الإرسال دون تغيير.
- لم يُختبر: الإصدار الفعلي والاعتماد الفعلي عند السداد (بانتظار موافقة الإرسال)، رحلة الحوالة في المتصفح، شاشة الفواتير في المتصفح.

## 21 Dec 2026 — collection dialog correction and organization
- Carried-fee priority/red badge now uses only sf_get.previous obligation IDs, not current-year due dates; exact-cent allocation, deduplication and excess refusal retained.
- Payer selected from known/default/saved names before displaying in a read-only field; explicit new-name option preserves sf_payer_save and frozen payload payer_name.
- Reference no longer always visible for cash: optional reveal. Other methods and required evidence remain visible; reference is distinguished from the generated receipt number.
- Summary cards, distinct fee/payment cards, fixed header/footer and internally scrolling body; desktop 1280×1800 and phone 390×844 inspected.
- 38/38 focused tests; isolated browser uses the actual StudentFinance with stubbed dependencies, not live sessions or actual financial writes. Screenshots /tmp/browser/collection-redesign. No DB, provider, production, permissions or publication changes.

## 21 Dec 2026 — Wafeq-only statements and receipt documents
- Every existing StatementButton (account/student list/selected students/guardian/child) now opens WafeqAccountDocuments and reads Wafeq immediately. Multi-student results remain separate, not a local ledger aggregate. Connection/read failure and incomplete data show no substitute zero or local document.
- All receipt viewers/register/family/previous-balance/collection-success entries read Wafeq documents only. Removed local receipt HTML/print/PDF implementation; local collections remain operational facts, not official receipts. Payer snapshots no longer fill official receipt fields; absent provider fields remain unavailable. Unconfirmed payments cannot print as confirmed receipts.
- Actual approved test-synthetic student 0002: before change the journal description was the invoice reference; the official invoice line had «رسوم دراسية | الطفولة المبكرة | الثاني\nالفصل الدراسي 1». Exact official journal-to-invoice matching now displays that same source text and official invoice number. Unknown/ambiguous references retain source journal prose, never guessed tuition or another student's description. Independent document balance check unchanged. Each diagnostic run:13 GET, zero provider writes.
- Browser runtime revealed node:crypto imported through statement money helpers; extracted the identical exact-decimal helpers to browser-safe wafeq/money.ts and re-exported from financial contracts. Contract identity/hash logic unchanged.
- Focused checks 178/178 in11 files (includes127 financial contracts); desktop1280×1800 and phone390×844 on actual StudentFinance/shared reader in a stubbed environment pass direct button, tuition, period opening, receipt details, failed/incomplete/missing scope, no fallback, fit and Excel download. Screenshots /tmp/browser/wafeq-only inspected; actual /auth renders. This is not signed-in live navigation acceptance.
- No database migration, financial write, production change, sending switch change or publication. Existing Wafeq read backend remains test-only; unavailable outside it is explicit, not silently local. Full Wafeq/finance regression result recorded below when finished.
- Full Wafeq/affected student-finance regression:1270/1270 in137 files; after the final no-receipt recovery and unconfirmed-print guard, focused157/157 in6 files passed. Latest platform build OK. Browser Excel downloads verified on both sizes; PDF/physical printing not exercised this turn.

## 21 Dec 2026 — Direct Wafeq receipts register and readable document identity
- Rule: every official receipt/movement uses Wafeq facts; the branch receipt register displays all authorized receipts without choosing a student; technical IDs are not document numbers. Original official numbers remain unchanged, including long RZ-TEST numbers, wrapped in the screen/print layout.
- Read coverage: finance receipt register violated the rule by opening a student chooser (fixed); shared account reader and Wafeq invoice-document list used technical identity fallbacks (fixed); official receipt model and print/Excel projection used missing invoice IDs (fixed); collection recovery labelled a payment ID as a receipt number (fixed). Student account, selected-student and previous-balance statement wrappers use the shared reader; family/child receipt entries also use it and inherit the numeric-display fix. Family selection remains limited to the existing family context, not the branch register.
- Source/background coverage: phase2StudentStatement + phase2Documents read with unchanged exact contact/branch/approval fences; the statement resolver now also matches exact document numbers in journal prose and uses exact allocated invoice line descriptions for payment prose. Unknown/ambiguous movements never guess by amount. Worker/collection-progress read path inspected: IDs remain internal proof/recovery identifiers, no official-number mutation. No change to paid/sent/refunded records, RPCs, RLS, settings, fixture data or sending.
- Register reads fresh per-student official documents in batches of ten, at most two students concurrently; continues automatically through all authorized branch identities. Search uses the existing RLS-bound identity/guardian search index plus official receipt numbers; partial/blocked reads and in-progress search results are explicit. No local financial fallback. Receipt detail preserves its source connection.
- GET-only live evidence for approved synthetic student0002:13 Wafeq GETs, zero writes; four movements still match380.00. Invoice and three payments now show exact tuition/term source wording; the payment API returned no human receipt number, so no pay_* substitute is shown. The actual long invoice number is the source number, not an ID fallback. Student9277 was not found in the approved diagnostic school; the reported9900 movement is not identified or verified.
- Focused27/27 in5 files; isolated actual-component browser at1280×1800 and390×844 passes automatic12-student enumeration over two batches, all four search modes, opening receipt detail and page fit. Screenshots under /tmp/browser/wafeq-register inspected. Actual localhost application renders; signed-in live finance acceptance and physical PDF/printing are unverified, not claimed.
- Final focused31/31 in6 files after updating the obsolete receipt-ID display expectation; additional desktop/mobile statement checks pass the full long official invoice number, source tuition and independent balance control. Existing failed test expected pay_* as visible prose; corrected to missing-number wording while retaining the exact documentId sent to the authorized detail reader.
- Final full Wafeq/student-finance regression1220/1220 in133 files passes after the final changes; latest platform build OK. No production publication or provider financial writes.

## 21 Dec 2026 — Jawhara exact receipt read
- Corrected earlier diagnosis: query csmart_no9277, not student_no9277. Jawhara Walid is in Dahia girls with an active verified contact on the current test connection. Complete live authorized GET comparison: one payment500 dated2026-12-20, one visible, no excluded payment/scope error; statement10400 debit less500 credit equals9900, matched. Eight Wafeq GETs, no financial writes. This is not proof about another Wafeq organization or published session.
- Receipt register now shows C-Smart before the empty legacy number and opens Wafeq statement beside each receipt using its same connection. No contact matching, visibility policy or sending change.
- Signed-in check unavailable: user-managed Auth cannot provide a sandbox session. Actual missing-receipt list in user session remains unverified.
- Focused11/11 in2 files; isolated actual-component browser1280×1800/390×844 passed canonical-number search, receipt and same-row statement, no horizontal document overflow; build OK. User-signed-in receipt screen and published parity remain unchecked.

## 21 Dec 2026 — Receipt rows only and all-provider comparison
- Removed the rejected account-statement button from receipt-register rows. Canonical C-Smart display retained.
- Complete authorized owner GET-only read of current connection returns9 payments over7 contacts; every payment maps to a linked student and every per-student read returns the same count without scope/payment errors.5 payments belong to real students (9152,9277,10000,10003,10021);4 belong to synthetic test students intentionally excluded by existing receipt-register isolation. Every linked student belongs to Dahia girls.23 GET, no provider writes. This does not establish parity with another provider organization or the user published session.
- Existing historical screenshot described Elite girls, unlike this verified source school. Current image pair is not attached in this turn; discrepancy remains open pending exact current screen scope or missing receipt references. No access/branch/link/sending changes.
- Focused11/11 passed; isolated desktop/mobile browser verifies removal of statement button, retention of receipt detail and all four search modes; build OK. Actual signed-in discrepancy remains open.

## 21 Dec 2026 — Nasser original receipt and cached register
- Live GET-only Nasser9152 read: payment500 dated21Dec2026 exists and passes the current authorized student read. Initial detail returns contact/account IDs and blank reference; expand=contact,paid_through_account,journal returns the actual customer name and payment-account name while preserving ownership/allocation checks.
- Authorized original Wafeq PDF downloaded and text-read without OCR: serial SYS-CUS-PAY-10, customer Nasser Badr, received500SAR, paid-through account116. The official number is present in PDF but absent from reference/payment_number JSON; legacy_id was not substituted.
- Shared receipt viewer now prepares/renders/downloads/prints the already-authorized original PDF, including its serial/customer/account; no rebuilt incomplete receipt is offered on failure. Invoice and statement paths unchanged.
- Receipt register uses user/capacity/school identity-scoped2-minute freshness,10-minute memory retention, background refresh without hiding rows and existing Wafeq invalidation after settlement. No persistent local store or additional ledger.
- Focused32/32 in6 files passed. Isolated desktop/mobile actual shared reader renders and downloads a clearly marked synthetic PDF fixture (bytes checked); separate browser rasterization of Nasser’s actual authorized PDF succeeded. Isolated Vite symlink resolution initially served worker?url as raw JS; fixed test-server preserveSymlinks, no app change for that fixture-only issue. Physical print and user-signed-in navigation remain unverified.
- In-page original preview scales to the available screen width; paper print retains unmodified A4 page layout.

## 21 Dec 2026 — Complete receipt loading rather than a slow partial roster
- Previous register probed each student separately (two identities at a time), including students with no payments; pagination effect did not depend on completed page count. Added completed-page dependency and a versioned cache key to restart old incomplete reads without losing the new register's navigation cache.
- Authenticated getWafeqReceiptConnections discovers only verified same-organization/connection links among at most100 caller-readable students in the selected school. Every returned identity passes _wf_p2_authorize and all document/detail/download fences remain in force. Owner-only fast path uses existing complete phase2Read payments enumeration to select exact paying contact IDs; delegated readers never attempt an organization-wide provider read. Discovery failures remain errors, not certified empty results.
- Renewed live current-connection comparison:9 payments across7 contacts;5 belong to actual students (9152,9277,10000,10003,10021),4 to existing isolated synthetic students. All exact per-student reads agree, no excluded real payments,23 GET and no writes.262 verified links confirm why merely skipping unlinked students would not solve the owner's delay.
-43 focused tests in7 files passed, including259 students over3 pages with5 receipts and the final student's receipt; permission refusal, scoped discovery, owner index failure, cache/invalidation, original PDF and existing document controls covered. Desktop1280x1800/mobile390x844 isolated real-component browser verifies complete list, four searches, navigation cache and refresh. Fixture startup module resolution corrected with project node_modules symlink; no app dependency changes.
- User-managed Supabase Auth refuses sandbox session minting; actual signed-in/published screen remains unverified. No source-data changes, financial sends or publication.

## 21 Dec 2026 — Rikaz receipt presentation, complete cached list and Western digits
- Owner rule: Wafeq supplies every financial receipt fact and the exact official serial; Rikaz supplies the presentation, with «ريال سعودي» beneath SAR amounts. Receipt/statement buttons remain distinct. All displayed numbers use 0–9 without changing stored values or calendars.
- Register uses one complete result (bounded1000-student discovery chunks; two paying identities at a time), not incremental visible pages. Source/expanded detail/serial caches are scoped by user, active capacity, student and connection; complete list by school and sorted authorized identities. Freshness30min/retention60min, no automatic navigation/focus refetch; explicit refresh and existing collection invalidation remain. No browser/device persistent financial store.
- phase2Documents parallelizes independent invoice/credit/payment reads and expands contact/account/journal, preserving all before/after read consent, link, branch and allocation fences. Expanded verified payment objects seed detail cache so opening a listed receipt avoids its redundant detail read.
- Wafeq JSON omits some official serials and reference is a different field. Authorized original PDF selectable text supplies a unique SYS-CUS-PAY serial only; no OCR, ID/amount matching, reference substitution, guessed serial or financial write. Text-only extraction replaces expensive rasterization for this flow; original-document tools remain explicit original tools. Missing required fields block print/export.
- Read receipt entry points: student accounts (student-accounts.tsx/statement.tsx), ordinary collection completion (student-finance.tsx), staff and historical receipts (finance-tools.tsx/previous-detail.tsx), family receipts (family-finance.tsx), all through WafeqAccountDocuments. The separately built invoice-document viewer (wafeq-invoices.tsx) receives the same serial/text/currency/template correction. Integration WafeqOfficialDocument explicitly requests the original; not changed into a local financial source. Collection-handoff.ts, collection-progress.ts and wafeq-financial.server.ts retain their recorded/approved/confirmed distinction; no past settlement, sending gate, source data or permission changes.
-123 focused tests passed across28 files; isolated desktop1280×1800/mobile390×844 checks complete list, four searches, navigation/reopening cache, actual authorized Nasser PDF serial SYS-CUS-PAY-10 extraction, Rikaz markup, print popup and real PDF downloads. Native numeric/date inputs use English language and shared Calendar Latin numerals. User-managed Auth refuses sandbox session minting; actual signed-in screen and live-provider latency remain unverified; no publish.

### Numeric surface code audit
Read formatting call sites across the following files. Direct Arabic formatters now request Latin digits; shared localeOf/lo/loc/lc/arLoc keep language/calendar and request Latin digits, translated display strings normalize digits without modifying source records. Raw numeric DTOs/server/SQL are not reformatted or rewritten. Files listed here are code-read, not claims of a browser visit to every page.
- `src/components/confirm.tsx` — 30; direct/shared formatting call sites read.
- `src/components/crud-page.tsx` — 622; direct/shared formatting call sites read.
- `src/components/notification-toasts.tsx` — 51; direct/shared formatting call sites read.
- `src/components/owner-portal.tsx` — 198; direct/shared formatting call sites read.
- `src/components/placement-history.tsx` — 8; direct/shared formatting call sites read.
- `src/components/staff-directory-filter.tsx` — 20; direct/shared formatting call sites read.
- `src/components/staff-directory.tsx` — 24; direct/shared formatting call sites read.
- `src/components/student-withdraw.tsx` — 73; direct/shared formatting call sites read.
- `src/components/work-today.tsx` — 56; direct/shared formatting call sites read.
- `src/i18n/core.ts` — 46, 47, 49, 51, 52; direct/shared formatting call sites read.
- `src/i18n/ws22.ts` — 12, 971; direct/shared formatting call sites read.
- `src/i18n/ws23.ts` — 1759, 1760, 1765, 1767, 1770, 1772; direct/shared formatting call sites read.
- `src/i18n/ws25-fmt.ts` — 8, 12; direct/shared formatting call sites read.
- `src/i18n/ws26.ts` — 4; direct/shared formatting call sites read.
- `src/i18n/ws27-labels.ts` — 24, 59; direct/shared formatting call sites read.
- `src/i18n/ws28.ts` — 4950; direct/shared formatting call sites read.
- `src/i18n/ws29.ts` — 492, 498; direct/shared formatting call sites read.
- `src/lib/attendance.ts` — 22; direct/shared formatting call sites read.
- `src/lib/au-files.server.ts` — 26, 27; direct/shared formatting call sites read.
- `src/lib/comm.tsx` — 39, 40; direct/shared formatting call sites read.
- `src/lib/continuation.ts` — 7; direct/shared formatting call sites read.
- `src/lib/export.ts` — 17, 34; direct/shared formatting call sites read.
- `src/lib/homework.ts` — 32; direct/shared formatting call sites read.
- `src/lib/hr-sheet.ts` — 75; direct/shared formatting call sites read.
- `src/lib/month.ts` — 13; direct/shared formatting call sites read.
- `src/lib/people-import.ts` — 117; direct/shared formatting call sites read.
- `src/lib/presence.tsx` — 71, 81; direct/shared formatting call sites read.
- `src/lib/wa-time.ts` — 6; direct/shared formatting call sites read.
- `src/lib/wafeq-display.ts` — 40; direct/shared formatting call sites read.
- `src/routes/auth.tsx` — 133; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/admin.index.tsx` — 299; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/communication.tsx` — 146; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/family-visits.tsx` — 198, 199, 285; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/guardians.tsx` — 157; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/hr.tsx` — 410, 515; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/hr_.contracts.tsx` — 214, 309; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/hr_.performance.tsx` — 211; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/hub.tsx` — 40; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/members.tsx` — 206, 230; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/permissions.tsx` — 277; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/pickup.tsx` — 158; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/platform.tsx` — 65, 113; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/results.tsx` — 52; direct/shared formatting call sites read.
- `src/routes/_authenticated/app/schools.tsx` — 178; direct/shared formatting call sites read.
- `src/lib/student-finance/labels.ts` — 24; direct/shared formatting call sites read.
- `src/components/admin/shared.tsx` — 47, 155, 156; direct/shared formatting call sites read.
- `src/components/admissions/internal-transfer.tsx` — 27, 28; direct/shared formatting call sites read.
- `src/components/admissions/page.tsx` — 28; direct/shared formatting call sites read.
- `src/components/attendance/field-test-guide.tsx` — 34; direct/shared formatting call sites read.
- `src/components/attendance/lessons.tsx` — 225, 235, 271; direct/shared formatting call sites read.
- `src/components/attendance/scanner.tsx` — 43; direct/shared formatting call sites read.
- `src/components/attendance/tick-status.tsx` — 7; direct/shared formatting call sites read.
- `src/components/automation/auto-reports.tsx` — 17; direct/shared formatting call sites read.
- `src/components/automation/lib.ts` — 16, 17; direct/shared formatting call sites read.
- `src/components/automation/page.tsx` — 201; direct/shared formatting call sites read.
- `src/components/banking/financial-workspace.tsx` — 35, 157; direct/shared formatting call sites read.
- `src/components/banking/import-wizard.tsx` — 63; direct/shared formatting call sites read.
- `src/components/banking/matching.tsx` — 21, 22; direct/shared formatting call sites read.
- `src/components/banking/reconciliation.tsx` — 23; direct/shared formatting call sites read.
- `src/components/banking/sync-panel.tsx` — 34; direct/shared formatting call sites read.
- `src/components/comm/classes.tsx` — 105; direct/shared formatting call sites read.
- `src/components/comm/new-chat.tsx` — 143; direct/shared formatting call sites read.
- `src/components/dashboard/branches.tsx` — 11; direct/shared formatting call sites read.
- `src/components/dashboard/central-hr.tsx` — 68; direct/shared formatting call sites read.
- `src/components/dashboard/follow-up.tsx` — 32; direct/shared formatting call sites read.
- `src/components/dashboard/home.tsx` — 35; direct/shared formatting call sites read.
- `src/components/dashboard/kit.tsx` — 118, 119; direct/shared formatting call sites read.
- `src/components/dashboard/week-calendar.tsx` — 38; direct/shared formatting call sites read.
- `src/components/education/desk.tsx` — 28; direct/shared formatting call sites read.
- `src/components/education/plan-board.tsx` — 19; direct/shared formatting call sites read.
- `src/components/education/plan-detail.tsx` — 25; direct/shared formatting call sites read.
- `src/components/education/plan-wizard.tsx` — 22; direct/shared formatting call sites read.
- `src/components/education/teacher-plan.tsx` — 19; direct/shared formatting call sites read.
- `src/components/evaluation/charts.tsx` — 19; direct/shared formatting call sites read.
- `src/components/events/calendar.tsx` — 91; direct/shared formatting call sites read.
- `src/components/events/shared.tsx` — 93, 94; direct/shared formatting call sites read.
- `src/components/family-visits/shared.tsx` — 104; direct/shared formatting call sites read.
- `src/components/family/child-overview.tsx` — 136, 151, 154; direct/shared formatting call sites read.
- `src/components/family/requests.tsx` — 20; direct/shared formatting call sites read.
- `src/components/family/student-day.tsx` — 13; direct/shared formatting call sites read.
- `src/components/family/timetable-view.tsx` — 16; direct/shared formatting call sites read.
- `src/components/gifted/nomination-wizard.tsx` — 19; direct/shared formatting call sites read.
- `src/components/grades/gradebook.tsx` — 71; direct/shared formatting call sites read.
- `src/components/grades/sheet.tsx` — 28; direct/shared formatting call sites read.
- `src/components/guidance/agenda.tsx` — 19; direct/shared formatting call sites read.
- `src/components/guidance/case-run.tsx` — 24, 25; direct/shared formatting call sites read.
- `src/components/guidance/cases.tsx` — 24, 114, 153; direct/shared formatting call sites read.
- `src/components/guidance/programs.tsx` — 21, 66; direct/shared formatting call sites read.
- `src/components/guidance/referral-wizard.tsx` — 20; direct/shared formatting call sites read.
- `src/components/guidance/referrals.tsx` — 93; direct/shared formatting call sites read.
- `src/components/guidance/reports.tsx` — 84; direct/shared formatting call sites read.
- `src/components/health/health-file.tsx` — 38; direct/shared formatting call sites read.
- `src/components/hr/assets.tsx` — 15; direct/shared formatting call sites read.
- `src/components/hr/attendance.tsx` — 25; direct/shared formatting call sites read.
- `src/components/hr/contracts-shared.ts` — 26; direct/shared formatting call sites read.
- `src/components/hr/doc-date-picker.tsx` — 14, 44, 46, 49; direct/shared formatting call sites read.
- `src/components/hr/money.tsx` — 29; direct/shared formatting call sites read.
- `src/components/hr/p8-self.tsx` — 64; direct/shared formatting call sites read.
- `src/components/hr/pd-hours.tsx` — 17, 18; direct/shared formatting call sites read.
- `src/components/integrations/new-connection.tsx` — 49; direct/shared formatting call sites read.
- `src/components/integrations/shared.tsx` — 56; direct/shared formatting call sites read.
- `src/components/integrations/wafeq-bulk-invoices.tsx` — 20; direct/shared formatting call sites read.
- `src/components/integrations/wafeq-documents.tsx` — 100; direct/shared formatting call sites read.
- `src/components/integrations/wafeq-phase1.tsx` — 77; direct/shared formatting call sites read.
- `src/components/integrations/wafeq-phase2-services.tsx` — 176; direct/shared formatting call sites read.
- `src/components/integrations/wafeq-ui.tsx` — 81, 132; direct/shared formatting call sites read.
- `src/components/integrations/wafeq.tsx` — 169; direct/shared formatting call sites read.
- `src/components/maintenance/need-panel.tsx` — 20; direct/shared formatting call sites read.
- `src/components/maintenance/shared.ts` — 56, 57; direct/shared formatting call sites read.
- `src/components/org-docs/archive-model.ts` — 8; direct/shared formatting call sites read.
- `src/components/people/person-card.tsx` — 32; direct/shared formatting call sites read.
- `src/components/platform/platform-notices.tsx` — 75; direct/shared formatting call sites read.
- `src/components/platform/signup-requests.tsx` — 37; direct/shared formatting call sites read.
- `src/components/procurement/needs.tsx` — 22; direct/shared formatting call sites read.
- `src/components/procurement/shared.tsx` — 72, 75, 90, 95; direct/shared formatting call sites read.
- `src/components/properties/page.tsx` — 28, 153; direct/shared formatting call sites read.
- `src/components/reports/core.ts` — 14; direct/shared formatting call sites read.
- `src/components/reports/more.ts` — 75, 83; direct/shared formatting call sites read.
- `src/components/student-finance/boxes.tsx` — 22, 39; direct/shared formatting call sites read.
- `src/components/student-finance/channels.tsx` — 635; direct/shared formatting call sites read.
- `src/components/student-finance/outlet-report.tsx` — 18; direct/shared formatting call sites read.
- `src/components/student-finance/pages.tsx` — 134; direct/shared formatting call sites read.
- `src/components/student-finance/sf-i18n.ts` — 22, 23, 36, 37, 39; direct/shared formatting call sites read.
- `src/components/student-finance/student-finance.tsx` — 86, 127, 206, 404; direct/shared formatting call sites read.
- `src/components/student-finance/wafeq-invoices.tsx` — 94, 101; direct/shared formatting call sites read.
- `src/components/supervision/dash.tsx` — 19; direct/shared formatting call sites read.
- `src/components/supervision/forms-model.ts` — 36; direct/shared formatting call sites read.
- `src/components/supervision/forms.tsx` — 25; direct/shared formatting call sites read.
- `src/components/supervision/lo-actions.tsx` — 20; direct/shared formatting call sites read.
- `src/components/supervision/model.ts` — 82; direct/shared formatting call sites read.
- `src/components/supervision/pd-model.ts` — 70; direct/shared formatting call sites read.
- `src/components/supervision/pf-model.ts` — 32; direct/shared formatting call sites read.
- `src/components/supervision/pf.tsx` — 20, 31; direct/shared formatting call sites read.
- `src/components/supervision/res.tsx` — 54; direct/shared formatting call sites read.
- `src/components/support/whatsapp-actions.tsx` — 130; direct/shared formatting call sites read.
- `src/components/support/whatsapp-transfer.tsx` — 17; direct/shared formatting call sites read.
- `src/components/ui/calendar.tsx` — 36, 158; direct/shared formatting call sites read.
- `src/components/ui/chart.tsx` — 225; direct/shared formatting call sites read.
- `src/components/ui/sidebar.tsx` — 229, 237, 238, 241; direct/shared formatting call sites read.
- `src/components/automation/designer/designer.tsx` — 304; direct/shared formatting call sites read.

- Completed full suite:2738 passed,8 skipped,1 failure in untouched mobile-login-cors.test.ts (expects obsolete masked field while mobile-login-http.ts intentionally returns challenge only). Both files match HEAD; no sign-in/privacy behavior changed to satisfy an unrelated test. All123 change-focused regressions pass. Final receipt downloads are valid single-page PDFs on desktop/mobile; no user-provided payment was recorded or retried.

## 2026-12-21 — Receipt payer, fee statement and blank stamp
- Official Wafeq serial, amount, customer and payment account remain unchanged. Rikaz template adds an explicitly attributed frozen settlement section (chosen payer, recorded method, payment reference, notes), a per-fee paid-amount table, and empty stamp/signature areas shared by screen, print and PDF.
- The caller-RLS collection/receipt read attaches only a unique same-student/org confirmed Wafeq payment ID backed by a succeeded same-connection payment.create operation. Exact decimal totals must match; missing/invalid/partial amounts, reversed collections and unproven links cannot manufacture supplementary payment facts.
- Tuition/transport/uniform/books labels and exact named extra-fee lookup identify the paid item. Historical year/term stay visible; a previous-year badge requires an authorized original-year start before the single academic year covering the actual payment date. No due-date inference. Wafeq invoice descriptions appear alongside their own allocation, without dividing a partial invoice payment among invoice lines by guesswork.
- Focused tests cover immutable official values, frozen payer precedence, missing payer, prior/current year, exact extra names, matching/sum rejection, caller scope and same-connection operation proof. Isolated template checked at1280x1800 and390x844; payer, fee amounts and stamp visible, A4 print PDFs generated. Shared component test verifies identical payer/stamp in print markup. Fixture content is synthetic, not a real payment.
- Real signed-in user account and live supplement linkage were not exercised. No database writes, payment creation/retry, provider write, configuration change or publication.


## 2026-12-21 — Receipt layout and current remaining invoice balance
- Renamed signature to «التوقيع»; removed invoice-allocation table, rejected settlement heading and absent-link paragraph. Verified payer and fee-amount details remain conditional on the existing exact-link proof; blank stamp remains.
- Shared account-document and invoice-dialog receipt paths now include current remaining issued-invoice balance from the same authorized Wafeq document read, using the existing document control. It is explicitly current, not a frozen balance on the receipt date. Missing arrays, branch scope notices, payment/credit failures, hidden payment scope or invalid invoice balances cannot render a substitute zero. No new provider calls, permission changes or local financial fallback.
- 46 tests in 7 receipt files pass, including current balance, genuine zero, incomplete reads, component display and identical print data. Isolated template at 1280x1800 and 390x844 verified retained payer/fees, removed invoice table/copy, signature and 9900.00 remaining; A4 PDFs generated. Fixture names and amounts are synthetic. Latest build entry passes.
- No actual signed-in user session/live remaining balance exercised; no financial or database writes, payment retry or publishing.

## 2026-12-21 — Rikaz receipt visual refinement
- Elevated receipt amount and current remaining invoice balance into a unified two-tone summary; student/payment data use spaced label/value panels rather than dense bordered cells. Verified payer and fee descriptions retain their existing conditional data, with quieter fee rows and deliberate signature/stamp spaces.
- Shared template serves the existing receipt screen and print paths. No financial logic, source values, missing-field rules, authorization, branding service or provider calls changed.
- 15 regression tests in three receipt files pass. Isolated actual template at1280x1800 and390x844 passed exact payer/fees/amount/remaining/signature checks and no-horizontal-overflow check; screenshots inspected and A4 PDFs generated. Fixtures are synthetic; real signed-in user account not exercised. No database writes, financial sends or publication.

## 2026-12-21 — Details-first formal receipt
- User correction: student/payment/payer panels and verified fee breakdown precede total/current remaining balance; signature and stamp remain below amounts. Replaced dashboard-style dark summary with pale total/white balance, restrained square borders and white section headings.
- Existing financial facts, conditional settlement proof, current-balance rules, missing fields and shared branding unchanged. No data or provider writes or publication.
- 15 receipt tests pass. Isolated real template at1280x1800 and390x844 verified data/fee blocks above amounts and amounts above signatures, no horizontal overflow, exact source values and one-page A4 output. Screenshots inspected. Synthetic content only; actual signed-in account not exercised.

## 2026-12-21 — Restore fee descriptions independently of local settlement
- Confirmed template defect: fee table existed only inside r.settlement, although officialReceipt already carried exact linked Wafeq invoice descriptions. Removing invoice section had suppressed these descriptions for external/unlinked payments.
- receiptFeeLines prioritizes exact settlement lines, otherwise retains each Wafeq invoice-payment allocation with its invoice descriptions; a partial mixed-invoice payment remains one amount and an explicit note forbids interpretation as guessed per-fee allocation. Unknown descriptions remain visible and named. No invoice table restored.
- Shared receipt template now always shows «البيان — المبلغ يخص». Flat sections, stronger type and a dark statement heading replace card-heavy layout; student/payer data precede statement and totals/signature/stamp.
-19 tests in three receipt files pass, including tuition/bus without a settlement, mixed-invoice partial payment, exact settlement precedence and unavailable description. Isolated real template on1280x1800 and390x844 verified linked settlement and Wafeq-only description paths, exact values, removed invoice section and one-page A4 outputs. Screenshots inspected; synthetic fixtures only, no live signed-in receipt acceptance. No financial/provider/database writes or publication.

## 2026-12-21 — Receipt table readability
- Removed the rejected invoice-source/distribution explanatory sentence from shared receipt markup without changing source selection or allocation rules.
- Fee descriptions15px, table payment amounts20px with a subtle separate column, total36px and current remaining34px; clearer header/dividers and print spacing keep signature/stamp on the same A4 fixture page.
-19 receipt tests pass. Browser checks at1280x1800 and390x844 verified both settlement and external-invoice description paths, note absence, computed15/20/36px sizes and exact source values. Four A4 PDFs each one page, screenshots inspected. Synthetic data only; live signed-in receipt not checked. No financial/data/provider changes or publication.

## 2026-12-21 — Receipt identity, unified money and approved excess credit (test only)
- Receipt identity is read with the caller's RLS client (src/lib/wafeq-receipt-identity.server.ts): student name/number with leading zeros, school, and the single verified followed guardian's name/ID. Several guardians, none, or a denied read leave the fields unavailable with a named reason and mark matching «غير مكتملة»; the payer stays in its own unchanged field. Screen, print and PDF share one template.
- All receipt amounts render through receiptMoney (exact cents, 500 → 500.00, never rounded; invalid → unavailable).
- Excess: owner-approved Dec21. sf_collect accepts credit_amount + received_amount only when received = allocations + credit and sf_collection_credit_status finds one connected approved school connection with approved D10 advance (or unallocated + D22 credit_note). Otherwise the whole collection is refused. sf_transfer_submit review amount follows the recorded collection; receipt snapshot stores credit_amount. Applied to the test backend via migration 20261221081617; source db/sf-collection-excess.sql. Existing worker already maps the remainder to Wafeq credit_notes.
- Evidence: PGlite 6/6 (600/500, replay, mismatch, over-allocation, D22, bank review, snapshot); unit 10 new/changed; isolated real-component browser at 1280 and 390: dialog 4/4 (blocked without policy with zero requests; one request with 500/100.00/600.00 and unchanged payer) and receipt 2/2 with one-page A4. Full Wafeq + student-finance suite 1311/1311 in 142 files. Synthetic fixtures only.
- Read-only finding: connection «اختبار» has no approved D10/D22 mapping, so credit confirmation is currently blocked there by design.
- Not proven: real Wafeq write/readback of a credit, signed-in browser journeys (no session for user-managed Auth), production. Linter: sf_collection_credit_status is an intentional guarded (_sf_guard collect) authenticated RPC, same pattern as other sf_* RPCs. No provider writes, settings changes or publication.

## 2026-12-21 — Layla receipt visibility after external payment
- GET-only live read verified student 9309 has one Wafeq payment of 1000 dated 2026-12-21, created at 08:26:44; phase2Documents returns that same payment with no payment error or scope notice. The local collection read was not established by that combined-query output; a subsequent single query confirmed the linked collection (see payer verification below). No financial write or replacement receipt was attempted.
- The register retained complete-v3 results for 30 minutes and disabled remount/focus revalidation, so an external Wafeq payment could leave a cached absence visible. Version complete-v4 refreshes aged results on mount/focus after 60 seconds, retains prior rows during refresh and preserves immediate navigation reuse. Each actual register refresh bypasses per-student document freshness to avoid reusing a cached empty result.
- 14 focused tests pass, including external-payment/aged-cache regression and unchanged immediate-navigation reuse. Isolated browser at 1280x1800 verifies a new authorized payment appears after returning to an aged empty register. Actual 8080 app requires sign-in; the user's live screen was not exercised. No grants, posting settings, payer selection or source financial records changed; not published.

## 2026-12-21 — Frozen payer name in receipt register and document
- Separate single queries confirm Layla9309's two collections and receipt snapshots: 1000.00 with payer جاسم محمد رشيدان, 100.00 with payer ام ليلي. Both have exact same-connection succeeded payment.create proofs and accounting_confirmed=true. GET-only phase2Documents plus supplement diagnostic returns both names unchanged. Diagnostic used the privileged client for read comparison only; production supplement remains caller-RLS-bound.
- The register omitted the payer column/search, and officialReceipt.payerName used only provider payer_name although the verified settlement had the chosen name. Shared receiptPayerName prioritizes the already-verified frozen settlement then explicit provider payer, never guardian/collector/current saved-payer choices. Register and account receipt list now show it; shared HTML preserves the settlement name for screen/print/PDF. Versioned caches discard older projections; financial records and payer selector untouched.
-31 focused tests pass. Isolated browser verifies both payer cells, exact payer-name search and the real receipt template name. Actual8080 application remains sign-in-only; user's signed-in screen not exercised. No new payment, provider write or publication.

## 2026-12-21 — Payer name in the alternate student receipt detail
- Confirmed remaining path: WafeqStudentInvoices «عرض سند وافق» renders otherView without any payer field, unlike the register/account document path corrected previously. Added the shared frozen payer projection to payment details only; credit-note details unchanged.
- Shared Rikaz receipt HTML now shows one explicit «اسم المسدد» inside the top payment-data panel, rather than a conditional lower settlement field. Missing names stay «غير مسجل» and never become the guardian or collector. No financial source or selection changes.
-31 focused tests pass including both payer names through the existing receipt-detail button. Python browser at1280x1800 exercises both real WafeqStudentInvoices buttons («عرض سند وافق» and «سند القبض بتصميم ركاز») for two isolated fixtures; confirms exact payer and single name label. Actual8080 application requires sign-in; user's signed-in/published screen remains unverified. No publication or payment writes.

## 2026-12-21 — Receipt statement-first settlement layout
- Moved the existing verified «بيانات المسدد والسداد» block below the fee-description table and before totals. Lightened the shared table header, row fills and dividers while preserving readable fee and amount typography.
- Shared Rikaz screen/print/PDF template only; Wafeq values, payer identity, exact settlement linkage, remaining-balance rules, authorization and print gates are unchanged. No data, financial provider or publication action.
- 31 focused receipt tests pass. Isolated real-template browser checks at1280x1800 and390x844 confirm description → settlement → amounts, exact synthetic payer/fee values, no mobile horizontal overflow and one-page A4 PDF; desktop/mobile screenshots inspected with no page/console errors. Real signed-in account not exercised.

## 2026-12-21 — Fix the actual receipt payer read boundary
- Rule: every receipt displays the payer frozen on that exact collection, never the current selection, guardian or collector. Reviewed CollectDialog save, the installed sf_get/sf_student_receipts/_sf_receipt_json functions, both authenticated phase-two document/detail handlers, shared supplement, register/search, account document cards, student document cards/details and shared screen/print/PDF HTML.
- Read-only evidence for student9309: two confirmed collections and succeeded same-connection payment.create operations; snapshots retain «ام ليلي» (100.00) and «جاسم محمد رشيدان» (1000.00). Both public tables have RLS enabled, no policies, and no authenticated SELECT grants. Previous direct client table reads therefore could not supply these names, despite successful administrative reads and mocked UI checks.
- Replaced private collection/receipt table SELECT with existing caller-bound sf_get and sf_student_receipts RPCs. Retained exact org/student/collection/payment/amount/succeeded-connection proof; private finance rows never use admin access. Existing public year/extra-fee reads remain caller-bound. No grants, policies, settings, settled rows or financial sends changed.
- Updated shared account/register cache versions and added payer to the student receipt card as well as its existing detail/template.36 focused tests pass, including unavailable private SELECT, both exact names, denied RPCs, wrong organization/student and absent operation proof. Python browser at1280x1800 consumes fixtures produced by the actual supplement using RPC-only access, and exercises both cards, detail buttons and Rikaz HTML previews.
- Actual8080 application remains sign-in-only; self-session issuance refused for this user-managed Auth provider. Real user/published receipt journey not exercised; isolated checks are not live acceptance. No publication.

## 2026-12-21 — Settlement beneath student details
- Moved the existing settlement block into the student column directly below student identity, as marked by the owner. Wafeq payment details stay alongside; fee description and totals follow.
- Lightened the fee table with horizontal separators, restrained headers and clearer amount alignment. Shared screen/print/PDF presentation only; no financial sources, payer values or permissions changed.
- Verification: 31 focused tests pass; isolated shared-template browser confirms same-column settlement beneath student, readable desktop/mobile layout without overflow and one-page A4 output. Build checks pass. Synthetic fixture only; actual signed-in receipt not exercised, no publication.

## 2026-12-21 — Student and guardian identity on Wafeq statements
- Added caller-authorized canonical student number and verified guardian name to both statement entry paths and shared print/PDF/Excel output. Preserves leading zeros and explicit unavailable/ambiguous guardian notices.
- Reuses existing receipt identity reader after Wafeq statement authorization; no privileged identity read, financial changes, provider writes or publication.
- Verification: 27 focused tests passed, including both actual statement components with source identity and a caller missing student number. Isolated shared-template browser confirms canonical 0009309 and guardian in screen/print while amounts remain unchanged; screenshots inspected. Build checks pass. Real signed-in user journey not exercised; no publication.

## 2026-12-21 — Project monitoring: payment applicability and false unsaved drafts
- Verified both cited paths in current source: every history row eagerly mounted a progress query; the workspace captured all child forms except marked filters. No operational data or provider state changed.
- Payment progress now reads only on explicit request, with scoped cache identity and one-minute freshness. Service projection returns neutral/no journey without a saved Wafeq identity or tracked invoice/payment operation: merely having a school connection does not enroll older payments. Genuine tracked missing originals, unknown results, reversals and confirmation facts remain distinct and unchanged. Caller sf_get authorization is retained; no automatic send or retry added.
- Supplier read-only search and simulation are marked non-editor interactions. Document-scope proposals own their dirty lifecycle: edits protect the draft, failed save preserves it, success/close/unmount clear it. Workspace capture excludes independently managed drafts; genuine mapping/policy forms remain guarded.
- Verification: 61 regression tests passed across9 files (32 directly focused tests) for source applicability, on-demand component reads, true blocked/error states, filter/draft capture and actual document proposal save/failure/close/unmount. Isolated Python/Chromium exercised current supplier search/simulation and document components plus current CollectionProgress: search/simulation navigate without a false draft, proposal save clears it, no eager progress requests, local payment neutral, tracked missing-original payment remains blocked.
- Browser fixture uses synthetic service responses only, no app or Wafeq writes. Actual signed-in journey unavailable: external user-managed Auth cannot mint a self session. Project monitoring claim/resolve tools require the Lovable editor and cannot update the two finding records from this run. No publication.

## 2026-12-21 — Platform-wide audit
- Broad read-only review of current build, available whole-platform tests, public desktop/mobile operation, signed-out guards, unsigned callbacks, dependency advisories and external database security/performance advisors. Detailed findings and evidence boundaries: docs/platform-audit-2026-12-21.md.
- Corrected one stale test-only DTO expectation: mobile request-code must expose challenge only, not a masked identity field. No runtime behavior, permissions, data, provider send or publication changed.
- Public8×2 viewport checks,13 signed-out protected destinations and4 unsigned integration refusals passed. Initial screenshot-induced caret-color hydration notices did not recur in4 fresh browser contexts; not reported as a confirmed app defect.
- External advisors report1646 security notices (1327 WARN,319 INFO) and774 performance notices (68 WARN,706 INFO). These are triage signals, not counts of exploitable defects. Deep scan cannot start outside the editor; user-managed Auth cannot issue a sandbox self session.
- Final rerun: 2784 passed, 0 failed, 8 skipped (opt-in external acceptance) in 349 files; build OK. Skipped cases are not counted as verified.

## 2026-12-21 — Audit items 4 and 5 (test backend only)
- Item 4: one caller-bound year source (src/lib/school-years.ts: available + year_allowed) and one selection registry (useSchoolYear) for workspace, Finance, home finance, transport picker, fee setup, year picker, multi-section assignment and timetable settings; a branch switch keeps the chosen academic name and shows «غير متاح» rather than another year. Student-account dialogs open on the page's year. No academic, dues or carry-forward row changed.
- Item 5: wf_operations_search (invoker facade → wf_checked_call → service-only _wf_operations_search) filters reference/status/school/date/type before count and paging; Excel reads every matching page under one time boundary, keeps amounts numeric and refuses partial results. Legacy wf_operations_list untouched. Applied to the test database only (migrations 20261221164203, 20261221164907).
- Evidence: 34 focused tests in 6 files incl. real SQL over 121 operations (match outside first 50, 50/50/21 paging, branch isolation, anonymous refusal); 15 live test-backend checks on an isolated two-branch group; browser 8/8 on that group; fixture retired. No financial document, provider call, WhatsApp sign-in or permission change; not published.
- Not verified: real owner/accountant session; browser search/export against real Wafeq operations; production promotion.

## 2026-12-21 — Audit items 6 and 8 (test backend only)
- Item 6: reviewed every Wafeq environment gate (server read approval, phase-two access, student/receipt/sync discovery, SQL _wf_read_check, _wf_p2_authorize, _wf_posting_guard, write-scope allowlist, disabled live option). All are deliberate and layered; none removed. Added src/lib/wafeq/environment.ts as the single backend+environment decision (test-demo / production-live / mixed / unknown); read approval, phase-two access and the three discovery handlers use it, and sync-status discovery now refuses outside the test deployment instead of querying Demo rows. Read-only data check: only Demo connections exist, no live row. Review and remaining owner decisions: docs/wafeq-production-readiness-2026-12-21.md. Not production-closed.
- Item 8: moved non-Route exports out of six route files (JoinShell, COURSE_STATUS_LABEL, HOUSING_KIND, insurance and performance labels/types, byCell) into src/components/events, src/components/hr and src/lib/schedule.ts; each route now exports only Route. eslint ignores .oj-cache.
- Evidence: focused Wafeq isolation/write-gate set 108/108 in 12 files; new environment policy 9 and schedule index 1; housing+insurance server journey 52/52; performance 38/39 (the one failure reads another run's notifications for a reused pooled test user, unrelated to the moved labels); browser 8/8 (both public join pages render, five protected pages return to sign-in, no page errors); build OK.
- Not verified: signed-in page journeys (user-managed Auth cannot issue a sandbox session); any live Wafeq connection. No SQL, grants, connection, financial document, provider call, WhatsApp sign-in change or publication.

## 2026-12-21 — Audit items 9 and 10 (test backend only)
- Item 9: ESLint ignores only cache/tool output, generated router and schema types and three manifest-listed vendor bundles; no rule disabled or downgraded (src/test/eslint-scope.test.ts 17/17). First attempt stopped after 5+ minutes while linting minified vendor bundles. Final full run: 1701 files, 76644 errors (72029 prettier, 4334 no-explicit-any, 226 no-unused-expressions, 26 prefer-const, 8 no-control-regex, 8 no-useless-escape, 6 rules-of-hooks, 3 no-constant-binary-expression, 2 no-unsafe-finally, 1 no-empty, 1 no-unsafe-function-type), 320 warnings, 0 fatal; exit code 1. Prettier is 98.8% of rule time (~176 s of 3m22s). Fixed the four recent explicit-any errors in scripts/audit-years-readonly-e2e.ts (now 0/0; transpiled runtime AST identical to the previous commit, script not re-run). Legacy violations untouched and not individually assessed.
- Item 10: docs/rikaz-scope-v8.md, hr-handoff.md, hr/execution-log.md, hr/p0-inventory.md, homework-package-brief.md and the audit report now state finance, HR and transport as approved scope (decisions of 4 and 24 Nov); tracking, driver app and new device integrations stay deferred. Wafeq: Demo link and tests have dated evidence; production read, financial sending, schema promotion and publication each need separate approval. No new requirement invented.
- HR performance notifications: installed hr_pf_publish/hr_pf_resolve read and unchanged. The old assertion read a reused pooled account's whole history by title; that query now returns 1000 of 3004 rows. The earlier 38/39 failure was not reproduced literally. Assertion now uses the employee's own RLS client, school, kind and the two review event keys; script refuses any backend other than the test one. Affected suite only: 39/39, twice.
- Six reorganized pages: browser 8/8 with awaited redirects (two public join states, five signed-out guards, no page errors); each route still exports only Route. Signed-in journeys not verified: user-managed Auth cannot issue a sandbox session.
- Not done: legacy lint cleanup, security/performance items, any production, Wafeq or publication change. Items 4/5 and unaffected Wafeq regressions not re-run. Report: docs/platform-audit-items-9-10-2026-12-21.md.

### 2026-12-22 — Sanad «اعرض ملخص الرسوم للمدرسة» fault (test only)
- Evidence: preview worker log shows the askSanad calls at 05:54, 06:38 and 06:39 UTC answered HTTP 200 with no AI Gateway request and no sanad_audit row, i.e. the handler threw before Gemini. A thrown server-function error is returned as HTTP 200 with a serialized error (reproduced locally), which the chat showed as «تعذر الوصول إلى سند». The only non-test session active in that window is the platform admin, who has no memberships row; askSanad (since 3f795665a) required an active membership and threw «لا توجد عضوية نشطة». Gemini, the session, timeouts and sf_dashboard were not at fault.
- Fix: src/lib/sanad-access.server.ts resolves entry through the existing is_org_owner (platform admin or org owner) plus active memberships of the selected org/branch; no grant, policy, RPC or model change. A refused scope returns a clear Arabic reply instead of throwing; a failed authority read is reported as such, never as allow/deny. The chat distinguishes an expired session (401) and a refusal (403) from a connection failure. school_finance_summary now returns the school and year names so the answer never guesses «العام الحالي». Fixed-code server logs added for authorization/RPC/model stages (no private text).
- Tests: vitest 42/42 (7 files, incl. 5 new entry and 5 new message cases); scripts/sanad-summary-read-e2e.ts 14/14 twice on a registered synthetic two-group fixture with real Gemini (summary equals sf_dashboard, foreign org/school/year refused, other account refused by _sf_guard, four other read tools, 0 collections, 0 Wafeq operations); browser 4/4 on the local app with a real session: the exact suggestion button → real Gemini → «قراءة ملخص الرسوم» completed with school «مدرسة قراءة سند» and year 2027/2028, foreign-group request shows the refusal text, no page errors. Fixture removed.
- Not verified: the platform admin's own signed-in screen (user-managed Auth issues no sandbox session; the hosted preview is behind Lovable sign-in), and totals on a real school — sf_dashboard excludes synthetic students by design, so the isolated fixture's totals are all 0.00; no fee was created to change that. No financial write, Wafeq send, permission change or publication.

### 2026-12-22 — Sanad screenshot `sanad_log_scope` (test only)
- Confirmed source: image-306 shows tool-level `sanad_log_scope`, not a Gemini transport failure. Dev-server logs show repeated `sanad_log` P0001. Installed private._sanad_log checked active memberships only, whereas askSanad correctly recognizes the existing is_org_owner platform/organization authority. A platform admin without memberships therefore completed the underlying read but lost its result when success auditing threw. This is a separate confirmed audit defect from the earlier entry fix; the prior platform-admin acceptance was incomplete.
- Forward test migration adds existing is_org_owner authority to the audit check, including schoolless group search; school must still exist, auth.uid must be present, and actual school/org/actor are retained. Existing membership behavior, RLS reads, academic-year checks, RPC grants, Gemini and financial gates are unchanged. No failed audit is swallowed to return a successful read.
- Real test-backend script: initial 23/23, including membership-free platform school/group audit, actor/org readback, foreign-account/anonymous/nonexistent-school refusal, real Gemini fee-summary matching sf_dashboard, four other reads, and zero sf_collections/wf_operations. Isolated existing summary is zero because source excludes synthetic students; this does not certify real-school financial totals. Focused tests: 25/25 in four files.
- Migration linter reported no new findings; 1725 findings predate this change and remain outside this approved direct-fault repair. Production, real user accounts, provider documents and WhatsApp untouched; no publication.
- Final acceptance: 24/24 after adding ordinary-member audit regression; 25/25 focused tests. Browser 4/4 on the real local app with a temporary platform-admin account having zero fixture memberships: selected school, exact summary request (2027/2028), student search, no page errors; both tools show Completed with Gemini unchanged. Screenshots /tmp/browser/sanad-audit/summary.png and search.png inspected. Temporary platform grant removed and fixtures purged/retired via TestRun (protected history retained rather than force-deleted); shared accounts released. The user’s own session and nonzero real-school totals remain unverified.

### 2026-12-22 — Sanad final-stage continuation (test only, incomplete)
- Fault check first: scripts/sanad-summary-read-e2e.ts 24/24 with real Gemini; the earlier entry and audit-scope faults stay fixed and no new blocking fault was reproduced.
- Added src/lib/sanad-workspace-read.server.ts (read only, caller RLS client, after sanadScope): school_teachers, teacher_schedule (active published timetable of the selected year), guidance_access (edu_guidance_me) and guidance_records (edu_find with the selected year's dates, 50 per page with the real total; only id/ref/person/status/date/title reach the model). No SQL, grant, policy, role or model change; no write tool added.
- Evidence: unit 48/48 in 7 files; real test-backend run 48/48 twice on a registered synthetic two-group fixture: populated case read equals the saved record, private note absent, native counselor gate for principal/vice/teacher/counselor/student_affairs/guardian/student/security, foreign school refused for each, deactivated counselor refused despite a forged owner label, real Gemini refused a teacher's privilege-injection request with no action or private record, 0 sf_collections and 0 wf_operations. Browser 8/8 on the local app (fee summary, search, greeting, guidance list, teacher timetable, 390px, no page errors); screenshots inspected. Fixtures removed/retired.
- Limits: one intermediate run stopped at 40 passes because Gemini did not complete the guidance read; the cause was not captured and two reruns passed. The teacher timetable was read on an empty timetable only. Accountant and owner-with-membership were not re-exercised here. Earlier write journeys (109/109, 20/20, 49/49) were not re-run.
- Not built: timetable editing, substitutes/duties/visits, conflict detection, guidance writes, student data edit (existing editor is a multi-table sequence, not one reusable service), reports/Excel/PDF export, transport, HR, invoices and statements through Sanad. Final stage is not complete; not production-ready; not published.

### 2026-12-22 — Sanad substitutes and guidance (test only, batch closed; final stage open)
- Six confirmed operations over unchanged native RPCs (assign_substitute, cancel_substitution, edu_save referral, edu_case_session_save, edu_case_session_record, edu_case_follow) through the existing sanad_academic_actions engine; three reads (substitute_needs, substitute_available, guidance_record). Four test-only migrations; no role, policy or source-procedure change.
- Evidence: 55/55 real execution with real Gemini for all six operations, 9/9 boundaries, 11/11 browser, 27/27 unit; 0 collections, 0 Wafeq operations; fixture removed. Details and limits: docs/sanad-services-2026-12-22.md.
- Confirmed fault fixed during the run: Gemini passed an appointment id to guidance_record; it is now resolved through the counselor-only agenda.
- Not done: base timetable edits, student data edit, exports, transport/HR/finance reads, group sessions, guidance programs. Not published.

### 2026-12-22 — C-Pay technical readiness (incomplete, no publication)
- Inspected existing generic custom gateway and signed webhook; test database has 0 configured gateways, no approved C-Pay merchant identity. No named C-Pay contract found. Public search returned multiple different C-Pay services; none assumed to be the user's provider.
- Stable documented VPS webhook host GET returns HTTPS 405 from Nginx; Lovable published webhook URL GET returns page HTML 200, not proof of an API. Existing Callback candidate returns VPS 503 and local 404. No synthetic production POST or provider request made.
- New existing-handler synthetic tests 16/16; affected config/isolated SQL/runtime suite 61/61 in 4 files, local HTTP 4/4. SQL confirms canonical once-only collection in local PGlite, not a real C-Pay payment. Latest platform build OK.
- Remaining: approved merchant name/email/phone, exact official provider specification, signature and Sandbox contract, Callback meaning, and separately approved isolated HTTPS deployment. No Callback semantics or provider credentials invented; no code/DB/permission/payment/Wafeq/WhatsApp or production change. Report: docs/cpay-technical-readiness-2026-12-22.md.

### 2026-12-22 — C-Pay Callback/Webhook preparation (test only, not externally ready)
- Reused the existing pg_* request and canonical _pg_confirm path; no parallel ledger or provider-specific protocol invented. createHosted now supplies a request/gateway-bound `/api/public/payments/callback` URL when the saved gateway has a return URL field.
- New public Callback GET validates the gateway/request/state UUIDs and saved request/gateway/return-key ownership, then returns 303 to `/app/family-finance` with no-store/no-referrer and no private data. It never reads browser success fields and never calls confirmation. Callback POST returns 405; signed server notifications remain only on the existing Webhook.
- Evidence: 76/76 in five payment test files, including 13 Callback handler checks, signed Webhook rejection/acceptance/duplicate coverage, isolated SQL amount/currency/transaction/once-only collection checks, and a mocked provider-creation check proving the exact callback body field. Local HTTP 4/4: malformed/unsaved Callback 400, Callback POST 405, Webhook without gateway 400. New-file ESLint clean; changed legacy files retain their pre-existing formatting findings. Latest build OK.
- Not externally ready: no C-Pay official signature/payload/Callback specification, no saved test gateway ID, and no approved publication. The app.kalmalki.com paths remain proposed registration paths, not verified C-Pay endpoints. No real payment, provider request, Wafeq document/send, DB/role/sign-in or production change.

### 2026-12-22 — Classera C-Pay official contract, isolated preparation only
- Read the full official https://docs.classera.com/en/C-Pay document; added separate local cpay-test GET Callback and POST Webhook, preserving generic gateway routes. Production host/runtime/backend refused.
- Raw-body incoming HMAC and TokenKey verification, signed outgoing refusal acknowledgment, strict fields, reference-table message types, independent keys. Hex profile stays disabled until explicitly confirmed because Signature length/examples conflict.
- Callback locates saved OrderId only under a configured test gateway with explicit OrderId field mapping, returns no private data and never asserts payment success. Inquiry sandbox-only transport verifies response GUID/OrderId/type/signature, tested with a synthetic transport only.
- Evidence: C-Pay 27/27; generic-route/config regression 49/49; total 76/76 in 4 files. Local HTTP 3/3; new-file ESLint clean; latest build OK.
- NOT complete: no configured provider keys/profile/gateway, no durable MerchantId/InvoiceNo/payment binding, no successful C-Pay collection or once-only acceptance test, no automatic recovery Inquiry. Nine retry requests are financially refused, not proof of successful payment deduplication. No production, publication, provider traffic, financial writes or Wafeq sends. Details: docs/cpay-technical-readiness-2026-12-22.md.

### 2026-12-22 — C-Pay durable binding and recovery (Sandbox, unpublished)
- Test-only migrations add service-only merchant-school/product binding, immutable request-invoice/order binding and GUID/body replay records. Explicit revoke closes inherited browser grants; live read confirms anon/authenticated cannot read orders or call internal confirmation. No real bindings/notifications inserted.
- Webhook authenticates before canonical _cpay_test_confirm; existing _pg_confirm/sf_collect unchanged. Callback resolves durable OrderId and never confirms. Authenticated Inquiry reuses pg_request_get, verifies provider response, binds the existing order and uses the same confirmer. Owner setup/readiness exposes no keys.
- New SQL 25/25, handler→SQL 6/6, cross-merchant identical invoice number 1/1, server-handler authority 10/10, changed prior cases 4/4; total 46/46. Original sf_collect is a limited local test double, not full financial/provider acceptance. No unaffected successful suites rerun. Current local HTTP refuses missing setup with 503; latest build and affected-file ESLint clean.
- Proposed only: https://cpay-test.kalmalki.com/api/public/payments/cpay-test/{callback,webhook}, separate test Worker/backend/credentials. No DNS, service publication, provider traffic, financial sending or production change. Remaining: hosting approval/access, Sandbox identities/keys, exact signature/GET canonicalization and documented enum conflicts. Details: docs/cpay-sandbox-deployment-2026-12-22.md.

### 2026-12-22 — C-Pay management section (Sandbox, unpublished)
- Added C-Pay to ready providers, a dedicated card (logo, status, environment, last test/payment/error) and a six-section management page (overview, connection & merchants, receiver URLs, payments, reconciliation, notifications & audit) in Arabic/English, URL-kept section (cp). Reuses pg_gateways + AES-GCM credentials + cpay_test_*; generic gateway cards hide it.
- Test backend migrations 20261222113404/113520/114517: merchant name/email/phone columns; service-only _cpay_test_config_save, _cpay_test_merchant_save_v2, _cpay_test_event, _cpay_workspace(+_read). First reader version was callable by signed-in users (linter) and had an ordering fault caught by the SQL test; both corrected before use.
- Connection test = documented GenerateToken (type 1→2, GUID-matched signed answer), closed until the four keys, a merchant and the owner-confirmed hex signature profile exist. Inquiry reuses the existing recovery/confirm path with stored keys. Webhook reads keys from the encrypted gateway when the receiver is bound to it.
- Evidence: SQL+server 32/32, UI 15/15 (card, six sections, save payload, refusals, test gating, copy/probe, filters, reconciliation, logs, English), affected regression in the same run; ESLint clean on new files; build OK. Live read-only: workspace read succeeds for a platform admin and refuses a stranger; browser roles have no execute/table privilege; 0 gateways, 0 enabled schools.
- cpay.kalmalki.com on 22 Dec 11:50 UTC: DNS resolves to 2.25.3.1; port 80 answers 404; HTTPS fails (no certificate/virtual host for this name). Both receiver URLs are therefore NOT published and not ready to send to C-Pay. Local routes: callback 400, webhook 503 (unconfigured), as designed.
- Not done/verified: signed-in visual check on desktop and phone (user-managed sign-in cannot issue a session here); real C-Pay traffic (no Sandbox keys); creating payment links from this page (they originate from the guardian payment flow after a school is enabled, which stays closed); production environment; refunds and C-Pay merchant APIs. No DNS, deployment, payment, Wafeq send or production change.


### 2026-12-24 — PR #31 readiness blocker closure (review only)
- Preserve b0ac003b and main 21e33a30; actual production remains 79369e00. No merge, deployment, original database/DNS change, external C-Pay start, provider send or financial connection.
- Resolve the original 17 dependency names and the additional audit findings; frozen graph audit returns zero advisories. App install uses reviewed Bun 1.5.0 with the existing 24-hour age guard. Keep the approved Dockerfile/Compose bytes, pass its existing BUN_IMAGE build argument through the reviewed coordinator; the separate bank package still compiles/imports with its pinned 1.3.11 tool.
- Full-checkout ESLint errors are zero (333 existing/nonblocking warnings). Fix unused conditionals, unsafe cleanup, hook naming, typed RPC/UI boundaries and invisible-control validators; no current rule disabled or new eslint-disable comment. Preserve the exact historical MCP-before fixture; its immutable hash check owns that historical evidence rather than formatting it. Current MCP code remains linted; no MCP permission change.
- TypeScript passes; 159 release/rollback guards and 17 affected tests pass. Initial complete regression: 3063 passed, two transport accessible-name failures diagnosed and fixed without weakening assertions; both now pass. Final complete exact-SHA GitHub checks/builds remain required.
- Actual network-none Storage API: 26 role/upload/read/signed-URL/revocation checks pass; create-only au-files/org-logos provisioner preserves the six existing buckets, refuses conflicts and never copies/removes objects. Three actual REST/SQL delivery callback tests pass with fresh synthetic secrets, replay/foreign isolation and unchanged old queues; five real-provider opt-ins remain unrun.
- Authorized Edge GET returns HTTP 200 and zero cloud functions. Preserve five existing VPS Edge units (global JWT true); current web code uses Node handlers and has no calls to those legacy units.
- Read-only reference comparison: academic catalogue semantics, actions, job catalogue and cleanup settings match; 16 cloud wired→tested badges are QA evidence, not production execution changes. Add the two missing BLOCKED event descriptions in new 20261223181000, no rules/queues changed. It is an idempotent audited no-op on current cloud rows, not a history repair.
- Prepare the missing minute scheduler INACTIVE in the existing deployment resource step, with target identity, a short metadata lock and exact preservation of existing jobs; never run it, alter the homework job or process historical queues. Actual offline create/repeat/wrong-target test passes. Worker URL/secret presence already verified on each independent backend; no secret copied.
- Coordinator receipt failures restore the prior executable and receipt; frozen configuration remains unchanged. Its reviewed 13-file upgrade is proposed only, not installed. Pending restore/catalog/build/final CI evidence is tracked in docs/release-readiness-closure-20261224.md.

## 2026-12-24 — Complete exported formatting coverage

- The final clean-checkout lint found 25 bridge files and five authentication/delivery source or test files whose reviewed formatting had not reached the branch. Exported the exact 30 corrections, preserved all existing local files first, verified their original hashes and unchanged parsed JavaScript/TypeScript structure, and reran full lint. No rule was disabled and no bridge service or device was updated. Evidence: docs/evidence/release-format-ast-20261224.json.
- Record hashes for every linted source file and compare them to the committed Git archive before pushing. CI also exports machine-readable unit and ESLint results for its exact SHA; reporting does not reuse a successful result from an incomplete delivered tree.

## 2026-12-24 — GitHub UID boundary for callback acceptance

- The exact-head CI passed all units and full lint, then exposed ownership preservation in the callback staging command under cap-drop ALL. Run the callback client as the host runner UID in a private writable tmpfs, keep the reviewed source read-only, use non-preserving copies and read-only dependency links, and retain both cap-drop ALL and no-new-privileges. No chmod of the checkout, added capability or original service change. Validate private fixture reads and report writes under UID 1001 before rerunning CI.


### 2026-12-25 · Integration delivery review on 1b8e40c2d

- Add the two VPS overlays in timestamp order, 20261225020000 (Wafeq live delivery scopes) and 20261225020100 (C-Pay checkout binding). No edits to the shared migration history. They do not activate posting or payment collection.
- Wafeq live branch and year mappings, explicit posting consent, grant/revision checks on read, queued dispatch, retry and recovery. Existing scheduled synchronization requires the authorized worker, a current read grant and the corresponding owner switches. No bulk replay of historical data.
- C-Pay v2 uses a scoped merchant profile, one checkout identifier, signed inquiry and a deduplicated notice with matching amount and identity before collection. The browser callback never establishes payment. The production receiver requires separate routing and readiness approval. Sandbox and production credentials remain separate.
- Evidence is isolated. Run the C-Pay contract/checkout and Wafeq tests and docs/qa/cpay-wafeq-live-isolated.sql in a disposable offline clone. No real provider, collection, posting, scheduler or public listener enabled by this review. Keep gates closed until the provider confirms the API and checkout origins, signed response format, identifiers and authentication, and the receiver passes its independent acceptance checks.

- 2026-12-26 · C-Pay in the Lovable sandbox now separates group credentials from school merchants. Both environments display the fixed registration links before onboarding. Test evidence in cpay-management.test.ts and cpay-workspace.test.tsx covers owner scope, synthetic signed authentication, school isolation, encrypted updates and copying without a merchant. No migration, activation or real credential required for the checks.

- 2026-12-26 · Local tenant isolation review based on 2db78c937. Added scoped payment routing, bank draft addresses, Wafeq approval checks, tenant-bound Maqsam encryption, API parameter checks, financial and school relations, and synthetic restoration and RLS coverage. The proposed migration is unshipped. Release remains blocked pending the full restored schema, Linux rollback, and deployment-specific checks. [Arabic review](qa/tenant-isolation-20261226.ar.md).

## 2026-12-26 — Isolated PostgreSQL verification
QA branch only. The tenant fixture from 429643fc3d73 runs with one, four and eight PostgreSQL sessions before and after the migration. No customer records, provider calls or deployments. Require a passing job and retained measurements for acceptance.
- Isolated QA only. Exercise WATI RPC isolation on the restored synthetic release using three distinct organizations. No runtime change.
- Isolated QA only. Rehearse restricted owner table grants and compare the SQL helper catalog on a disposable database. No runtime change.
- Isolated QA only. Verify the corrected Storage path against the matching pinned synthetic database. No runtime change.
