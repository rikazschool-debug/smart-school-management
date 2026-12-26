# Permission matrix (after package 4 — 2026-11-01)

## 2026-12-25 — Production integration setup and controlled reads

C-Pay setup requires the enabled section, owner and current organization, an active school or branch, an exact revision and the service-only merchant RPC. No grants on business tables. School enrollment and fund collection remain disabled. Live Wafeq grants bind a current owner, connection, version, external organization, fixed origin and allowlisted resource for at most 30 days. They do not authorize posting or callbacks. Production document and reference reads require both owner and sync access.

## 2026-12-24 — Integrations on the VPS

Integration management on the pinned VPS uses the existing C-Pay owner and enabled-section checks. The read projection omits checkout links, credential state and merchant contact fields. All setup, receiver probes, inquiry and payment actions retain the original test-only gates. The Wafeq technical view uses existing authorized local reads for connection status, monitor and audit only. No grants, policies or roles changed.

2026-12-22 (C-Pay official protocol and refunds): No user roles or general RLS policies changed. C-Pay configuration, testing and inquiry remain owner-only through session + is_org_owner + cpayTestEnvironment on every call. Test receiver tables/functions are service_role only with explicit REVOKE from anon/authenticated; the browser receives key-presence booleans, never keys or ciphertext. One product HMAC key signs and verifies; only status 10 may collect after signed Inquiry and exact merchant/order/invoice/school/student/amount/currency/transaction matching and replay prevention. Statuses 3/4/7/13/14 never record a payment. Refund states are reconciliation-only, preserve the original receipt, and create neither accounting entries nor refund execution. No school activation, sf_collect authority change, Wafeq sending or sign-in permission change.

2026-12-22 (C-Pay VPS hosting preparation): Review-only independent host configuration exposes the existing test Callback/Webhook only. No RLS/RPC grants, production config, authority or collection change. Actual server/IP and deployment approval remain outstanding.

2026-12-22 (Sanad academic writing, test only): No role defaults or existing student/attendance/course/promotion/transfer permissions changed. The caller owns each academic preview; only that actor may confirm it. The original canonical procedure validates preparation (rolled back) and confirmation, including live course assignment, daily-sheet writer/substitute, reviewed/approved exam stages, and placement authority. Explicit school/year, active registered synthetic sandbox, synthetic affected roster and absence of Wafeq connections are required. The private state/dispatcher helpers are not directly executable by authenticated callers. Scoped preview display resolves names only after canonical authorization; it never widens students RLS or exposes ignored selection IDs. New student intake still needs original guardian verification; general student edits have no Sanad write tool.

2026-12-21 (Sanad academic continuation, test only): The selected organization, school and explicit year bound tools on the server; role descriptions derive from live caller-readable memberships, never the request label. sanad_placements is read-only to authenticated callers (their own previews or organization-owner visibility); writes occur only through invoker facades/private guarded helpers. Preparation and confirmation require unchanged can_place_students + year_allowed/year_writable and an active registered synthetic sandbox. Confirmation calls student_place; no new default grant is introduced. The existing vice-principal placement permission remains deliberately intact. Another actor cannot execute the preview even if allowed to read it. Guidance reads only edu_guidance_stats, never private cases; student homework requires matching targets and selected year. Existing finance/WhatsApp/Wafeq authority unchanged.


2026-12-21 (Sanad agent tools, test DB): Sanad reads only through the signed-in caller's RLS client and the existing sf_* account/channel/payer functions; no service-role read path, new role default or permission grant was added. Exact Rikaz/C-Smart student-number matches take precedence over name search. sanad_actions and sanad_audit have no direct authenticated writes and select only the caller's own rows (plus org-owner audit visibility). Public sanad_collection_prepare/sanad_collection_execute facades are SECURITY INVOKER; private helpers recheck _sf_guard(collect), synthetic student, active synthetic test sandbox and absence of Wafeq connections. A non-synthetic student receives preview only. Confirmed synthetic collection reuses sf_collect or sf_transfer_submit, retains the canonical payer_name in the immutable payload, and returns the existing internal receipt; bank transfers retain accountant review. No Wafeq document or send authority changed.

2026-12-21 (receipt identity and excess credit, test DB): no role or grant changed. Guardian name/ID on receipts come only from the caller's own RLS read (verified, can_follow link); nothing is read with privileged access, and an unreadable or ambiguous guardian stays unavailable. New authenticated RPC sf_collection_credit_status requires the existing collect permission for that school and returns only ready/reason. sf_collect keeps its guards and accepts an excess only with an approved Wafeq credit policy (D10/D22); bank transfers still need accountant approval.

2026-12-21 (receipt layout correction): no roles, permissions, SQL, RPCs or posting authority changed. Current remaining issued-invoice balance derives only from the already authorized complete Wafeq document read; errors or hidden branch/payment scope show unavailable, never a local fallback. Both shared receipt paths use the same projection.

2026-12-20 continuation (test only): owner approved retaining existing vice-principal student placement unchanged. Daily-sheet administrative exception/correction uses the historic can_manage_school rule, independent of attendance.approve; do not infer that absence-approval denial blocks every daily-sheet action. A narrowly scoped test-only _la_read correction lets the active assigned daily-sheet taker/substitute read that same slot/date through details and mark policies; cancellation withdraws this added read path. Existing readers, writers and vice administrative authority remain unchanged.

2026-12-20 (student role reconciliation, test DB): attendance approval notices go only to holders of effective attendance.approve in that school (owner included, deny wins, one notice per person). A vice principal holding another role no longer inherits attendance/gate base rights from the vice role; the other role's own rights and explicit grants remain. Placement (people_family.place) stays independent of record edit and unchanged. Display labels only: وكيل المدرسة / وكيل شؤون الطلاب / الموجّه الطلابي.

2026-12-19 (Wafeq continuation): presentation-only school readiness and exact-source repair drafts reuse the existing caller-authorized catalog and mapping/channel/branch editors. Opening a target never saves, approves, assigns an account or changes a grant. Explicit missing/mismatched method/outlet IDs fail closed; restricted staff retain view-only messaging. No schema, RLS, role, server, worker, schedule or posting changes.

2026-12-19 (Wafeq experience redesign): no role, grant, policy, RPC or sending authority changed. Restricted staff see «يتطلب مدير النظام» instead of setup shortcuts; every existing action keeps its own server check and confirmation. Presentation only, preview only.

2026-12-18 (invoice fields): no permissions, policies or sending authority changed. Ordinary staging keeps existing connection authorization and per-student fenced reference GET; source year/calendar reads are exact school/year-scoped after that authorization. Shared preview maps only current SALES document/line definitions. After the owner changed the year definition to TEXT, a read-only actual preview maps the exact full source year2027/2028; incompatible NUMBER definitions remain blocked. No provider definition, existing document or sending-authority writes.

2026-12-17 (issued1000/receipt500 closure): service-only _wf_issued_invoice_repair is a fixed-operation exception for the already issued synthetic0002 invoice on approved Demo «اختبار». Existing owner/MOCK/test-scope gates, revision/fence/lease checks, one immutable field-PATCH audit and exact issued original/guardian field readback are required. No general grant, owner impersonation session, new invoice/collection, production or posting activation. The approved existing500 used the original scoped worker, not a new sending authority.

2026-12-17 (saved collection handoff): sf_collections has RLS enabled with no direct SELECT policy. Handoff and original-key recovery now read only through caller-bound sf_get; exact collection/student identity and sf_can collect (bank-only approve fallback) remain mandatory before privileged processing. No grants/policies/role changes or posting activation. Authenticated read-only transaction confirmed the existing500 is visible through sf_get but not direct SELECT.

2026-12-17 (search observer recovery): shared finance search reads now use one query lifecycle; same RLS-bound identity read and sf_search_index guard. No roles, policies, school access, synthetic visibility or financial writes changed.

2026-12-17 (exact finance student search): existing caller-bound students SELECT supplies Rikaz numbers and synthetic identity only where current RLS allows it. Exact synthetic matches open the existing sf_get account separately from sf_report totals; no policy, role, collection, posting, invoice or receipt authority changes.

2026-12-17 (Wafeq contact continuity): no role, membership, user grant, school link or financial-posting authority changed. Contact field setup and create/update remain inside the existing owner-approved demo connection and protected worker; each student claim is serialized and unknown/rejected writes stay stopped. Student-file sync status first reads the student through the caller's RLS-bound client, then returns only generic state/time; direct authenticated execution of the new definer helper was revoked and the linter confirmed no new finding. One synthetic base contact was created and read back, but expanded fields and same-contact update are not claimed as live acceptance. No invoice/payment write or production change.

2026-12-17 (student number allocation): no role, membership, or school permission changed. New `students.student_no` values are allocated by a database trigger; the registry is service-only, and existing four-digit C-Smart values are reserved without changing student records. Demo financial posting remains disabled. The contact worker was exercised with incomplete synthetic records and correctly sent no provider contact write; a complete synthetic record is still required for real Demo contact acceptance.

2026-12-17 (Wafeq interface redesign): no schema, RLS, role, membership or accounting authority changes. Configuration remains owner-only through existing sf_channels_setup/sf_method_save/sf_outlet_save. Unified setup does not send users or method_access. Separate permissions save only the existing outlet method_access facade; general finance grants remain read-only from sf_perm_status and editable only in the existing permission tree. Supplier create and local link remain separate confirmed actions. Isolated mock tests are not evidence of authorized live role acceptance.


2026-12-16 (Wafeq prepayment.step3 execution): no roles, grants, memberships, RLS, school links, financial-posting or tax-authority authority changed. The owner authorized only one10003 final invoice200+30 with a partial40+6 deduction on the demo test connection. Current eligibility/tax-bucket/duplicate proof preceded exactly one provider POST; readback verified inv_9csopWYpX3GZmt3bW73UYo, gross230, deduction46 and balance184. No step4/PATCH/payment/Aryam change or new caller/write authority; the readback fix requires exact deductions, official journal and balance equation.

2026-12-16 (Wafeq prepayment.step2 execution): no roles, grants, memberships, RLS, school links, financial-posting or tax-authority authority changed. The owner authorized only one10003 payment115 through existing account116, exclusively allocated to inv_Mzb6p2k3DjTmpvapHUboVs on the demo test connection. Complete duplicate/allocation absence preceded exactly one provider POST; readback verified pay_jTUEC5t2iyCxnzVBoWCpDc, its official journal, exclusive allocation and invoice PAID/balance0. No step3/step4, Aryam change or new caller/write authority.

2026-12-16 (Wafeq prepayment.step1 execution): no roles, grants, memberships, RLS, school links, financial-posting or tax-authority authority changed. The owner authorized only one10003 PREPAYMENT invoice100+15 on the existing demo test connection; exactly one provider POST created inv_Mzb6p2k3DjTmpvapHUboVs, followed by GET-only proof. No payment/final invoice/deduction or Aryam change occurred, and steps2–4 plus supplier steps still require independent approval. The readback fix accepts SENT for a requested FINALIZED invoice only with its official journal and exact requested-field match; it grants no new caller or write authority.

2026-12-16 (Wafeq prepayment contract): no roles, grants, memberships, RLS, school links, financial-posting or tax-authority authority changed. The narrow FINALIZED exception applies only to the official PREPAYMENT/final-deduction invoice contract; ordinary source journeys remain DRAFT-only. Every deduction now requires current official availability, fully paid issued identity and exact scope/bucket proof before any provider write, and external transport still requires its prior explicit authorization. Live execution was not approved or attempted; authorized UI roles remain documented but unverified.

2026-12-16 (Wafeq final sections11–15): no roles, grants, memberships, school links, payment permissions or general-posting authority changed. The operation readout retains existing owner/delegated-school checks and service-only internal helpers while projecting only allowlisted operational fields and fixed public error codes; request/source payloads and credentials are not returned. Student statements keep verified-contact and per-school read fences, fail incomplete on missing official reads and make no financial writes. Anonymous and unauthorized callers were refused in isolated SQL tests.

2026-12-16 (historical receipts): no roles, grants, RLS or financial writes changed. Historical student collections explicitly recheck existing year_allowed and use the same caller-bound sf_get; register displays receipts only when all frozen source years are readable. Own all-years filter is independent of workspace-year selection; current-year balances remain separate. Official print uses the already-authorized PDF only. Live-session acceptance remains unverified because session issuance for the user-managed backend was refused.

2026-12-16 (existing Wafeq payment repair): no new roles, account/service mappings, policies or general-posting authority. Read-only payment inspection uses authenticated owner + existing synthetic MOCK scope and rechecks the Al-Raa demo before every provider read; it never claims/resets/sends. Ordinary enabled-worker payments use actual collection/outlet/verified student contact and same-connection issued invoices. Bank transfer/matching safeguards remain. Fenced verified payment completion alone saves the receipt ID onto its original collection. Issued CUSTOMER_ADVANCE reads require exact student contact, journal, matching full amount and no private supplier/other-party allocations; family receives no invoice drafts.

2026-12-16 (Wafeq D18/source-date repair): no roles, grants, RLS, policies, mappings or provider documents changed. The existing owner/delegated per-student preview fence is unchanged; obligations without due dates now remain dateless and fail closed instead of inheriting current-date policy eligibility. Unmapped discounts and unqualified sources cannot enter isolated simulation, family draft access remains absent, and the temporary owner used for actual checks was deleted.

2026-12-16 (Wafeq actual extra-fee preview): no roles, grants, mappings, policies or RLS changed. Generic extra-fee previews reuse only the existing approved per-type account/tax/item mapping plus a live exact active-item GET under the same per-student owner/delegated preview fence; workbook courses retain separate owner-approved service links. A temporary platform-owner used for the real-screen check was deleted. Guardians still receive no draft access, financial sending stays disabled, and259 verified links/41 services remain unchanged.

2026-12-16 (Wafeq phase-two contact address): no new roles or grants. Existing owner-authenticated, test-connection and contacts.write fences still apply. Missing address no longer blocks customer identity matching or contact creation; address is omitted rather than invented, remains counted as missing, and remains an invoice-readiness requirement. No provider contacts/documents were created and no production authority was added.

2026-12-15 (latest closure continuation): authenticated server functions derive actor from session; service-only _wf_p2_sim_save/read authorize each student and separately owner-check supplier simulations. Private wf_phase2_simulations records are keyed by connection+organization+source+operation, retain student identity, and reject changed snapshots/revisions. Supplier registry links use owner-only _wf_p2_supplier_link with exact registered external reference, provider supplier proof and global-per-organization contact uniqueness. Ordinary/anonymous clients have no direct table/helper access. Invoice/credit/payment PDF endpoints recheck verified student, consent, historical branches and every payment allocation before/after bytes; no financial-posting or external-contact-write authority added.

2026-12-15 (contacts default): no server/RLS/role/consent changes. Workspace resolves only one verified demo default, retains explicit choices and blocks pending phase-two contact/service reads. Actual existing owner scope passes installed authority checks and reads260 students/50-page plus current field definitions; browser isolated transport is not authenticated acceptance. No automatic customer/link creation, financial authority or school/item changes.

2026-12-15 (actual fields/calendar): live owner-consented GET confirms both new cf_* definitions; no new field creation or authorization grant. Dual-reference mapping is identical immutable text. Calendar filtering retains original school/year ordinal, never enables provider term choices. Two deferred courses and two disabled legacy transport rows remain unusable. Agent authenticated save/read/PDF acceptance is unavailable, not bypassed;0 verified student links and0 approved service links. No financial sending, school-link write or production authority.

2026-12-15 (Items.xlsx refresh):64 exact IDs reconciled in Al-Raa demo only. Existing approved current branch IDs accepted by phase-two service validation without changing any school link. Owner-only configuration, per-student registration/collection/discount grants and read consent remain unchanged. No new helper grants, financial sending or production access. Mixed-tax/separate-account discount remains blocked pending accounting approval; missing custom fields/course/legacy rows do not authorize creation.

2026-12-15 (phase-two continuation): configure/service draft bindings are owner-only. Per-student service-only authority checks live organization/section/school; explicit people_family.edit permits reference save/match, student_finance.view plus registration/collect permits source preview, and student_finance.discount is independent. Guardians and student-self read only verified own-contact SENT invoices in authorized school branch; drafts/FINALIZED excluded conservatively. Consent/current contact/identity rechecked around every request/download; no helper execute or direct table writes for anonymous/authenticated, no real-send/posting grant. Old owner facades unchanged.

2026-12-15 (final-map phase two): owner/test-backend-only new server functions recheck connection/approval/org on each GET page and never expose secrets. wf_student_refs read is owner RLS, writes only service-only identity-checked _wf_phase2_ref_save; immutable reserved group-unique text number. Verified link RPC requires student identity and matching external/custom references; no anonymous/authenticated direct writes. Student invoice/document controls are manage-scoped, verified-contact fenced; guardian has no path to draft downloads. No write/posting grant or phase-one setting changed.

2026-12-15 (phase-one read refusal): confirmed the 11:24:59 refusal belongs to the new «test» connection with no saved read approval, not the established «اختبار» connection with a current approval. Owners must explicitly grant per-connection read consent; no role bypass or automatic approval added. Phase-one exposes existing consent controls beside the test and hides provider Webhook-management actions; all server/RPC gates and posting controls unchanged.

2026-12-15 (approved map phase one): configuration remains system-manager-only/test-backend-only. New authenticated server functions pass verified context.userId to service-only _wf_phase1_* SQL, which independently checks owner and connection scope; browser never supplies actor. Current organization, active exact reference and matching historical link required for branch saving; no general posting, delegated financial grants or provider-document writes added. Earlier direct facades have authenticated/anon execution revoked. Existing read approval and immutable organization fences remain unchanged.

2026-12-15 (terminal pre-send refusal): owner scope is checked before terminal evidence is read/audited. Existing service-only audit records the scoped refusal; fixed public code is displayed without private provider data. _wf_fin_claim terminal prohibition stays intact; no exception, permission change, record reset or new send introduced.

2026-12-15 (payment rejection diagnostics): no grants, mappings, account edits or dispatch authority changed. The owner-authenticated scoped runner records bounded status/code/field-name evidence using existing service-only audit after its current claim; no raw rejection text or credentials reach the browser. Current investigation is GET-only; the user has not approved a new send.

2026-12-15 (issued Wafeq readback repair): unchanged owner-authenticated claim/fence and service-only finalization finish; accepts actual SENT or FINALIZED only with original journal and exact identity/amounts. Current invoice recovery used explicit administrative GET-verified evidence with null audit actor, not impersonation or provider dispatch. No payment, production, general-posting or delegated authority added.

2026-12-15 (single Wafeq test operation): an authenticated server function passes the verified owner identity to a service-only scope check. Only invoice/payment operations for synthetic students in the active owner-authorized MOCK school scope are eligible; the named demo «اختبار» connection must be connected and general posting must remain false. Anonymous, unrelated and delegated callers receive no execution grant. Existing source/mapping/dependency/fence/readback checks remain authoritative; no real bank, other-school, queue-wide or production authority was added. Actual provider execution awaits an owner UI session.

2026-12-15 (isolated owner-authorized MOCK execution): private per-account execution defaults off and is activated only for the already linked Dahia girls test MOCK by explicit owner request. `_bank_fin_ready` requires current org-owner identity in this scope; accountant grants alone, anonymous callers, other identities, real accounts and still-closed legacy scopes cannot enter. Existing financial action checks and global readiness remain intact; no Wafeq posting or production authority is granted. Six exact-migration local permission tests pass; hosted projections are read-only service-authorized calls, not a new authenticated browser acceptance.

2026-12-15 (synthetic receipt point-in-time fix): no permissions, RLS policies, finance gate, role defaults, or external-posting authority changed. The new receipt helper is service-role-only; the guarded collection RPC uses its immediate point-in-time path only for records marked synthetic, while the existing deferred trigger preserves ordinary collection issuance. The approved target organization's existing synthetic-organization exclusion and disabled financial gate remain unchanged.

2026-12-15 (Wafeq school policy validation): policy approval retains the owner-only guard and requires an approved connection link for school-scoped saves. An existing policy cannot change school, category, or key. Global policies remain available as inherited configuration. No new grant or posting authority.

2026-12-14 (Wafeq phase 2 mapping/POS VAT, test only): general extra-fee, opening-receivable and POS purchase-tax choices reuse the existing owner-only mapping writer and audited references. The new settlement payload helper is service-only; no role default, direct grant, financial-posting authority or production access changed. Account/tax compatibility is enforced in the database, and unsupported input VAT fails closed. Rollback evidence 18/18 plus mapping UI units 3/3; no external send.

2026-12-14 (Wafeq final isolated tests): no grants/RLS/auth settings changed on the connected database. Disposable SQL tests verify owner-only approval/revocation/identity verification, null-safe revision/resource fences and service-only internal RPCs; their permission helpers are fixtures, not fresh hosted RLS acceptance. Existing connection and financial authority unchanged.

2026-12-14 (Wafeq mapping setup, test only): authorized viewers may read school/year-scoped source catalogs, but only the organization owner can save, approve, disable, re-enable or cancel mappings and edit/cancel school links. New privileged helpers are service-only behind authenticated server functions; the server rechecks source identity, school scope, account classification, payment enablement, tax type, overlaps and live ownership. Cancellation preserves audit/history and removes future snapshot eligibility; no role default, financial grant, posting authority or production access changed.

2026-12-14 (Wafeq connection lifecycle, test only): archive/delete are owner-only through authenticated server functions and service-only actor-checked RPCs. Read-only delegated users retain view but cannot manage; cross-organization callers are refused. Archived connections allow reads/audit only and reject settings, mappings, links, OAuth, sync, Webhook and new-operation writes. Permanent deletion requires zero operational/configuration references and preserves immutable audit; no financial grant, posting authority or role default changed.

2026-12-14 (OAuth Redirect URI display, test only): read-only presentation and clipboard copy of the current environment callback add no grant, policy, connection or financial authority change. The same shared URL builder supplies authorization and token exchange; external posting remains disabled.

2026-12-14 (OAuth callback, test only): no grants, policies or financial authority changed. Callback keeps browser-cookie plus single-use DB state, owner/revision/origin/read approval and token-generation fencing. Organization discovery follows encrypted storage, but selection without organization-specific approval remains pending. No external posting activation.

2026-12-10 (8.9 resumed, test only): VPS rejects any additional reachable login membership, including indirect/NOINHERIT roles, before SET LOCAL ROLE; missing verification fails closed. No database role, grant, financial permission or hosted service authority changed. MOCK refuses unsupported transport types in connection tests and sync; permanent refusal cannot commit. Synthetic UI secret persistence scanned in local/session storage, IndexedDB, Cache API and cookies. Actual LOGIN provisioning remains unverified.

Enforced in the database (RLS + SECURITY DEFINER RPCs). The UI only mirrors it.

2026-12-09 (phase-seven engineering closure, LOCAL ONLY): explicit bank credit/use/partial-return actions require their existing scoped financial grants before idempotent replay; return evidence is immutable, MOCK-only and consumed once, and no negative funding is allowed. `sf_reverse` now uses its independent `reverse` grant; `_sf_reverse_core` and `_sf_credit_move_core` remain service-only. Family reads retain guardian/student identity checks. Credit, return, compensation and evidence tables have RLS and no app grants; Wafeq-confirmed collections cannot reverse. Settlement and audit functions retain per-school/account authority and exclude retired organizations. Browser/client isolation guards activate only with an explicit loopback flag; normal app environment and connected grants are unchanged.

2026-12-09 (phase-seven final-completion continuation, LOCAL ONLY): private MOCK coverage has no public/anon/authenticated/service_role read or execution grant; only the isolated fixture operator can register independent source balances. Session-bound settlement approval/reopen require separate live bank_reconciliation grants; revoking only settlement_reopen refuses reopening while other rights remain. Full bank reversal and partial returns require financial_reverse; manual sf_reverse uses the independent student_finance.reverse grant; no broader accountant grant was invented. Previous-payment linking requires a bank method, reviewed independent matching evidence, exact previous matched amount, approved current review and an existing receipt. No connected database grant, migration, bank/Wafeq call or production activation occurred.

2026-12-09 (phase-seven navigation): central banking is an equal main integrations tab using the same existing /app/banking owner guard and a visible card shortcut. School reconciliation remains unchanged; no financial approval grant, role default, RPC or table privilege has changed.

2026-12-09 (phase-seven safety preflight): bank_match_action checks the current school/action authority before returning an idempotent result; unauthorized principal and guardian replay refusals plus authorized replay passed (closure 23/23). bank_match_manual also retains explicit current authority before replay. No financial approval authority or table grant was added; financial activation stays disabled pending full recovery evidence.

2026-12-09 (banking phase 06 closure, test only): /app/banking is presented as a child of owner-only «التكاملات وواجهات API» with breadcrumb/back navigation; school /app/bank-reconciliation remains unchanged. Principal matching rights still come only from explicit bank_reconciliation grants, including live revocation. Previous-payment links may be several independently evidenced collections for one bank transaction; they preserve sf_collect approval/rejection/receipt/allocation cycles and never create bank_collection_links. Internal matching helpers remain service-role-only with fixed search_path; authenticated bank_match_action/bank_match_run retain their server-side permission checks.

2026-12-09 (banking phase 05, test only): guardian claims are RPC-only and restricted to the caller's verified linked children, active organization/school and visible non-synthetic account. Payer accounts are encrypted/masked; private proof reads use guarded short-lived signed URLs. Staff claim view/review/info/reject/files are separate explicit bank_reconciliation grants with no role-default widening; internal notes never appear to guardians. Idempotency keys, revision checks and sealed append-only events prevent duplicate or retroactive mutation. Retired organizations vanish from guardian/staff claims, reconciliation, accounts and sync reporting while audit remains retained. No payment, collection, receipt, obligation, credit, matching or Wafeq authority was added. Evidence: bank-phase5-e2e 50/50 and browser 9/9.

2026-12-06 (transport address, test only): sf_transport.address is written by the existing guarded sf_transport_save and copied by checked continuation confirmation. Optional address edits retain capacity, school, accounting-settlement and audit checks; omitted address retains history. cr_transport_workspace and sf_get expose an existing accepted/confirmed request address only for the same student, school, year name and semester duration. No grants or role defaults changed; account display means the authorized student financial record and existing guardian view, not new student access to finance.

2026-12-06 (bus-roster selection/export): selected Excel/PDF/print takes only the existing authorized cr_transport_workspace rows, with shared export branding; no new query, grant, financial action or role change. Selection resets when the allocation ID sequence or active school/group changes. Cancellation policy is unchanged and is described from sf_transport_save and sf_get balances, not inferred from a missing roster row.

2026-12-06 (transport roster edits): edit/remove resolves the exact allocation through sf_get and requires its existing caps.transport before calling unchanged sf_transport_save for that semester only. Cancellation is deactivation, never deletion of financial history; confirmed accounting obligations retain their settlement guard. No grants, SQL changes or new fee writer.

2026-12-06 (transport request details): cr_reply_transport delegates verified-family/eligibility/deadline authority to cr_reply; school note/reject/approve uses existing _sf_ok transport, version checks and attributed cr_events. Annual approval delegates both terms atomically to the existing confirmation authority; legacy confirmation explicitly refuses rejected requests. Workspace buses/rosters read only existing finance view/transport schools. No new role grants; authenticated-definer notices are intentional checked RPC boundaries, private helper service-only.

2026-12-06 (school requests navigation): parent requests/preferences now share their own school menu, and transport intentions have a separate menu using existing cr_transport_list. Staff view is derived from the active non-family role; guardian self-service stays unchanged. Menu entries mirror admissions and student_finance view/transport permissions; no SQL, permission grants or confirmation authority changed. Independent principal, owner and guardian browser checks retain request/student identity and school isolation.

2026-12-07 (parent requests UI, test only): the child-continuation form is no longer exposed in guardian or staff parent-request views; no RPC, role or data permission changed.

2026-12-06 (child continuation, test only): cr_* tables deny direct authenticated access; intentionally callable SECURITY DEFINER RPCs check live membership, verified guardian linkage, source enrollment/grade/year, active organization/school, admission availability and Riyadh deadline. Campaign management uses existing admissions.decide; roster reads also require student-list scope. No guardian placement, acceptance or finance grants. Guardian transfer creation/cancellation is confined to their linked continuation reply, future accepted transfers only; receiving school retains can_place_students and explicit next-year section checks. Transport intent reserves no seat/fee; confirmation uses _sf_ok transport and unchanged sf_transport_save after actual current-year placement, approved price and capacity, with changed prices requiring guardian reconfirmation. Internal helpers are service-only. Existing authenticated-definer advisor warnings are intentional checked boundaries, not unchecked elevation.

2026-12-05 (electronic gateway receipts, test only): no read/write grant or role-default change. Confirmation-only metadata trigger freezes gateway name/transaction/confirmation/currency/obligation on collections; receipt insert copies it and logs electronic_receipt_issued once. New automatic snapshots omit actor/payer; manual/historical snapshots stay untouched. sf_get/sf_family/sf_student_receipts retain existing authority; sf_collection_lines adds safe metadata under the same _sf_guard. Independent school-A accountant cannot read school-B receipts; guardian cannot open an unlinked child through RPC or direct table read. Bank review unchanged; Wafeq remains unconfirmed.

2026-12-05 (custom payment gateway, test only): pg_list/pg_school_set check current organization ownership; pg_begin checks verified guardian linkage, actual obligation, remaining amount and the student's school default. pg_request_get permits the initiating still-linked guardian or group owner. pg_* tables explicitly deny direct public/anon/authenticated grants; secrets are AES-GCM encrypted and never returned. Service-only _pg_save/_pg_confirm retain caller/initiator audit identity; verified confirmation delegates to unchanged sf_collect as the configuring current owner, and existing receipt issuance remains atomic/idempotent. No guardian collect grant, bank-review change, Wafeq confirmation or production activation. Authenticated SECURITY DEFINER warnings are intentional checked RPC boundaries, verified by refusal tests; unrelated old findings stay deferred.

2026-12-05 (staff payment-request tracking): DisbList combines the existing authenticated `pc_disb_list(_mine=true)` own pool with `_mine=false` review pool, deduplicated by request ID. Procurement-view staff can track their own submissions even without review/approval rights. Own-only users still query only their own pool; detail, review, approval and export authority remain enforced by unchanged RPCs. No SQL, grants or role defaults changed.

2026-12-05 (internal student transfer, test only): `ad_transfers` and `ad_transfer_events` have no direct anonymous or signed-in table access. A user needs live `can_place_students` authority in the source school to create/cancel and see outgoing requests, and in the destination school to accept/reject and see incoming requests. The receiver alone chooses the offered destination grade/section; execution rechecks both schools, source enrollment, effective date and capacity atomically. Student ID, login and guardian links are preserved. Authenticated SECURITY DEFINER RPC execution is intentional and each function performs these server checks; no role defaults or memberships changed.

2026-12-05 (payment-request selection and branding, test only): bulk Excel/PDF/print reuses the same caller-authorized `pc_disb_list` rows and adds no record or export permission. Only selected visible IDs are exported. Report branding changes presentation only: group logo in group context, school logo in school context and for branch-request details. `org_set_logo` remains owner/platform-admin only and storage reads remain membership-scoped; no role defaults or data-access rules widened.

2026-12-04 (achievement documents in learning outcomes, test only): the new document view and exports consume only the existing authenticated sv_rec_list result; detail links re-enter sv_rec_get. Exported fields are title, school, teacher, status, version, author and updated time only, never comments or record data. No table grants, RPC changes, memberships or role defaults changed. Document scores are not imported into sv5 measurements.

2026-12-01 (closed-year financial setup, test only): sf_prices and sf_discounts setup writes now refuse closed school years even for org_owner, including old/new discount scopes, bulk writes, price due dates, and copy destinations. Closed-year copy sources stay readable. New internal guard/trigger helpers are service-role-only; existing authenticated setup RPC authority remains owner-only. Collection/receipt permissions are unchanged; live rolled-back owner repayment gives 1,000−400=600 with one internal receipt, and an isolated delegated accountant test verifies the same rule. No RLS widening, role changes, production updates or publishing.

2026-12-01 (stages/grades redesign, test project only): school_year_structure is invoker/RLS-bound and checks the exact school/year plus year_allowed. New school_year_stages has authenticated read only for school members with year access; no direct authenticated writes. school_year_structure_add intentionally uses authenticated SECURITY DEFINER execution as an owner-only, audited, atomic RPC, checking is_org_owner, school kind, open-year identity and stage membership before writes. Anon execution is revoked. Empty new-year allocations do not imply all grades; historical effective allocations and section links are preserved. Existing role defaults and memberships are unchanged.

2026-12-01 (partial year acceptance): workspace selection never grants authority. New workspace_day_allowed preserves existing attendance gates and hides denied closed-year dates; family_attendance additionally requires a live enrollment. Grade period/plan/book table reads add restrictive year access, with books deriving their year from period_id. homework_list_year keeps hw_staff and year_allowed checks before pagination/counts. Both new SECURITY DEFINER functions intentionally retain authenticated EXECUTE (boolean-only policy helper and guarded list RPC); anon EXECUTE is absent. Existing finance RPCs and balances remain unchanged and their closed-year coverage is still incomplete. No production or role-default changes.

2026-11-24 (integrated finance review only): Existing fin_* tables remain RPC-only, finance/family RPCs deny anonymous execution, and fin_pay_save checks organization ownership for branch bank/payment-link settings, not payment collection. Requested owner-only setup/overrides and school-scoped delegated collection are requirements, not newly implemented grants. No policy, role, membership or database changes; see .lovable/reviews/financial-system-review.md.

2026-11-19 (prompt-495): Both task pickers use the existing task-recipient pool and `admin_tasks.create` scope. The task-only search exposes employee number and job title for eligible people in the selected school, not contact or identity data. Academic stage and department labels honor existing explicit view denials; existing task write and participant rules are unchanged.

2026-11-19 (prompt-494): Organization documents and contractor forms still use the existing scoped `od_*` functions. The new category selectors do not change view, create, edit, archive, or file download permissions.

2026-11-17 (prompt-473): support_submit delegates all own/internal ticket authorization to existing support_create/support_open; contact fields validate in a trigger and commit atomically. support_list_details uses the existing scoped support_list and rechecks support_can_read. No new table grants, role defaults or memberships changed. SECURITY DEFINER execution for authenticated is intentional for these RPC-only tables, not unguarded access.

2026-11-17 (prompt-443): Followup sessions default internal and require explicit teacher_visible before teacher/participant reads. Teacher visit record RPC strips internal_notes and record events; privileged users retain originals. Plan owner selectors use sv3_pool/current caller, with server checks; existing historic responsible values may remain unchanged. New indicators aggregate caller-permitted recommendations only. Legacy DOC refused by trigger. Exact authenticated old file request replay after assignment end refused; cached downloaded bytes are outside the clarified expiry requirement. No role/membership edits.

2026-11-17 (prompt-442): Approved plan revisions are separate records with independent no-self approval; original approved status cannot be reopened. Principal/owner handover checks recipient live branch assignment/membership and retains visit author. Visit work uses handler identity+live exact assignment. Supervision Storage direct upload/read is denied; authenticated file server calls first authorize via session-scoped sv3_file_meta, validate/seal pending bytes, and recheck access before returning data; only seal is service-only. No role/member edits or production changes. Already-issued signed links/cached bytes were not retrospectively revoked.

2026-11-17 (prompt-441): No grants or database rules changed. Supervision work filters and plan/visit reports use caller-scoped RPC results only; visit report includes only returned recommendations/reflections/events, never file URLs or a privileged form read. Teacher comment after approved visit is now visible in the UI, matching the existing server rule; acknowledgment and approval remain separate. Ended supervisor direct detail remains refused.

2026-11-16 (targeting empty roster): No permissions changed. Exam roster remains scoped to the chosen authorized course's section/year and active enrollments through the browser RLS client. Search is disabled before course selection; no-selection, empty enrollment and no matches are distinguished.
Follow-up: homework creation uses the same scoped cache dimensions and explicit loading/error/no-selection/empty states; family lookups expose retrieval failure instead of pretending there is no linked student. Bubble scan is disabled until targets load successfully and are nonempty. Existing target, publication, join and history rules were read and left unchanged.

2026-11-16 (prompt-394): Tests alone use preliminary grading → reviewed revision → approved revision → explicit publication. Course teacher/verified org owner performs these actions; student submits own targeted electronic attempt, guardian never submits. Variants persist remapped keys; exam_get strips keys from base and every variant for non-teachers. Direct access to prior grade/correction/publish implementations is revoked, including correct_result's test path. Homework still shows final grading immediately. Existing grade RLS keeps unpublished test grades hidden from students/guardians. Hosted authenticated acceptance remains unverified; isolated tests do not establish full hosted RLS or guardian readback.

2026-11-15 (prompt-388): Navigation follows the requested functional order, retaining every previously authorised key including family, HR and platform workspaces. Profile and own employment are in the account menu. No role defaults, grants, RPCs, records or section switches changed; activity registration and reports remain in their existing permission-checked pages.

2026-11-15 (prompt-376): Ready stage/grade selection is now inside each existing create dialog, sourced from base + organization catalogs. Grade selection resolves an available stage in the current school. Central owner-only writing, existing manual editing, catalog validation and prior records remain unchanged.

2026-11-15 (prompt-375): User-supplied subject presets are stage/grade-filtered choices inside the existing academic subject creation form. Saving still uses the existing academic_subjects.edit capability and school-scoped subjects RLS; no additional write grants, automatic courses, teacher assignments, or persisted stage/grade associations.

2026-11-15 (security remediation): Shared academic_catalog references require platform-admin identity or a live, unsuspended membership in an active organization and (for branch memberships) an active school of that organization. Authentication alone grants no reads. Shared base entries intentionally contain no organization-specific or personal data; org_academic_catalog policies and all write rights remain unchanged.

2026-11-15 (completion review): Community sender name/role/branch are fixed by an insert trigger and read through co_sender_labels with live org access. Central catalog owner edits use org_academic_catalog guards; invalid grade/stage associations and duplicate custom entries are rejected. RecordForm initializes the section's transient stage from its joined grade and never persists that selector. Nonowners see available branch lists; central delete buttons are suppressed to retain historic links. Private previews use Storage downloads under RLS, no public URL or external Office viewer; exports in family requests mirror admissions export schools, independently of read/decide rights.

2026-11-15 (current package): Health calendar checks live nurse membership + matching active context via invoker RPC/RLS; no recurrence without year verification. Parent requests require a verified follow link and keep immutable school/org/student identity; admissions view/decide capabilities apply per school, acceptance never performs a downstream record action. Collaboration limits reads/sends/private files to owner/principal/vice/supervisor/teacher in the active org/context; author manages material, owner can delete, one reaction per user/material. Central academic lists have owner guards; sections have owner/own-school vice guards and validate available year/term/stage/grade. Synthetic tests cover parent scope; authenticated collaboration/academic acceptance remains unverified.

2026-11-15 (verification image): Versioned migration SQL is included in the isolated unit-test image so the existing admissions scope tests can read their fixture. No role, RLS policy, RPC permission, database setting or production runtime image changes.

2026-11-15 (prompt-370): Student bulk UI no longer exposes school/org login suspension commands; server rights remain unchanged. Family navigation and page gates mirror staff_view for the active school, not admissions titles or permissions. Edit, placement and account actions retain independent capabilities. General notifications and unread counts hide wa: inbox alerts without deleting them or changing WhatsApp access.

2026-11-15 (prompt-369): Students/guardians navigation is grouped under admissions without changing their route guards or record permissions. Student bulk commands retain independent tags_assign, owner-only accounts and can_place_students checks; placement invokes atomic student_place individually. ad_students now requires an accepted application linked to the same student, school and organization, while the academic student list remains unfiltered. No membership or record-writing grant was added.

2026-11-15 (proposed, not applied): Lovable ADMS parity uses the production contract's owner/HR attendance-settings RPC checks and service-only ingest/sync functions. RLS stays enabled on all nine new tables; new-table TRUNCATE/TRIGGER/REFERENCES/MAINTAIN grants to anon/authenticated are revoked to match the VPS boundary. Existing table privileges, global defaults, memberships and production permissions remain unchanged. The local test plan uses fresh keys and a synthetic QA institution only; attendance processing remains off. See docs/integrations/adms-lovable-parity-20261115.md and scripts/adms/cloud-parity-qa.mjs (19 isolated checks).

2026-11-12 (prompt-338): HR overview presentation reorganized into grouped navigation, desktop employee table/mobile list, and expandable file tools. No capability, role, scope, RPC or field-masking change; existing create/export/edit/print checks are retained.

| Capability | Org owner | Principal | Vice principal | Dept head | Supervisor | Student affairs | Teacher | Guardian / Student | Counselor / Nurse / Security | Platform admin |
|---|---|---|---|---|---|---|---|---|---|---|
| Users & roles page, invite, resend/revoke, activate/deactivate, change role | ✔ own org only (`invite_member`, `set_membership_active`, `change_member_role`) | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Request a login account for an academic record | approves (`decide_account_request`) | request (teacher/guardian/student) | request (as school manager) | ✘ | ✘ | request (guardian/student) | ✘ | ✘ | ✘ | ✘ |
| Create manual group | ✔ branch or across branches | ✔ own school only | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Add members to a manual group | ✔ | ✔ own school | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Automatic class groups / allowed private chats | unchanged | unchanged | unchanged | unchanged | unchanged | unchanged | unchanged | unchanged | unchanged | ✘ |
| Courses visible | all | school | school | **own department's courses only** (none without a department) | assigned teachers' | school | own (+ day substitute) | own section | ✘ | via admin context |
| Student records | all | school | school | ✘ | assigned teachers' students | school | own sections | self / own children | ✘ | via admin context |
| Publish circular | school / branches / org | own school | own school | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Receive administrative circulars | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ (targeted) | ✘ student never | ✔ |
| Subject group (course+section) | monitor | monitor | — | — | — | moderator if assigned | member if enrolled | ✘ | — | — |
| Add/remove manual group members | ✔ org | ✔ own school | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Publisher label | derived from scope: «إدارة المدرسة — <school>» / «إدارة المؤسسة — <org>»; free text ignored; stored on each version with `published_by` | | | | | | | | | |
| Cleanup health & alerts | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✔ read |

Protections: the last active owner cannot be deactivated or demoted; ownership changes are not possible through role change; roles never carry across organizations; invitations issued by a role that is no longer authorized are flagged `needs_review` and grant nothing until the owner re-issues them; each change is written to `access_audit` (before/after/reason). Open screens re-check the user's roles every 30 s and on focus; when they change, cached data and live subscriptions are dropped.

## 2026-11-16 — exam_paper_grade
- Course teacher (incl. verified owner via is_course_teacher) only; students/other teachers refused. Paper grades stay preliminary until review → approval → publication.

## Homework (package 5)
| Action | Course teacher | Principal / VP / Owner | Dept head (own dept) | Supervisor (assigned) | Student (target) | Guardian (verified) | Platform admin |
|---|---|---|---|---|---|---|---|
| Create / edit draft / publish / revise / extend / close / archive / cancel | yes | no | no | no | no | no | no |
| See drafts | yes | no | no | no | no | no | no |
| See published homework, submissions, grades | yes | read | read | read | own only | own child only | no automatic access |
| Student draft text/files | no | no | no | no | own | no | no |
| Submit / resubmit | no | no | no | no | yes (server checks time, attempts) | no | no |
| Record paper hand-in | yes | no | no | no | – | – | no |
| Grade («حفظ التصحيح وإظهار الدرجة») / return / edit grade (history logged) | yes, live assignment only | no (RPC and direct write rejected) | no | no | – | – | no |
| Kind (homework / test) | yes | read + filter | read | read | read | read | no |
| See grade | yes | yes (monitor) | yes | yes | immediately after teacher save | immediately after teacher save, own verified child | no |
| Reveal legacy saved-but-hidden grades (preview first; revealer + time recorded, original grader kept) | yes (per homework/student) | no | no | no | – | – | no |


## Attendance, exit and permission (package: attendance)
| Action | Owner | Principal | Vice principal / Student affairs | Security | Teacher | Counselor | Guardian | Student |
|---|---|---|---|---|---|---|---|---|
| Central policy (all branches) | yes | no | no | no | no | no | no | no |
| School policy | yes | only keys the owner allows | no | no | no | no | no | no |
| Issue / revoke / replace card | yes | yes | yes | no | no | no | no | no |
| Scan attendance | yes | yes | yes | yes | no | no | no | no |
| Manual attendance / resolve review | yes | yes | yes (approver roles in policy) | no | no | no | no | no |
| Request correction | yes | yes | yes | yes | no | no | no | no |
| Approve correction / permission | yes | yes | approver roles in policy | no | no | no | no | no |
| Add authorized pickup person | yes | yes | yes | no | no | no | request via school | no |
| Create pickup / permission request | no | no | no | no | no | no | own verified children (can_pickup) | no |
| Recipient arrived / handover / return | yes | yes | yes | yes | no | no | no | no |
| Mark preparing / ready | yes | yes | yes | yes | own section students | no | no | no |
| See permission reason | yes | yes | yes | no | no | yes (read) | own | no |
| Records / follow-up alerts | yes | yes | yes | today board only | no | read only | own children | self |
| Refresh absence list / escalate to vice principal | yes | yes | approver roles (escalate) / gate refresh | refresh only | no | no | no | no |
| One-time delegate in own request (create/change/cancel) | no | no | no | no | no | no | own request | no |
| Approve one-time delegate | yes | yes | approver roles in policy | no | no | no | no | no |
| See delegate phone / ID last 4 | yes | yes | approver roles | masked phone only; verifies ID last 4 | no | no | own request | no |
| Permission attachment | read | read | approver roles read | no | no | no | own (upload before decision) | no |
| Branch comparison | yes | no | no | no | no | no | no | no |

- الحضور (جولة الإغلاق): الأمن والمرشد والمعتمدون يرون اسم الطالب وشعبته في سجلات الحضور اليومية لمدرستهم فقط (att_day_rows) دون باقي ملف الطالب. وصول المستلم يتطلب تأكيد الموظف للهوية؛ 3 محاولات غير مطابقة توقف التفويض. سياسة الحضور لا تُقرأ مباشرة من المتصفح.
- الحسابات التلقائية (دور ثابت لكل سجل): الطالب وولي الأمر ينشئهما مدير الطلاب (مالك/مدير/وكيل/شؤون طلاب)، والمعلم ينشئه المالك/المدير. الطالب: رقم الهوية + كلمة مرور أولية تُعرض مرة واحدة ويلزم تغييرها قبل أي وصول. المعلم وولي الأمر: الجوال + رمز واتساب، ولا وصول قبل أول دخول. الحسابات الموجودة تُربط دون تغيير كلمة المرور أو الأدوار. ولي الأمر حساب واحد لكل أبنائه (مطابقة بالجوال/الهوية فقط). حالة الحساب يراها من ينشئه فقط.

## Grades & results (archived)
Since the homework/tests simplification, term gradebooks are a read-only administrative archive for principal / vice principal / org owner. All gb_* write actions (plans, periods, entry, review, approve, publish, reopen, exceptions, corrections) are revoked for every role. The table below describes the archived flow only.

| Capability | Principal / Vice | Dept head | Teacher | Supervisor | Org owner | Student / Guardian | Platform admin, counselor, nurse, security |
|---|---|---|---|---|---|---|---|
| Assessment plans & grading periods | create/approve/version/lock | read | read | read | read | — | — |
| Enter / import / link homework marks, family note | — | — | own live-assignment courses, open period, reopen or live exception only | — | — | — | — |
| Deadline exception (course or one student, reason, expiry ≤30 days, revoke) | yes (not on a locked period) | — | — | — | — | — | — |
| Review (accept / return with reason) | only if the subject's department has no active head (flagged) | own department only | — | — | — | — | — |
| Approve (bound to the reviewed version, blocked on homework source drift) + lock, publish preview/publish (incomplete needs confirmation, repeat = no-op), reopen one gradebook (reason) | yes | — | — | — | — | — | — |
| Correction request after lock | decide | — | request | — | — | — | — |
| Read gradebooks / reports | school | own department | own courses (live approved assignment only; ended assignments read nothing) | assigned teachers' courses | branch summary (no student marks edit) | none (no direct archive path since simplification) | none |

## School administration — duties, meetings, decisions, calendar (2026-11-02)
| Action | Principal | Vice principal | Dept head | Teacher / other staff | Org owner | Student / Guardian |
|---|---|---|---|---|---|---|
| Duty posts, weekly cap, exemptions | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Open/suggest/edit/publish weekly roster, substitute, cancel (reason) | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| See draft roster | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| See own published duties, acknowledge, document done/not done, request excuse/change | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ |
| Decide excuse/change requests | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| Organize meeting (create/edit/send/cancel/confirm minutes/add decisions) | ✔ (own school only) | ✘ (since 2026-11-03) | ✘ (since 2026-11-03) | ✘ | ✔ one branch or several branches of own org (host branch + room) | ✘ |
| Invitees allowed | active staff of own school | same | same | — | active staff of any branch in own org | never invited |
| Draft minutes | organizer or assigned writer | | | writer if assigned | ✘ | ✘ |
| Read normal meeting | ✔ | ✔ | own department | invited | ✘ | ✘ |
| Invitee whose branch membership is deactivated or suspended | ✘ (since 2026-11-24) | ✘ | ✘ | ✘ | ✘ | ✘ |
| Read restricted meeting / its minutes / files | only if organizer, writer or invited (no automatic access) | same | same | same | ✘ | ✘ |
| Decision executor | sees the linked task and decision text only; restricted meeting title masked | | | | | |
| Personal calendar | own items | own | own | own | own meetings | ✘ |
| Virtual room: start / mute / ask to unmute / remove & allow back / grant-revoke screen / end for all | organizer only | organizer only | organizer only | ✘ | organizer only | ✘ |
| Virtual room: join, raise hand, request screen share, share after permission, leave | invited (not removed, active account) | same | same | same | same | ✘ |
| Communication → «الاجتماعات» tab (virtual meetings from the same record) | ✔ own | ✔ own | ✔ own | ✔ own | ✔ own | tab hidden |
| Branch counts (duties this week, uncovered slots, upcoming meetings, open decisions) | — | — | — | — | ✔ counts only | ✘ |

Virtual meetings (2026-11-02): tokens are minted on the server only after adm_live_join re-checks invitation, active membership in scope and live state; renewals re-check. Removal, suspension, screen-permission revocation, host mute and end are enforced at Agora (kicking rules) through the service-role queue adm_meeting_revocations. Restricted meetings give owner/principal no automatic access.

## School timetable (2026-11-02)

| Capability | Org owner | Principal | Vice principal | Dept head | Supervisor | Student affairs | Teacher | Guardian / Student |
|---|---|---|---|---|---|---|---|---|
| Settings (periods, rooms, course requirements, loads, availability, substitute policy) | ✔ | ✔ | ✘ (since 2026-11-03) | ✘ | ✘ | ✘ (reads loads/availability) | ✘ (reads own) | ✘ |
| Create draft, edit slots, pin, generate, apply, validate, publish, revise | ✔ | ✔ | ✘ (since 2026-11-03) | ✘ | ✘ | ✘ | ✘ | ✘ |
| Generation runs / inputs (`tt_input`, `tt_gen_*`, `tt_validate`) | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Published timetable | school | school | vice scope only (departments + named teachers), whole or per teacher, print/Excel/PDF | department courses | assigned teachers | school | own lessons + cover («جدولي») | own section / each child |
| Substitutes (record absence, assign, cancel) | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | sees own cover | sees substitute name |


## Staff scope (2026-11-03, package-next item 1)

Vice principals and supervisors are scoped individually: same role ≠ same access. Server helpers: `is_school_principal` (platform admin / org owner / principal), `vice_teacher_ids()` (vice_scopes: departments → their teachers, plus named teachers), `supervised_teacher_ids()` (supervisor_teachers). Scope is re-evaluated on every request, so narrowing it removes access at once. Tests: scripts/scope-e2e.ts.

| Capability | Org owner | Principal | Vice principal | Supervisor | Student affairs | Security (gate) | Others |
|---|---|---|---|---|---|---|---|
| Set vice scope (departments/teachers) and supervisor teachers (`set_staff_scope`, audited) | ✔ | ✔ own school | ✘ | ✘ | ✘ | ✘ | ✘ |
| Academic setup writes (years, terms, stages, grades, sections, departments, subjects, courses, teachers, assignments, periods, rooms, loads, availability) | ✔ | ✔ | ✘ read only | ✘ | ✘ | ✘ | ✘ |
| Timetable setup/generate/edit/publish/revise | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| Published timetable view | school | school | scope teachers only | assigned teachers | school | ✘ | own (unchanged) |
| Daily substitutes (absence, assign, cancel) | ✔ | ✔ | ✔ unchanged | ✘ | ✘ | ✘ | ✘ |
| Card scan / camera / name check-in (`scan_attendance`, `checkin_student`, `att_search_students`) | ✘ | ✘ | ✘ | ✘ | ✘ | ✔ | ✘ |
| Manual attendance, records, pickups, returns | as before | as before | as before (kept) | ✘ | as before | as before | ✘ |
| Create task (`adm_create_task`, reassignment in `adm_task_update`) | ✘ | any school staff | scope teachers only | assigned teachers only | ✘ | ✘ | ✘ |
| Organize meeting | ✔ own org / branches | ✔ own school | ✘ | ✘ | ✘ | ✘ | ✘ (dept head too) |
| Manual groups / members | ✔ | ✔ own school | ✘ | ✘ | ✘ | ✘ | ✘ (subject groups automatic) |
| Users, roles, suspend/activate | ✔ only | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |

## People picker (2026-11-03, package-next item 2)
| Purpose | Who may list | Who appears |
|---|---|---|
| group | org owner (org/branches), principal (own school) | active staff of that scope (no students/guardians/inactive) |
| direct | eligible staff of the school | active staff of the school |
| task | principal, vice, supervisor | principal: all school staff; vice: scope teachers; supervisor: assigned teachers (never self) |
| duty | duty_rosters.edit or duty_setup.edit (defaults: principal+vice / principal; owner keeps counts only) | school staff; with a post, only its eligible roles |
| meeting | principal (own school), org owner (branches) | staff of the meeting scope, never the organizer or owner |
| decision | meeting organizers | staff of the chosen executing branch |
No phone/email returned; ids outside the pool resolve to nothing.


Staff name list (circular "specific people"): school-wide for eligible school staff; organization-wide for the org owner only (platform admins excluded). Teachers without a login never appear as chat members, invitees, task/duty assignees or circular recipients, but do appear in timetable loads and availability. Tests: scripts/closure-e2e.ts.

## Support tickets (phases 1–3)
| Role | Create | Sees | Manage (claim/status/priority/category/resolve/close) | Settings & categories |
|---|---|---|---|---|
| Student, guardian, teacher, staff | school tickets | own tickets (+ assigned) | — (assignee: status/resolve only) | — |
| Principal | school + platform | own + school tickets of own branch | own branch | — |
| Org owner | platform | own + all branch tickets | all branches | org |
| Platform admin | — | platform tickets only (never internal) | platform | platform |

Phase 2: assign → principal (own branch tickets, to any active staff of the org) and owner; assignee handles only that ticket, loses access when reassigned/transferred. Transfer between branches → owner only, reason required. Information request → manager or assignee; asked person sees only the question (inbox), never the ticket. Private note → visible to author + chosen recipient only; team note → managers + current assignee; requester sees neither. Escalation → owner only; platform sees only the new ticket text, never the internal ticket or its files.

Phase 3: targets/hours/alert person → org owner (org) or platform admin (platform); alert person must be active org staff. Reports and the overdue/assignee filters → owner (all branches), principal (own branch), platform admin (platform tickets); requesters never see overdue flags or alert steps.

Closure (2026-11-03): info requests may go to any active staff member of the organization in any branch (students/guardians only of the ticket's branch); the asked person still sees only the question and the asker gains nothing in the other branch. Support tables have no client privileges at all (RPC-only); categories/settings are read-only to signed-in members. The delay check and internal helpers are not callable by users.

### Support requirements match (closure)
| Requirement | Status | Evidence |
|---|---|---|
| Create ticket + attachment | done, tested | support-journey J1; support-e2e |
| Assign / change / revoke access of assignee (any person in the org) | done, tested | J2–J4; support2 #2, #7; support4 #8 |
| Cross-branch transfer, owner only | done, tested | J8; support2 #11–13 |
| Partial info request across branches, privacy kept | done, tested | J5–J7; support4 #6 |
| Private notes: author+recipient only, not inherited, not in notifications/search/export | done, tested | J3–J4, J7; support4 #7–8; export E3 |
| Team notes hidden from requester | done, tested | J7; support2 #5 |
| Escalation shares only chosen text; platform admin cannot open the school ticket | done, tested | J9–J10; support2 #14–16 |
| Resolve, rate, close, reopen | done, tested | J11–J12 |
| Direct links / direct requests refused | done, tested | J4, J8, J10; support4 #9–10 |
| Excel/PDF for lists and reports: complete, filtered, Arabic, scoped, all PDF pages | done, tested | support-export-journey E1–E12 (5-page PDF viewed) |
| Delay alerts from the real scheduled job, once, right recipients | done, tested | support4 --cron #2; #3–5 |
| Pause while waiting on requester, resume extends target | done, tested | support4 #1 |
| Re-armed alerts (priority change, reopen) from the real scheduled job | done, tested | support4 --cron #2, #5 |
| Phone width (390px) for all support roles | done, tested | support-phone-journey 6/6 |

### Support 7 — permission section «الدعم الفني والمساعدة» + followers (Nov 6 2026)
| Action (perm section `support`, branch/org scope) | Default holder | Notes |
|---|---|---|
| view (branch box: read tickets + public replies + files) | owner (all), principal (own branch) | read-only: no reply, attach, notes or changes |
| create directed ticket | owner, principal | branch must be in the holder's create scope |
| assign / reassign | owner, principal | to active org staff (cross-branch help); never students, guardians, suspended, other org |
| transfer between branches | owner only by default | grantable; followers outside the new branch are removed |
| status / priority / category / resolve / close | owner, principal | |
| follow (self) | owner, principal | grantable to any staff |
| manage followers | owner, principal | candidates = active staff of the ticket's branch only |
| export | owner, principal | lists export only rows of export-scoped branches |
| settings (targets, hours, categories) | owner only | grantable |
Followers: read ticket, status, public replies and attachments; get alerts on add/remove, replies, status, assignment and transfer; never reply, attach, change, read team/private notes, or export. Removal, membership suspension or a branch transfer cuts access at the next request. Explicit deny beats defaults.

## Section availability & flexible permissions
| Capability | Who |
|---|---|
| Enable/suspend a section per org | Platform admin only (reason required, logged) |
| Create/edit/archive custom roles, assign roles, grant/deny overrides | Org owner only; never on self; never students/guardians |
| See own effective permissions | Staff member (self) |
| Read staff permissions | Not platform admin |
| Suspended section | Grants nothing to anyone (owner included) until re-enabled |

## Procurement & custody (finance)
| Capability | Who |
|---|---|
| Add a custody | System manager, procurement «disburse» holder, or accountant template (org view+export), in scope; creation grants no payment/approval right |
| Record expenses | Custody holder or procurement «create» in scope; any active staff member may be the holder without procurement permission |
| Approve/reject custody or expense | «approve» in scope, within approval limit; never the requester/holder (owner included) |
| Review / return an expense | «review» or «approve» in scope; reviewers cannot approve |
| Disburse / confirm refunds | «disburse» in scope; never to self; custody/top-up proof optional, but a supplied file must belong to the same record; refund proof remains required |
| Confirm receipt of disbursed cash | The custody holder only |
| Request top-up / adjustment / transfer | Accountant/system manager in scope from inside the custody; never the holder |
| Submit settlement | Custody holder from inside the custody page; never decided by the requester |
| Approve requests | «approve» in scope within limit; transfer also needs the new holder to accept; after acceptance the new custody belongs to the new holder only — the previous holder keeps read access to the closed old custody but cannot open the new one |
| Disburse a top-up, receive returned cash | «disburse» in scope, proof required |
| Carry balance / close custody | «approve» in scope; close only when every reconciliation check passes |
| Reports + Excel/PDF export | «export» in scope (server re-checks scope on every export) |
| Invoice attachment | Optional at create/submit/review/approve (owner decision 2026-11-04) — no reason or exception approval; when added: only the invoice creator, while draft/returned, type/size per file policy; readable by branch approvers, not other orgs. Custody disbursement/refund proof stays mandatory |
| Invoice form versions (custom fields) | «settings» at org level; protected core fields; old invoices keep their version |
| Settings (VAT rate, rules, categories) | «settings» (owner by default); changes logged, old records keep their rate |
| Platform admin, students, guardians, other orgs | No access |
| Finance section suspended | Every procurement request refused, owner included |


## Schools & branches (2026-11-03)
- Add school, edit data, suspend/reactivate branch: organization owner only (platform admin too); principals no longer edit school records.
- Suspending a branch pauses access for its staff, students and guardians until reactivated; reason required; last active branch cannot be suspended.
- Linking staff to a school: owner invitation (invite_member) — the account links on sign-in with the matching confirmed email.

## Flexible school permissions (2026-11-03)
- Each person keeps exactly their role's rule. The org owner may add (role template, custom title or personal grant, branch or whole-org scope) or deny (deny wins) these actions: organize meetings, publish school circulars, create school groups, approve attendance, counselor follow-up, operate gate/pickup/calls, scan attendance cards.
- Owners cannot be restricted; students/guardians cannot receive grants; nobody edits their own permissions; suspended branches grant nothing; every change is logged with a reason.

## Transport & maintenance area (operations) — step M1
| Role (template) | maint_school | maint_bus |
|---|---|---|
| مدير مدرسة (base) | request, view (own branch) | view (own branch) |
| مسؤول صيانة مدارس | execute | — |
| مسؤول صيانة باصات | — | execute |
| مسؤول متابعة صيانة المدارس | follow, view | — |
| مسؤول متابعة صيانة الباصات | — | follow, view |
| مسؤول متابعة الصيانة | follow, view | follow, view |
| مسؤول حركة النقل بالمدرسة | — | request, view, fleet |
All scopes are per assigned branches; the platform switch «النقل المدرسي والصيانة» (operations) disables every action. Owner-only assignment, logged; no self-assignment; students/guardians excluded.
Request access: owner (all, no execution), requester, current assignee (lost on reassign), follow/view holders of the branch; executors of the branch see only unassigned requests to claim. Internal notes: assignee, follow-up, owner.

| Maintenance → purchase need | maintenance executor/follow-up: suggest items only · principal: create need (own branch) · owner: view amounts · others: no access |

| Platform overview | platform admin: platform-wide counts per section only (no org records) · everyone else: refused |

- Staff login creation/reset: org owner only (server + _staff_provision/_staff_reset owner check); staff cannot change own roles; students/guardians cannot receive staff roles.
- Custody holders: procurement officers and maintenance managers (school/bus templates carry own-scope procurement).
- Permission edits per employee: owner only via perm_apply (atomic); perm_preview is read-only (rolled back). Staff cannot edit their own permissions.

## Admissions (admissions.*)
| Action | Owner | Principal (base) | مسؤول القبول | موظف متابعة القبول |
|---|---|---|---|---|
| view (assigned) / view_branch | org | branch | branch | assigned only |
| create, edit | org | grant | branch | — |
| contact (log, notes, follow-up) | org | grant | branch | assigned |
| decide | org | branch | grant | grant |
| assign, transfer, export, link, students, settings | org | grant | grant | grant |
Pending-branch applications: owner or settings at org scope only. Platform can pause the section (data kept).

| الزيارات الصفية | المشرف: معلموه المسندون فقط · المدير/المالك: كل معلمي الفرع · الاعتماد/الإعادة بسبب: المدير/المالك · الوكيل ورئيس القسم والمعلم: لا وصول (المعلم لا يطّلع) |
| نظام التقييم الشامل | المالك: كل فروع مؤسسته + النماذج · المدير: فرعه + التقييم الشهري (مع الدرجة والنسبة وسجل 12 شهرًا للموظف) + ملف المعلم · المشرف: الزيارات لمعلميه فقط · ولي الأمر: معلمو أبنائه الحاليون فقط · مالك المنصة: بمنح صريح مسجل لكل مؤسسة · الموظف/المعلم/الوكيل: لا يرى تقييمه ولا تقييمات زملائه |


## نظام التقييم الشامل في شجرة الصلاحيات
| القسم الفرعي | الإجراءات | النطاقات | الأساس (دون منح) |
|---|---|---|---|
| الملخص والمؤشرات | عرض، تصدير | الفرع، المؤسسة | المدير لفرعه |
| تقييمات أولياء الأمور | عرض (مع ملف المعلم)، تصدير | الفرع، المؤسسة | المدير لفرعه |
| تقييمات أولياء الأمور عبر API | قراءة متوسط لكل مدرسة وعام فقط (5 تقييمات فأكثر، دون معلم) | مفتاح يمنحه مدير النظام صراحة | لا شيء دون منح |
| الزيارات الصفية | عرض، تنفيذ، اعتماد، تصحيح | المعلمون المسندون، الفرع، المؤسسة | المدير لفرعه؛ المشرف تنفيذ لمعلميه |
| التقييم الشهري | عرض، إجراء، اعتماد، تصحيح، تصدير | الفرع، المؤسسة | المدير لفرعه |
| النماذج والإعدادات | عرض، تحرير، نشر | المؤسسة | المالك وحده |

تحديد القسم يمنح العرض فقط. لا يُقيّم أحد نفسه ولا يرى تقييمه. ولي الأمر لمعلمي أبنائه الحاليين فقط (خارج الشجرة). المنع الصريح يغلب الأساس. التذكيرات لمن يملك «إجراء التقييم الشهري» فقط، بالأعداد.


## الموارد البشرية — ملفات الموظفين (الحزمة الأولى)
| الإجراء | النطاق | الأساس دون منح |
|---|---|---|
| عرض الملفات والتعيينات | الفرع، المؤسسة | المدير لفرعه؛ المالك للمؤسسة |
| البيانات الحساسة (الهوية، الجنسية، الميلاد) | الفرع، المؤسسة | المالك فقط |
| إضافة موظف وربطه بحساب أو سجل معلم | الفرع، المؤسسة | المالك فقط |
| تعديل الملف والتعيينات | الفرع، المؤسسة | المالك فقط |
| التصدير | الفرع، المؤسسة | المالك فقط |

الموظف يرى ملفه كاملًا ولا يعدّله. المدير المباشر يرى الاسم والرقم والوظيفة والحالة لفريقه فقط. الطالب وولي الأمر: لا وصول. إنهاء الخدمة لا يغيّر الحساب؛ يُبلَّغ المالك.

## HR contracts (hr_contracts) — 2026-11-04
| Action | Who | Notes |
|---|---|---|
| view | granted (branch/org), owner | no amounts unless comp_view |
| draft | granted, owner | never own contract |
| approve (issue/withdraw/cancel/terminate/paper ack, templates at org scope) | granted, owner | not the drafter/last editor (owner exempt), not the employee |
| comp_view / comp_edit | granted, owner | stripped server-side otherwise |
| export | granted, owner | pay column only for comp_view rows |
| employee | own contract only: read issued versions with own pay, accept/reject with reason | |
| principal / direct manager / student / guardian | nothing by default | |
| expiry alerts | draft or approve holders of the branch (or org), owner; employee only if setting on | org-set days (unreviewed suggestion 60/30/7) + expired, once per stage; no amounts |
| issue | never the drafter/last editor (owner included), never own contract | waiting-for-approver shown if none |

## HR documents (hr_documents) — 2026-11-05
| Action | Who | Notes |
|---|---|---|
| view / export | granted (branch via current assignment, or org), owner | confidential types need `sensitive` |
| upload | granted, owner; employee for own docs when type allows | never for a colleague |
| review | granted, owner | never the uploader of that version, never the employee |
| download | granted, owner; employee for own | through hr_doc_file + storage RLS, logged |
| settings (types/requirements) | granted at org scope, owner | |
| contract alert settings | `hr_contracts.settings` at org scope, owner | approve alone does not allow |

## HR letters (hr_letters) — 2026-11-05
| Action | Who (default) | Notes |
|---|---|---|
| view | org owner; granted users (branch/org) | register list never contains letter text |
| create | granted | request a letter for an employee in scope (not for self) |
| review | granted | never own request, never as the employee; pay letters also need comp |
| issue | granted | never own letter; after approval when the type needs review; pay letters need comp |
| comp | granted | pay variable in templates, preview values, reading pay letter text |
| templates | org scope only | create/edit templates (versioned); pay templates also need comp |
| export | granted | register export (no text) |
| employee | own file | request requestable types, edit/resubmit returned, withdraw before issue, read/print own letters incl. pay |

## HR leave (hr_leave) — 2026-11-05
| Action | Who (default) | Notes |
|---|---|---|
| employee | own active file | request (live day count), edit/resubmit while with manager or returned, cancel before decision or before start, extend/shorten approved leave (new request through the same chain), read own balances + ledger |
| direct manager | manager_id of the employee's current assignment | first decision (approve → HR, return/reject need reason); sees «طلبات فريقي» only; no balances/settings |
| view | org owner; granted (branch/org) | request register + balances report in scope |
| approve | granted | final HR approval, cancel approved leave, record early return; never own leave; not the same person who approved as manager |
| balances | granted | annual grant (once per employee/type/year), adjustments with reason (idempotent key, never below zero); never own balance |
| settings | org scope only, owner | work days, types, dated policy versions (school overrides org); no default values |
| export | granted | register / balances Excel+PDF |
| vice / principal | school membership | notified to assign cover for approved teacher leave; cover itself stays in substitutions (assign_substitute) |

## HR attendance (hr_attendance)
- view: day board/report/employee days in scope · record: manual/import punches (not own) · correct: apply/reject correction requests (not own) · settings (org): shifts, assignments, holidays, devices, mobile switch · close: close/reopen day per school · export.
- Employee: own days/punches/corrections only; direct manager: team day summary (status/times) only.

## HR money & payroll (2026-11-05)
| Section | Action | Who | Notes |
|---|---|---|---|
| hr_money | view / draft / approve / items / export | owner + granted (branch/org) | approver ≠ drafter/requester/employee |
| hr_reports | print | owner + granted (branch/org) | printing a report needs view of its module + print; export needs the module export; both logged |
| hr_payroll | view / prepare / finance_review / approve / post / pay / export | owner + granted (org only) | preparer, reviewer, approver must be different people; post/pay need finance link + reference |
| Payroll policies & finance link | — | owner only | finance link, legacy unpaid-leave fields, partial-month exception switch |
| Dated pay policies (hr_payroll `policies`) | GOSI / end of service / overtime / proration / unpaid leave | owner + granted (org) | versioned, append-only; refused for approved or under-review months |
| hr_recruit | view / manage / approve / sensitive / convert / export | owner + granted (branch/org), only while the owner switch is on | vacancy & offer approver ≠ creator; ID/contact only with sensitive |
| HR extensions | recruit / performance / insurance / housing switches | owner only | unbuilt extensions cannot be switched on |
| Self («سلفي وعهدي وقسائمي») | own advances, installments, custodies, published payslips | the employee only | |

| hr_assets | view / manage / export | owner + granted (branch/org) | employee sees and acknowledges own items only; loss/damage has no automatic money effect |
| School site for mobile punch | location, radius, accuracy limit | owner + hr_attendance `settings` | |
| Principal and HR | — | no default access since 2026-11-05 | own file via «ملفي الوظيفي»; HR screens only by explicit grant |

| Personal HR file access (self_access) | HR with hr_employees.edit in scope (or owner) links + activates/suspends; the employee/principal cannot change own access; linked-but-inactive sees nothing of own file |
| HR address (full) | hr_employees.sensitive (+ edit to change); view = city only; employee reads own |
| HR hourly permission | employee requests; direct manager then hr_leave.approve decide; hr_leave.view lists |
| HR opening balances | leave: hr_leave.balances prepares/approves; advances: hr_money.draft prepares, hr_money.approve approves; preparer ≠ approver |
| Hub notices | notices.view (history), notices.draft (drafts/preview), notices.send — per branch/org; owner always |
| Hub meetings | hub_meetings.* in the tree; meetings themselves still enforced by meetings.organize + organizer/invitee rules |

| hub_meetings.create / start / attend | org owner; principal (organize via meetings.organize); others only if granted (branch or org scope) | server: _adm_can_organize, _adm_live_role, adm_meeting_attendance |

## school_map (الخريطة المدرسية)
- عرض/إضافة/تعديل المباني والغرف بصلاحيات org_docs نفسها لكل فرع (view/create/edit)؛ المالك دائمًا. المسؤول المخوَّل يُختار من منسوبي الفرع النشطين فقط.

## org_docs (الوثائق والعقود)
- مالك المجموعة: كل الإجراءات. غيره: يُمنح عرض/إضافة/تعديل/تنزيل لكل مدرسة أو للمجموعة من شجرة الصلاحيات؛ الوثائق على مستوى المجموعة تتطلب الحق على كل الفروع.

## guardian_visits (زيارات أولياء الأمور)
| الإجراء | الأساس | ملاحظات |
|---|---|---|
| view | المدير، الوكيل، مالك المجموعة | كل زيارات المدرسة مع السبب والتفاصيل والسجل |
| manage | المدير، الوكيل، مالك المجموعة | استدعاء، تأكيد/رفض/اقتراح بديل/إلغاء، تحديد المسؤول، ملاحظة داخلية |
| settings | المدير، الوكيل، مالك المجموعة | أيام الزيارة ووقت البداية والنهاية ومدة الخانة (10–120 دقيقة) وأيام الإغلاق لكل مدرسة؛ لا حد ثابت للنهاية |
| reception | الأمن والاستقبال (+ من يملك manage) | زيارات اليوم المؤكدة فقط، دون السبب أو التفاصيل؛ وصول/مغادرة/لم يحضر |
- ولي الأمر: زيارات أبنائه الموثّقين فقط (طلب، تأكيد، اعتذار، طلب تغيير، إلغاء)، دون الملاحظات الداخلية.
- المسؤول المستقبِل: يرى الزيارة المسندة إليه وتقويمه ويكتب ملاحظة داخلية.
- قابلة للمنح/السحب لكل فرع عبر شجرة الصلاحيات.
- مالك المجموعة: كل مدارس مجموعته؛ المدير والوكيل والاستقبال: مدرستهم فقط وما يُمنح صراحةً.
- الطلب المعلّق الذي مضى موعده يصبح «انقضى الموعد» ويُحفظ في السجل؛ لا يمكن تأكيد موعد مضى.
- التحديث الفوري: إشعار تغيير بلا بيانات شخصية (gv_signals) يصل فقط لطرفي الزيارة ومن يملك صلاحية في مدرستها، ثم تُجلب البيانات عبر الدوال المحمية.

## Sign-in by ID/iqama
- Staff, teachers, guardians: ID → code to the school-record mobile (WhatsApp); refused generically when the record is missing, has no mobile, or has conflicting accounts/mobiles.
- Students: ID + C-Smart number of the same student record, matched exactly as stored (Arabic digits/spaces normalised; letter case NOT ignored — a case-only difference is refused as a conflict until C-Smart specs are known); no code/PIN; 5 wrong tries lock 15 min. Student sees only own data (existing RLS).
- Signing in never grants HR self-services; those still need manual HR activation.

## Family overview & payment methods (Nov 7 2026)
| Capability | Guardian | Student | Owner | Principal / staff |
|---|---|---|---|---|
| List own linked children (all schools) | yes (unverified link: name hidden) | — | — | — |
| Child overview (timetable, classroom, homework, visits) | verified + can_follow only | own record only (no visits) | — | — |
| Child financial data | read (own verified children) | never | — | — |
| Branch bank accounts / payment links | read via child's school | never | edit (logged) | no |

## Section rooms (Nov 7 2026)
| Capability | Teacher | Student | Guardian | Principal / staff_view |
|---|---|---|---|---|
| Open section room | if assigned (live) to ≥1 subject there; sees only own subjects | own active section | children's sections (via child card) | all rooms in school |
| Post in a subject | own live assignment only | no | no | no (moderate via existing rules) |
| Run regroup | no | no | no | principal of that school only |

## Login IDs (people_identity)
| Capability | Owner | Principal | Others (vice, HR staff, …) |
|---|---|---|---|
| View teacher IDs + sign-in readiness | ✓ | ✓ (base) | only by grant in the permission tree |
| Add/change/approve teacher IDs (screen, import, direct write) | ✓ | ✓ (base) | only by `edit` grant |
| HR non-teacher readiness list | HR view scope | HR view scope | HR view scope; ID shown with HR sensitive or `people_identity.view` |
A deny override removes even the base rule. Tests: scripts/identity-e2e.ts, identity-journey.py.

## حضور الحصة (lesson attendance)
- الرصد والاعتماد والتعديل بسبب: معلم الحصة المسند أو البديل في يومه فقط.
- عرض حصص اليوم: المالك، المدير، الوكيل، شؤون الطلاب.
- ولي الأمر/الطالب: سجلات الابن/الطالب نفسه فقط.

## الدعم — ساعات العمل والإجازات
- إضافة/حذف الساعات الخاصة والإجازات: مالك المؤسسة أو من يملك صلاحية إعدادات الدعم.
- إيقاف المهلة (طلب معلومات): معالج التذكرة، بسبب إلزامي يراه مقدم الطلب.
- مجموعات الشعب: الطالب وولي الأمر يريان رسائل نظرائهم باسم «طالب»/«ولي أمر» فقط ولا يريان قائمتهم؛ المعلم المكلف والمدير والكادر المخول في المدرسة يرون الهوية الحقيقية (B6).

## الفعاليات (الرحلات، الفعاليات العامة، الدورات)
- مالك المجموعة: كل الإجراءات في كل مدارسه، مع فلتر المدرسة.
- مدير المدرسة: كل الإجراءات في مدرسته (إنشاء، تعديل، نشر، رابط التسجيل، النماذج، المراجعة، القبول والرفض، الحضور، التصدير، التفويض).
- الوكيل: عرض وتسجيل حضور فقط افتراضيًا؛ لا يرى موافقات الرحلات والبيانات الصحية.
- أي موظف: بمنح من شجرة الصلاحيات (الفعاليات — الرحلات / العامة / الدورات) أو بتفويض لدورة واحدة (إدارة، طلبات، قرار، حضور)؛ السحب فوري.
- ولي الأمر: يرى الرحلات والفعاليات الموجهة لأبنائه، ويوافق أو يرفض لكل ابن قبل آخر موعد، ويسجّل أبناءه في الدورات الداخلية.
- الطالب: يرى فعالياته ويسجل في الدورات الداخلية لنفسه.
- المتقدم الخارجي: رابط عام بلا حساب + رابط متابعة خاص بطلبه فقط.

### Events attachments (2026-11-08)
- Add/remove event attachments: holders of the event's edit permission (incl. delegated course staff with edit).
- Open event attachments: event viewers; targeted families of a published trip/event; families in the org for published internal courses; applicants.
- Open application files: course reviewers (apps/files), the applicant, the student's verified guardian. Public applicants only through their tracking link (server-signed 60s link).

### الفعاليات — إعدادات النماذج (evt_forms)
| الإجراء | مالك المجموعة | مدير المدرسة | بمنح صريح |
|---|---|---|---|
| عرض | ✓ | ✓ (عرض فقط) | view |
| تعديل نماذج المجموعة (مسودة) | ✓ | — | edit بنطاق المؤسسة |
| نشر نماذج المجموعة | ✓ | — | publish بنطاق المؤسسة |
| تخصيص نموذج للمدرسة | ✓ | — | customize بنطاق الفرع |

## إدارة الأشخاص (قسم الصلاحيات `people`) — 2026-11-08
| الإجراء | المالك | مدير المدرسة | غيرهم |
|---|---|---|---|
| فتح البطاقة الجانبية | كل الفروع | مدرسته فقط | بتفويض صريح |
| عرض/إضافة ملاحظات داخلية | كل الفروع | مدرسته فقط، لا عن نفسه | بتفويض صريح |
| تعديل ملاحظات الآخرين | نعم | لا | بتفويض صريح |
| قاموس الوسوم | نعم | لا | تفويض بنطاق المجموعة |
| تعيين الوسوم / الإجراءات الجماعية / تصدير المحددين | نعم | مدرسته فقط | بتفويض صريح |
| تعليق/إعادة الوصول لهذه المدرسة (هذه الصفة فقط) جماعيًا | نعم | لا | لا |
| إيقاف/إعادة الدخول على مستوى المؤسسة (كل الفروع والصفات؛ الإعادة تفتح ما أوقفه هذا الإجراء فقط) | نعم (لا يشمل مالكي المجموعة ولا حسابه) | لا | لا |
نافذة التأكيد تعرض الأثر من الخادم (pp_access_preview) والسبب إلزامي؛ السجل الدراسي/الوظيفي لا يتغير. الموقوف كليًا يرى «وصولك موقوف حاليًا».
الطالب وولي الأمر والمعلم: لا شيء. التصنيف الوظيفي لا يمنح أي صلاحية.

## HR add employee with login — 2026-11-08
- Org owner: may give any staff login role (principal…security) when adding an employee.
- HR with create permission on a school: only teacher, counselor, nurse, security, student affairs, in their schools.
- No HR permission is ever granted by this step; personal HR file access stays off.

- Base-role tools (bt_*): come with the base role only; the owner may stop them per employee (deny) or follow the role; never granted or put in templates. Deny currently applies to the employee in all branches of the org.

- Administrative assistant (template «مساعد إداري», school scope): school_schedule.view (whole published timetable, read-only), attendance.view (today board, records), attendance.record (manual exceptional entry with reason). No lesson sheets, pickups, approvals or HR.
- HR director (template «مدير إدارة الموارد البشرية», org scope): HR files view/create/edit/sensitive, leave/permission approval, payroll preparation, in every school; may sit in the central administration (no school). Created only by the owner. Cannot approve own leave.
- Direct manager may be a named group-owner account (owner approves first, then a separate HR approver); nobody can be their own manager.

- B14 (2026-11-09): المسؤول المباشر يُختار لكل صف في معاينة Excel (موظف نشط، حساب المالك، مدير ضمن الدفعة)؛ الخادم يرفض اختيار النفس ومؤسسة أخرى والملف غير النشط والحلقة الإدارية؛ صلاحية التعديل في الموارد البشرية مطلوبة. الإجازة: المسؤول المختار أولًا ثم الموارد. b14-e2e 20/20، b14-journey 19/19.

## Calls (Maqsam, perm section `calls`) — 2026-11-09
| Action | Owner | Granted staff |
|---|---|---|
| view (branch calls + follow-ups) | all branches | granted branches |
| own (my calls only) | — | calls where they are the mapped agent |
| link (ticket/follow-up/branch/caller) | yes | granted branches |
| listen / download (separate, logged) | yes | granted branches |
| export (reports + Excel, logged) | yes | granted branches |
| manage (link, agents, numbers) | owner only | never |
Calls with no branch: owner only. Deny overrides grant. Revoking listen stops an already issued token.
- 2026-12-01: «manage» (ربط مقسم، اختبار الاتصال، الموظفون، الأرقام) وحالة/اختبار واتي وربط موظفي وفرق واتي تُدار من «التكاملات وواجهات API ← الخدمات المتصلة» فقط — مدير النظام وحده (int_services_status / mq_owner_check، ويُرفض للموظف ولمدير مجموعة أخرى). صلاحيات الموظفين في المكالمات وواتساب لم تتغير.
- 2026-12-01: اعتمد المستخدم «عرض واختبار فقط» لربط واتي؛ لا استبدال للمفتاح من الصفحة، ولا تعديل للقيم السرية ضمن هذا القرار.

- Support: new internal ticket assignment = owner or support.assign on that branch, branch staff only. In-call ticket = calls.link on chosen branch.
- الوكيل والحضور والمواظبة (نوفمبر 2026): لا وصول افتراضي للحضور أو البوابة؛ مالك المجموعة يمنح العرض أو التسجيل أو المتابعة أو الاعتماد أو تشغيل البوابة كلًّا على حدة، لفرع أو للمجموعة.

| ولي الأمر / الطالب | عرض بياناته (أو بيانات أبنائه المرتبطين) فقط؛ لا تعديل للسجلات المعروضة؛ إجراءاته الخاصة تحفظ ردًا/طلبًا مستقلًا |
| مدير المدرسة | دليل «الكادر التعليمي والإداري» من الموارد البشرية للاطلاع فقط (بلا رواتب/هوية/مستندات/بنك) |
| الوكيل والأدوار المشابهة | «الكادر التعليمي» و«الطلاب» و«أولياء الأمور» وفق الصلاحيات الحالية؛ لا وصول للدليل الموحّد |
| مدير المدرسة (افتراضي) | الكادر التعليمي والإداري + أولياء الأمور والطلاب: عرض وتصدير فقط؛ التعديل بمنح من المالك |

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

## التواصل (تحديث Nov 10 2026)
| الدور | مجموعة الفصل | محادثة جديدة | محادثات المعلم السابقة |
|---|---|---|---|
| الطالب | تبويب في فصله | إدارة مدرسته + المرشد الطلابي | قراءة فقط |
| ولي الأمر | تبويب في فصول أبنائه | إدارة مدرسة الابن المختار + المرشد الطلابي | قراءة فقط |
| المعلم | فصوله المسندة | كما كان | يرسل |
| المدير/المالك | يفتحها من الفصول ويديرها | كما كان | — |

| ملفات الموظفين — طباعة (فردي/جماعي) | المالك؛ مدير إدارة الموارد البشرية (المؤسسة)؛ غيرهم بمنح صريح بنطاق الفرع — يُشترط العرض أيضًا |

- Sign-in entries (Nov 10 2026): student entry = students only (ID + C-Smart, no password step); guardian entry = guardian accounts only; admin & staff entry = staff accounts only. Enforced on the server.

- Notices hub (Nov 10 2026): principal views/drafts/sends notices by default, own branch only (_perm_base notices; _bc_schools limits branches and recipients). Owner can still deny per person.

## School health (Nov 10 2026)
- health section: nurse (labelled «المرشدة الصحية») full in branch, principal/vice view, owner all, others via tree. Guardian edits own entries only.

- واتساب: مالك المجموعة يرى كل المحادثات ويربط الأكواد؛ «محادثاتي» (wa_inbox.mine) = المسندة إليّ في WATI؛ «محادثات الفرع» (wa_inbox.branch) = فرق WATI المربوطة بفرعي؛ الانتماء للفرع وحده لا يكفي.

- واتساب — تحويل المحادثة: «تحويل داخل الفرع» (wa_inbox.transfer_branch) و«تحويل بين الفروع» (wa_inbox.transfer_org) يمنحهما مالك المجموعة؛ المالك يحوّل لأي فرع.
- واتساب — القوالب والبوت: «إرسال قوالب واتساب» (wa_inbox.send_template) و«تشغيل بوت واتساب» (wa_inbox.run_bot) صلاحيتان مستقلتان يمنحهما مالك المجموعة؛ تلزمان الوصول للمحادثة نفسها (الإسناد أو الفرع) مع المنح على فرعها، ويتحقق الخادم من الإسناد في WATI قبل التنفيذ. المالك يملكهما على كل المحادثات. قوالب المصادقة ورموز الدخول لا تُرسل يدويًا.

## Nov 11 2026 — شجرة منطقة العمل والتسكين (prompt-332)
- «أولياء الأمور والطلاب ← تسكين الطلاب ونقلهم بين الشعب» (people_family.place) يمنحه المالك للموظف أو لدور مخصص بنطاق الفرع/المجموعة. لا يمنح تعديل ملفات الطلاب أو أولياء الأمور أو ربطهم؛ يحتاج الموظف أيضًا صلاحية عرض الطلاب إن لم يكن العرض ضمن دوره.
- تفويض people_family.edit القائم يحتفظ بالتسكين للتوافق؛ منع place الصريح يوقف التسكين حتى مع edit. الوكيل بلا تفويض لا يسكّن.
- الوسوم تحت «الوسوم وبطاقات الأشخاص والملاحظات»: عرض البطاقة people.view، تعيين/إزالة الوسوم people.tags_assign، إدارة القاموس people.tags_manage (المجموعة فقط). لا تعديل ملفات أو إنشاء حسابات بسبب تفويض الوسوم.
- الإعداد الأكاديمي والمقررات/التكليفات والتكليفات/الطلبات والنتائج تظهر مع أقسامها الفرعية وقيد الدور الحالي. هذه عناصر توضيحية مقفلة، وليست منحًا جديدًا لإدارة الأكاديميات أو الجدول أو النماذج. عرض الجدول المنشور لكل المدرسة يبقى تفويض school_schedule.view المستقل.
- لم تُعدل صلاحيات أي موظف فعلي تلقائيًا. تحقق: placement-perm-e2e 21/21، rls-e2e 94/94، رحلة مالك للشجرة ووكيل تجريبي للتسكين على الكمبيوتر والجوال.

- شجرة الصلاحيات (prompt-334/335): الإعداد الأكاديمي (ثمانية أقسام)، المقررات وتكليفات المعلمين، التكليفات والطلبات والنماذج، والمسودات وإعدادات الجدول لها إجراءات مستقلة قابلة للمنح والمنع من المالك. صفحات الدور الأساسي تقبل التفويض مع بقاء هوية المعلم ونطاق سجلاته الخاصة. المستخدمون والفروع والصلاحيات تبقى للمالك؛ المحاسبة العامة والنقل مؤجلان.
- تنظيم الشجرة (prompt-337): قائمة تخصيص واحدة للأشخاص والقوالب وإضافة الموظفين؛ التنقل والبحث والتصفية لا يغيرون المنح، ومنح العرض لا يمنح التعديل. الإلغاء الجماعي يتطلب تأكيدًا ويبقى مسودة حتى المعاينة والحفظ؛ لم تتغير قواعد الوصول.
- الموارد البشرية (prompt-339): تغيير عرض فقط؛ استعادة بطاقات الموظفين، وبطاقات تنقل مستقلة للأقسام. فتح الملف والتحديد والطباعة والتصدير والإجراءات تخضع لنفس الصلاحيات دون تغيير.

## ADMS Bridge v1 (prepared, not applied — supabase/pending/adms_v1.sql)
| Action | Who |
|---|---|
| View bridge copy, sync now, link sites (branch / administrative location), link old device explicitly, map PINs, run processing | Org owner or org-wide `hr_attendance.settings` (`_adms_ok`) |
| Turn attendance processing from bridge events on/off | Org owner only (`adms_processing_set`); default off |
| Event intake, page apply, processing internals | Service only (`_adms_ingest`, `_adms_apply_page`, `_adms_process`) |
| Read/write adms_* tables directly | Nobody (RLS on, no grants to anon/authenticated) |
## VPS stage 2 review — 2026-11-13

The owner form accepts an email but only reads the authenticated user's own platform_admins row; it grants no role. Server functions return 401 for missing/invalid sessions and preserve the verified RLS client. VPS CSRF origin is server-side; unset preview defaults remain request-based. The global event-outbox pump is replaced by an authenticated per-application action with SQL apps/decide checks. Account claims recheck can_edit_students; the scheduler has a separate capability and server-configured organization allowlist. New _rk_* functions and configuration are service-only; no existing role or policy is broadened. Historical queues and uncertain sends cannot be auto-claimed. See docs/vps-integrations-review.md for cross-environment delivery and opt-in QA evidence.

Auth SMS runtime reference: phone authentication must require OTP (`SMS_AUTOCONFIRM=false`). Auth and the app share a dedicated internal hook network; the permitted local hostname resolves only to the app there. Standard Webhooks signatures remain mandatory. No public Send SMS path, signup, database grant, role or RLS policy is opened by this correction.

## Release pipeline review — 2026-11-14

Application roles, RLS and user grants are unchanged. Isolated CI has no production credentials. The proposed manual release workflow requires a successful main checks run bound to an exact SHA, followed by production-vps environment approval; no push deploys production. The prepared environment and root runner both remain disabled. A separate project-scoped metadata read credential is held root-only for cloud drift checks. Dedicated forced-command SSH access and its environment secret are prepared and tested: no general commands, no forwarding, no usable password and only an argument-free sudo invocation of the root-owned coordinator. The personal root key is not used in GitHub. MCP metadata-only gateway/column grants are review-only files and an optional reserved VPS bootstrap, not an applied migration. Existing MCP privileges remain unchanged pending explicit review. See infrastructure/vps-app/release/README.ar.md.

## VPS integration completion — 2026-11-14

Existing owner/delegation checks remain authoritative. WhatsApp runtime requires an explicit production org and cutoff; server functions additionally call wa_org_ok, and current-only ingest is service-only. No historical recover or implicit provider history import. Maqsam number registration is org-owner only, rejects cross-org schools and preserves existing mappings. ADMS raw-event paging requires existing owner/HR settings scope; receiving, raw delivery, and attendance processing are independent approvals. Gemini TTS on VPS requires gate rights and a current pickup, constructs authorized text server-side, and applies per-user/concurrent limits. Cloud and MCP permissions are unchanged. See docs/integrations/vps-completion-20261114.md for acceptance and activation boundaries.

Runtime-driver correction (2026-11-14): no role, grant, RLS, SSH or MCP change. Runtime validation keeps the unprivileged container, network=none and synthetic credentials; source reaches Node through stdin without making root checkout files readable to other users. The compiled public backend is checked separately from network access.

## Other guardian requests — 2026-11-15
## Navigation organization — 2026-11-15 (prompt-383)
Sidebar groups and subsection expand/collapse controls are presentation only. They consume the existing authorized navigation keys without adding permissions or requiring admissions access for the separate student/guardian pages. Existing role, delegation, owner-context and server checks are unchanged.

## Vice default placement — 2026-11-15 (prompt-382)
Vice principals retain scoped teacher/student read, print and export. `people_family.place` now defaults to true only for active vice membership in the same active branch/org; owner deny still wins. No people-file edits, account provisioning or broader branch access are added. New test migration 20261115161433_c26b2eea-58d1-48fc-adaf-419758e75352.sql.

## Collaboration owner access — 2026-11-15
Both owners have a collaboration entry with professional-community and digital-library links. The platform owner must select an active organization/branch and pass is_platform_admin plus matching server context; no business membership is provisioned. Original professional staff retain access; student/guardian/foreign-org access stays denied. Permission catalog entries are informational, not grants. Test-only migration 20261115110518_96faddb1-3d40-4bc1-9cfa-1042594d93ae.sql; prior migrations unchanged.

The `other` request kind uses the same verified-child access, school/org scope, admissions decision permission and append-only history as the original three kinds. Free-text details retain the existing validation limits; acceptance has no automatic downstream action. No role or membership changes.

## Group owner full access (prompt-385, Nov 15 2026)
- Group owner (and platform admin acting as owner) passes every person-only teaching check inside its own group's active schools: course teacher, teacher of student, gradebook teacher (archive writes stay revoked), health calendar (nurse), and reads all its group's administrative meetings including private ones.
- Section/permission-tree checks already allowed the owner; unchanged. Other roles unchanged; no cross-group access.
- Private direct chats remain member-only (not opened by this change).
- Owner menu now includes duties, pickup, gate station, health and results.

- منشئ التقارير (reports): مالك المجموعة، المدير، الوكيل، شؤون الطلاب — قراءة فقط عبر RLS؛ لا يمنح أي صلاحية بيانات جديدة.
- تقارير الأقسام المحمية (القبول، الصيانة، المشتريات، الدعم، الإدارة، الزيارات الصفية) تُقرأ عبر دوال القوائم الخاصة بكل قسم بنفس صلاحياتها؛ لا وصول إضافي.

## Educational care and examinations — prompt-391
- Owner: all new care records within own active group; no cross-group access. Guidance cases: counselor or explicitly delegated manage only; teacher sees own referrals, never all confidential cases. Gifted records: counselor/owner manage, authorized observers read their scoped students.
- Student plans: assigned course teacher/owner writes; observer reads stay student-scoped. Only an explicitly shared student plan can be read/acknowledged by its verified guardian with active same-school membership. Cases and teacher plans cannot share with guardians. Guardians see only the chosen parts (private._edu_guardian_row), only shared evidence, and may add home notes; dashboard filter lists (edu_plan_filters) are empty for them.
- Teacher plans: assigned supervisor/owner writes; teacher self reads and adds own notes (edu_self_note) only; linking a supervision visit requires the writer to read that visit and never widens who can read it; never shared with guardians. Supervision visits: principal/assigned supervisor/owner writes; visited teacher reads own visit. All updates are edu_* RPC-only and follow-ups append history.
- Exam author/key/photo grading: current course teacher or verified owner override only. Other authorized readers get questions without answer keys. Grade save retains existing assignment, target, paper submission, maximum score, criteria and revision checks; scanner cannot widen access or bypass review.

## التوجيه الطلابي — الإحالات (2026-11-16)
| الدور | الإحالة | الفرز وفتح الحالة | الحالة السرية | لوحة العمل |
| --- | --- | --- | --- | --- |
| معلم مسند للطالب | ينشئ مسودة ويرسل؛ يستكمل عند الطلب فقط؛ يرى المرحلة والتوصيات الصفية وسبب الإغلاق | لا | لا | لا |
| الموجّه الطلابي / من مُنح إدارة التوجيه | يقرأ كل إحالات الفرع | نعم | نعم | نعم |
| مالك المجموعة | كالموجّه (قرار المستخدم) | نعم | نعم | نعم |
| المدير، معلم غير مسند، ولي الأمر، الطالب، مؤسسة أخرى | لا | لا | لا | لا |

## التوجيه الطلابي — الجلسات والمرفقات والتواصل (2026-11-16، المرحلة 3)
| الدور | الجلسات والمواعيد والمتابعات | مرفقات الحالة | مرفقات الإحالة | ملخص ولي الأمر |
| --- | --- | --- | --- | --- |
| الموجّه / من مُنح إدارة التوجيه / المالك | يحجز ويسجل (فردية وجماعية) ويتابع الأهداف للحالات المعتمدة غير المغلقة | يضيف ويفتح برابط مؤقت | يقرأ فقط | يكتب ويشارك ويسحب بسبب، ويرى من اطّلع |
| معلم الإحالة | لا | لا | يضيف ويرى مرفقاته فقط قبل قرار الفرز (مسودة/مرسلة/تحتاج استكمالًا) | لا |
| ولي أمر موثق (can_follow) بعضوية نشطة | لا | لا | لا | يقرأ نص الملخص والتوصيات فقط ويؤكد الاطلاع؛ لا يرى الحالة |
| المدير، معلم آخر، الطالب، مؤسسة أخرى | لا | لا | لا | لا |

## التوجيه الطلابي — البرامج والتقارير والتدقيق (2026-11-16، المرحلة 4)
| الدور | البرامج والخطة السنوية | التقرير التشغيلي (بالأسماء) | التقرير الإحصائي | التصدير | سجل الاطلاع والتصدير |
| --- | --- | --- | --- | --- | --- |
| الموجّه / من مُنح إدارة التوجيه / المالك | إنشاء وتعديل وتنفيذ وإلغاء وإعادة فتح | نعم | نعم (أعداد كاملة) | التشغيلي بصلاحية تصدير صريحة؛ الإحصائي والخطة نعم | نعم |
| المدير / الوكيل | قراءة فقط | لا | نعم، والأعداد الأقل من 3 مخفية في المجال والنتيجة | الإحصائي والخطة (المدير) | لا |
| المعلم، ولي الأمر، الطالب، مؤسسة أخرى | لا | لا | لا | لا | لا |

## التوجيه الطلابي — الروابط المباشرة (2026-11-16، المرحلة 5)
| الدور | رابط حالة | رابط إحالة | رابط «رسائل المتابعة» |
| --- | --- | --- | --- |
| الموجّه / المالك | يفتح الحالة | يفتح الإحالة | — |
| المعلم المحيل | يُعرض أول قسم متاح دون أي حالة | يفتح إحالته بالعرض المحدود | — |
| معلم آخر / المدير / الوكيل / ولي الأمر | مرفوض بنفس رد «غير موجود» | مرفوض | ولي الأمر الموثّق فقط: صفحة الابن على «رسائل المتابعة» |
- رعاية الموهوبين (الأسرة): الطالب نفسه وولي الأمر الموثّق المخوّل بالمتابعة يقرآن ملف رعاية الابن فقط (خطط معتمدة، برامج مُقرّة، أعمال متحقق منها؛ بلا مقاييس أو ترشيحات) ويرسلان ملاحظات/روابط بانتظار المراجعة؛ ولي الأمر وحده يوافق على المشاركة. المنسق وحده يراجع مشاركات الأسرة. المنسق والمدير/الوكيل المخوّل يصدّرون التقارير (يُسجّل كل تصدير).

## الإشراف التربوي — المرحلة 2 (2026-11-16)
| الإجراء | المشرف | المعلم | المدير | مدير بتفويض | مفوَّض اعتماد | المالك |
|---|---|---|---|---|---|---|
| إسناد مشرف (فرع واحد، معلمون/مقررات/تخصصات، مدة) | — | — | قراءة فرعه | ينشئ ويعدّل وينهي في فرعه | — | الكل |
| منح/إلغاء التفويضات | — | — | — | — | — | فقط |
| إنشاء سجل | داخل إسناد ساري ولمعلميه | نماذج المعلم لنفسه | نماذج المدير | — | — | قراءة |
| تعديل مسودة/مستكمل | صاحبه ما دام الإسناد ساريًا | صاحبه | صاحبه أو المستلَم | — | — | — |
| طلب استكمال / اعتماد | لا | لا | ما لم يكتبه | — | في نطاقه ومدته، ولا ما كتبه | إن كان الكاتب المدير، ومحاضر المجموعة |
| اطلاع وتعقيب | — | صاحب السجل بعد الإرسال | — | — | — | — |
| إصدار النماذج المشتركة | — | — | يقترح تخصيص فرعه (مسودة) | — | مفوَّض النماذج ينشر ما لم يُعدّه | يعدّ ويرسل؛ لا ينشر ما أعدّه |
| بعد انتهاء الإسناد | لا وصول (إلا تفويض قراءة محدد) | — | يسلّم المتابعات | — | — | يسلّم ويمنح قراءة |
- Educational supervision forms: base templates are view/preview only; only the org owner or a forms delegate adopts one (sv_form_adopt) into a fixed org version (adopter + date) before any record can use it — enforced server-side.
- Supervision stage 3: sv3_* uses current exact assignment/branch checks. Principal and owner coordinate visits; supervisor works within live assigned teachers/courses/subjects. Peer teacher writes only own reflection, not confidential documentation. Recommendation owner submits; independent coordinator verifies. Internal evidence denied to teachers and other branches, including signed-link creation after assignment ends.

## الإشراف التربوي — المرحلة 4: المعلمون والتطوير المهني (2026-11-17)
- المشرف: داخل فرعه وإسناده الساري فقط — يقترح احتياجات ويراجع احتياجات غيره، يبني خطط التطوير ويرسلها، يدير البرامج والجلسات والحضور والمتابعات، يتحقق من أنشطة لا يملكها. ينقطع كل ذلك فور انتهاء الإسناد.
- مدير الفرع: كل ما سبق في فرعه، ويعتمد الخطط أو يعيدها (ليس خطة كتبها)، ويسلّم الخطط يدويًا لمستلم مطابق.
- المالك: كل الفروع بفلاتر، اعتماد نماذج التقييم الداخلية (أو مفوض النماذج)، ويرى برامج كل الفروع.
- المعلم: ملفه وما شُورك معه دون الملاحظات الداخلية؛ يسجل احتياجه، يحدّث أنشطته ويرفع شواهدها، يسجل/يعتذر، يقيّم إن حضر، يقدم شاهد التطبيق؛ لا يعتمد ولا يتحقق من نفسه.
- الموارد البشرية (hr_employees عرض): الساعات الموثقة بالحضور فقط، دون ملاحظات إشرافية.

## الإشراف التربوي — المرحلة 5: نواتج التعلم (2026-11-17)
- مالك المجموعة ومدير الفرع: إنشاء المقاييس واستيراد النتائج وتحليلها ومقارنتها داخل فروعهم.
- المشرف: داخل إسناده الساري فقط (المادة أو المقرر أو المعلم)؛ ينتهي الوصول بانتهاء الإسناد.
- المعلم: قراءة مقاييس مقرراته فقط، دون استيراد.
- مستويات الإتقان: يقترحها المالك أو مدير فرع، وينشرها المالك بشرط ألا يكون كاتبها أو آخر من عدّلها؛ المنشور لا يُعدّل.
- مدير فرع آخر ومعلم آخر ومشرف بلا إسناد ساري: مرفوضون من الخادم.

## الإشراف التربوي — المرحلة 5: إجراءات التحسين من النتائج (2026-11-17)
- من يملك نطاق المقياس (المالك، مدير الفرع، مشرف بإسناد ساري): ينشئ الإجراء من نتيجة المقياس، ويختار الطلاب من مستهدفيه فقط، ويربطه بخطط يملك قراءتها.
- مدير الفرع أو المالك: يعتمد أو يعيد بسبب؛ لا يعتمد إجراءً كتبه أو هو المسؤول عن تنفيذه.
- المسؤول عن التنفيذ (من مجموعة الخادم: مدير، مشرف مسند، معلم المقرر): يبدأ التنفيذ ويسجل المتابعة وينهيه؛ لا يقيس أثر إجرائه.
- قياس الأثر: من يملك النطاق وليس المسؤول، مقابل قياس لاحق من المادة والفرع نفسيهما؛ غير القابل للمقارنة يُسجل «غير قابل للمقارنة» فقط.
- معلم المقرر: يقرأ إجراءات مقرره (عدا المسودات) وطلابها؛ معلم آخر ومدير فرع آخر ومشرف بلا إسناد: مرفوضون.

## الإشراف التربوي — المرحلة 5: الموارد والنشرات (2026-11-17)
- الكتابة: المالك (لكل المجموعة)، مدير الفرع أو مشرف بإسناد ساري (لفرعه). تعديل المسودة لكاتبها فقط.
- النشر أو الإعادة بسبب: المالك لموارد المجموعة، مدير الفرع لموارد فرعه؛ لا ينشر أحد ما كتبه أو عدّله.
- القراءة: المنشور لموظفي المجموعة (أو الفرع المعني)، والمسودات لكاتبها ومن ينشر فقط؛ المرفقات بالقاعدة نفسها.
- المنشور لا يُعدّل؛ التغيير إصدار جديد ويبقى السابق «إصدار سابق». المعلم ومدير فرع آخر ومشرف بلا إسناد: لا كتابة.

## الإشراف التربوي — المرحلة 5: الملف المهني (2026-11-17)
- الاقتراح والتعديل والسحب: المعلم صاحب الملف فقط، ومن أعماله المعتمدة أو الموثّقة فقط.
- التحقق أو الإعادة بسبب: المالك، مدير الفرع، أو مشرف بإسناد ساري يغطي المعلم؛ لا يتحقق المعلم من عنصره.
- القراءة: المعلم نفسه ومن يملك نطاقه؛ لا يقرأ معلم آخر ولا مدير فرع آخر ولا مشرف انتهى إسناده.
- المتحقق منه لا يُعدّل ولا يُسحب؛ لا تُنسخ ملفات ولا ملاحظات داخلية.

## الإشراف التربوي — المرحلة 5: لوحة المؤشرات (2026-11-17)
- المالك: كل الفروع؛ مدير الفرع: فرعه؛ المشرف: المعلمون في إسناده الساري فقط؛ المعلم: بياناته فقط. كل مؤشر يُحسب من السجلات التي يحق للمستخدم قراءتها في مصدرها.
- لا تُقرأ حالات التوجيه النفسي أو الاجتماعي في اللوحة لأي دور، بما فيها المالك. لا ترتيب للمعلمين أو الفروع.

### مكتبة نماذج الإشراف (2026-11-17)
| الإجراء | المالك/مفوَّض النماذج | المدير | المشرف | المعلم |
|---|---|---|---|---|
| معاينة القوالب والمقارنة والطباعة الفارغة | نعم | نعم | نعم | — |
| اعتماد قالب للمؤسسة / مسودة من قالب أحدث | نعم | لا | لا | لا |
| تحرير مسودة مشتركة | نعم | لا | لا | لا |
| اقتراح تخصيص لفرعه (مسودة) | نعم | نعم | لا | لا |
| اعتماد ونشر إصدار | نعم، ليس من أعدّه | لا | لا | لا |
| «استخدام النموذج» | لنسخة معتمدة فقط وحسب دور الإنشاء | = | = بإسناد ساري | = |
| قراءة البنود الداخلية في السجل | المعد/المتابع/المعتمد | نعم | المعد | لا (تُحذف في الخادم) |

### الخريطة المدرسية — prompt-465 (2026-11-17)
- إزالة قسم صورة المبنى من العرض فقط؛ صلاحيات قراءة وتعديل المباني والغرف لم تتغير، ولا حذف للصور المحفوظة.
2026-11-17 (mobile auth review only): Three bounded public HTTP login routes delegate to the existing service-only `_idl_*` proof and account-token flow shared with the web. No database/RLS/role grants or account creation were added. Staff/guardian portal checks and VPS/cloud delivery namespaces remain intact. Student credentials are national ID plus `students.csmart_no`, not a Supabase password. Nginx exact-route proposals remain unapplied; see docs/integrations/mobile-auth-overlay-20261117.md.

### school_map (الخريطة المدرسية) — independent since 2026-11-17
| Action | Default | Grantable |
|---|---|---|
| view | same roles as org_docs view | yes (branch/org) |
| create | same roles as org_docs create | yes |
| edit (incl. delete) | same roles as org_docs edit | yes |

### 2026-11-18 — Mobile HTTP CORS (review only)
Only the three public mobile login routes permit POST JSON from the one exact, user-provided Replit preview origin. OPTIONS never loads identity services. CORS is not authorization: existing `_idl_*` proofs, portal gates, rate limits and RLS remain unchanged; no database grants, new roles, cookies, general server-function access or Supabase CORS changes. See docs/integrations/mobile-auth-replit-cors-20261118.md.

### 2026-11-18 — Approved six-migration release
Prompt-477: `staff_hr_identity` intentionally remains an authenticated SECURITY DEFINER read API: both branch staff-directory access and `people_identity.view` are checked on every call; active employee and live branch assignment are required. It returns only employee ID and national ID, never HR salary/bank/document data. The linter's authenticated-definer warning is expected for this guarded RPC, not an unguarded grant. Staff extras retain the same branch authorization and prefer the HR assignment description; no roles or memberships change.

Supersedes the November 15 narrow collaboration role list: all active staff roles have collaboration navigation; SQL `_co_ok` additionally requires the matching active organization/role/branch context, rejects suspended/inactive memberships, students, guardians and foreign organizations, and separately proves the platform-admin owner context. Tests exercise the real SQL gate in a local PostgreSQL fixture; navigation alone is never authorization. New support RPCs remain authenticated/session-scoped through existing support rules, with anonymous and direct trigger execution denied. No people grants or existing records are rewritten by the six migrations. See docs/releases/20261118-cors-and-six-migrations.md.
Guidance / gifted / remedial grants (view/record/manage/export) are now accepted by the server.

- Staff directory: HR department, job title and assignment note are branch-scoped under the existing directory access rule; phone is returned and exportable only with HR file view in that branch and for that employee. The identity grant is unchanged. School-map print uses the existing branch map view permission and excludes legacy room phone numbers and photos.
- Staff directory bulk actions: tag display and filtering require People view in the branch (or organization owner); tag editing requires Staff edit as well as the existing People bulk and tag-assignment gates. Assignment edits require HR edit in the selected branch and employee scope, with the existing self-edit restriction. Both require staff directory access and all selected employees to be currently in the branch. Prints and exports include only authorized fields.
- Staff assignment refresh re-reads the existing authorized staff-directory and HR profile endpoints after either edit. No permission or classification rule changes.
- Staff type is used only by the counts, including the display-only support/other group. The directory supports multi-select filters for department, job title, assignment, visible tags, and login status. Identity, tag, phone, and account permissions are unchanged.
- HR assignment presentation omits job category and assignment-specific title; the existing save payload and authorization are unchanged. The employee file calls the school field «الفرع».
- The HR employee file no longer shows the assignments block. Iqama profession is guarded by the existing profile edit and sensitive permissions, and returned only for resident IDs to sensitive readers (including authorized employees reading their own files).
- Documents and contractors: archiving requires the existing edit permission at the record scope (all linked branches for a contractor). Archive metadata, print and export use the existing view scope; opening private attachments uses the separate download scope. Archived records cannot be edited.

- المناوبات: مالك المجموعة يملك العرض والإعداد وإدارة الجداول في كل فروعه دائمًا.

- إعادة حفظ سجل ولي أمر أو معلم لا تجهّز حسابًا ثانيًا إذا كان للسجل والفرع حساب ينتظر الدخول الأول. يفحص الخادم ذلك بعد تحقق صلاحية الإنشاء الحالية، ويرفض الإنشاء عند التعارض أو تعذّر الفحص؛ لا تغيير لصلاحيات التعديل أو التفعيل.

- prompt-506: تصميم واجهات المدرسة يستثني سياقَي مدير النظام وأدمن المنصة. التنقل والاختصارات تعرض المسارات المصرح بها سابقًا، ودرجات الاختبارات المعروضة تظل محصورة في النتائج المنشورة من المصدر الحالي؛ لا تغييرات في الأذونات أو سياسات القاعدة.

- prompt-507: تغيير لون خلفية الصفحات المدرسية في الوضع الفاتح فقط؛ الأدوار والصلاحيات بلا تغيير.

- لوحة المدرسة — غياب الكادر (prompt-509): dash_staff_absence لمن يدير المدرسة (can_manage_school: المالك، المدير، الوكيل) أو لديه عرض حضور الموارد البشرية للفرع؛ يعرض الاسم والفئة والحالة فقط. تسجيل الغياب وتعيين البديل يبقى عبر record_absence/assign_substitute.

2026-11-24 release review: menu labels and navigation order do not grant database access. `seesStaffDirectory` stays limited to organization owner/principal, with explicit vice-principal and teacher denial assertions. The updated label test covers every existing role without widening any server permission.

2026-11-24 VPS hotfix adoption: public._idl_issue/_idl_verify, staged guardian/teacher resolvers and the phone-preservation trigger remain non-executable by anon/authenticated and executable by service_role only (plus the owner). The separately approved transfer of the one trigger function to postgres aligns ownership with the existing migration role; it grants no general server/database/MCP permission. The adoption is VPS-only, validates exact function ACLs, does not activate memberships or rewrite people, and does not overwrite newer shared functions. Isolated integration checks prove guardian≠staff, same-UID activation/phone changes, conflict rollback, and unchanged OTP attempt/cooldown/one-time rules.

2026-11-24 bridge acceptance clock: test fixtures align successful ADMS delivery to whole-second device timestamps. The millisecond activation cutoff remains strict; a record 50ms before it is retained locally and is not queued. No receiver, device authentication, raw-delivery or attendance-processing permission changes.

### Student finance (sf_*) — Nov 24 2026
- Org owner: price/discount setup, obligations, overrides, reversals, view/collect/discount/transport/export.
- Others: only via perm section `student_finance` actions view/collect/discount/transport/export (catalog entry not yet added — غير مكتملة). Guardians: read own verified children via sf_get/sf_children. Teachers/anon: denied (verified live).

- صورة الحوالة في سداد الرسوم: يرفقها من يملك صلاحية التحصيل (للتحويل البنكي فقط، حتى 3 ملفات)، ويطّلع عليها من يملك عرض المالية؛ ولي الأمر والمعلم لا يرونها.

- المالية (عرض): الخصومات المطبقة/حسابات النقل/التسويات/التقارير/مؤشرات لوحة الفرع — من يملك student_finance.view فقط؛ ولي الأمر والمعلم مرفوضون.
- تفاصيل الرصيد السابق (2026-12-02): sf_previous_detail — من يملك student_finance.view للمدرسة فقط (مدير النظام أو منح صريح)، مع سندات البند الأصلية؛ ولي الأمر والمعلم وغير المسجل مرفوضون. sf_family_previous — ولي الأمر لأبنائه المرتبطين (رابط موثّق + متابعة) فقط؛ طلب ابن أسرة أخرى يُرفض 42501. لا كتابة ولا تغيير أرصدة.
- «الحسابات المالية» لولي الأمر (/app/family-finance): عرض فقط لملخص الأسرة ورسوم كل ابن وسنداته؛ لا يظهر لغير دور ولي الأمر، والخادم يعيد التحقق من الارتباط في sf_family/sf_get/sf_student_receipts/sf_family_previous.

2026-11-25 (prompt-543): Student financial detail layout only; sf_get/sf_siblings/receipt access and all server-returned action capabilities remain unchanged. No database changes.

2026-11-25 (prompt-544): RTL alignment of student finance and statement dialogs; no permissions, amounts, queries or database changes.

2026-11-25 (prompt-545): Guardian/account and collection form presentation only. Existing guardian verification grants, owner-only account actions, allocation validation and sf_collect remain unchanged. No database or account changes.

2026-11-25 (phase 6): Visitors (not signed in) have no direct table access at all; the registration form works only through signup_request_token + signup_request_submit with server-side limits. Task recipients never include the creator. Activating a timetable notifies its teachers, students and guardians once.
2026-11-25: System role templates equal the real role's branch rights (non-delegable items excluded); «مطابقة العقود» can be granted/denied per person or template (branch/org).
2026-11-25: Calls, WhatsApp inbox, customer service, school schedule view and contracts can be granted/denied per branch or group; chat settings and tags management group-wide only.
2026-11-25: Academic years — create/edit/close owner only; others select/view; delete refused when linked data exists. ID sign-in limits per device + per ID, temporary only.
2026-11-25: Integrations & API — keys, scopes, logs, webhooks, inbox and explorer are owner-only (platform admin acting as owner); external systems act only through a key; principals and other roles have no access.

- Integrations v2 (Nov 25 2026): only the org owner manages API keys, resource on/off switches and approves incoming payments/maintenance/support requests; external systems can only read granted fields, submit approval-queued requests and cancel their own pending ones; no delete.

| مركز الأتمتة (au_*) | مدير النظام: الدليل، التحقق، المسودة/المحاكاة/الاعتماد/التفعيل/التشغيل الآن، المراقبة وإعادة العمليات المعزولة، الإعدادات، الإيقاف الطارئ؛ مالك المنصة: إيقاف عام؛ بقية الأدوار: لا شيء (يستلمون الإشعارات فقط ضمن صلاحياتهم؛ المعلم/المشرف للسجلات المرتبطة بهم فقط؛ ولي الأمر داخل التطبيق لابنه المتابَع وفي الأحداث غير المقيدة فقط؛ مدير المدرسة يستلم طلب المراجعة كتكليف يحتاج تأكيده) |

### مركز الأتمتة — المرحلة الخامسة (المصمم المرئي والإدارة)
| الإجراء | مدير النظام | مدير المدرسة / باقي الأدوار | زائر |
|---|---|---|---|
| فتح المصمم، حفظ مسودة ومخطط (au_rule_save_full) | نعم لمجموعته فقط | لا | لا |
| قائمة القواعد، فتح قاعدة، نسخ، أرشفة، استعادة إصدار | نعم | لا | لا |
| محاكاة مسودة (au_simulate_def) بلا أي كتابة | نعم | لا | لا |
| اعتماد إصدار / تفعيل (خطوتان منفصلتان) | نعم | لا | لا |
| لوحة المؤشرات، قائمة العمليات وتفاصيلها، سجل التدقيق | نعم | لا | لا |
| إعادة محاولة عملية معزولة | نعم | لا | لا |
| قراءة جدول مسار الخطوات au_trace مباشرة | لا (عبر au_job_detail فقط) | لا | لا |


## مركز الأتمتة — المرحلة السادسة (Nov 26 2026)
| الوظيفة | مدير النظام | مدير مدرسة / وكيل | بقية الموظفين | الأسرة والطلاب |
|---|---|---|---|---|
| العرض والإدارة (au_view / au_manage) | كامل | بمنح من الشجرة + تفويض نشط فقط | بمنح من الشجرة + تفويض نشط فقط | لا |
| المراجعة والرفض والإيقاف وإعادة التشغيل | كامل | بمنح + تفويض | بمنح + تفويض | لا |
| الاعتماد والتفعيل | كامل (والعالية الخطورة له وحده) | بمنح + تفويض، ليس لقاعدته، وليس للعالية | لا (حتى لو مُنحت) | لا |
| الإعدادات والإيقاف الطارئ والتفويض والمصفوفة | فقط | لا | لا | لا |


## مركز الأتمتة — المرحلة B: مصادر البيانات (Nov 26 2026)
| الإجراء | من يستطيع |
|---|---|
| الاستعلام عن مصدر (au_query) والقوائم (au_lookup) | مدير النظام؛ أو صاحب au_manage (designer/create/edit/simulate) مع تفويض ساري يغطي المدرسة والقسم، **و** صلاحية عرض القسم الأصلي للمصدر في كل مدرسة ضمن الطلب |
| الاستعلام على «كل المدارس» أو الوثائق المركزية | مدير النظام، أو تفويض بلا قيد مدارس |
| قراءة الدليل (au_sources) | عبر au_registry فقط وبالشروط نفسها؛ لا وصول مباشر للجدول |
| الدوال الداخلية _au_ds/_au_srcp/_au_check_params/_sf_balances | لا أحد من المستخدمين (الخادم فقط) |
| مصادر دليل التكاملات (ds.api.*، 33 مصدرًا) | كما في au_query؛ ويُشترط الإجراء الحقيقي لقسم المصدر في كل مدرسة (مثل meetings:organize، circulars:publish، gate:operate، وإلا view)؛ المصادر المركزية تتطلب تفويضًا يشمل البيانات المركزية؛ إيقاف القسم منصّيًا يُخفي البيانات |
| الدوال الداخلية _au_ds_api/_au_api_ctx/_au_api_extra/_au_ps_ok/_au_fin_guard | لا أحد من المستخدمين (الخادم فقط) |
| الوثائق السرية للموظفين، الهوية، الجوال، الرواتب | غير متاحة في أي مصدر |

### مركز الأتمتة — قراءة بيانات الأقسام التشغيلية (au_data، Nov 26 2026)
| البند | من يملكه | ما يتيحه | ما لا يتيحه |
|---|---|---|---|
| الاجتماعات والقرارات / التعاميم / حركة البوابة | مدير النظام دائمًا؛ غيره بمنح صريح من مدير النظام فقط | استخدام بيانات القسم كمصدر في قواعد الأتمتة (قراءة) | تنظيم الاجتماعات، نشر التعاميم، تشغيل البوابة |

- مسؤوليات المدرسة (محاسب/صيانة/نقل/موارد بشرية/وثائق) ومسؤول الوثيقة والمركبة: يحددها مدير النظام فقط، لموظف نشط في المدرسة نفسها، مع سجل. قوائم مستلمي الأتمتة: مدير النظام أو مفوَّض حي بصلاحية au_manage، أسماء ومسميات فقط.

### تقارير الأتمتة (au_reports، المرحلة D)
| الإجراء | من |
|---|---|
| فتح تقرير أتمتة وتنزيله PDF/Excel | من شاركته القاعدة معه وما زال نشطًا ويملك قراءة مصدر التقرير، ومدير النظام |
| إنشاء طلب صيانة / طلب خطاب / تحديث حقل آليًا | قاعدة معتمدة فقط، بصلاحية من اعتمدها لحظة التنفيذ؛ طلب الخطاب لا يصدر آليًا ويراجعه شخص آخر |

### مركز الأتمتة — المرحلة E (اختبار فقط)
| العملية | من يملكها / القيود |
|---|---|
| قنوات وقوالب الأتمتة | مدير النظام أو صاحب عرض المركز وتفويضه الساري؛ مزامنة WATI بعد تحقق au_manage؛ لا إرسال من المتصفح |
| سجل الرسائل | au_view.runs مع تفويض ونطاق القاعدة؛ نص المعاينة الكامل لمدير النظام فقط؛ دون أرقام الهواتف |
| تنزيل ملف PDF/Excel محفوظ | قراء التقرير المسموحون بـRLS فقط، برابط 60 ثانية؛ السحب لا يبطل رابطًا صدر قبل أقل من دقيقة |
| الموافقة على التواصل | تسجيل مدير النظام فقط؛ وجود الهاتف وحده لا يُعد موافقة؛ يعاد فحصها قبل الإرسال |
| إعادة حسم رسالة غير مؤكدة | مدير النظام في المجموعة فقط، بعد التحقق من المزود؛ لا إعادة إرسال آلية |
| العامل الخادمي | سر خادمي ثم دوال داخلية خدمية؛ عامل الإرسال يحتاج بوابتين حيتين مطفأتين حاليًا؛ لا تغيير لصلاحيات التشغيل الأصلية |

- 2026-11-27: إعادة تنظيم قائمة أقسام مركز الأتمتة بصريًا إلى مجموعات رئيسية وأقسام فرعية. ما زال إظهار كل قسم محكومًا بـ`tabAllowed` وبالصلاحيات والتفويض نفسيهما؛ لا تغيير للوصول أو المسارات أو قاعدة البيانات.

### مركز الأتمتة — القوالب الجاهزة وسند (اختبار فقط، 2026-11-27)
| الإجراء | من يملكه |
|---|---|
| عرض مكتبة القوالب | مدير النظام، أو `au_view.center` مع تفويض ساري؛ تظهر قوالب الأحداث المسموحة له فقط |
| استخدام قالب أو حفظ مسودة سند | مدير النظام، أو `au_manage.designer` مع تفويض ساري (المسار نفسه للمصمم)؛ المسودة غير مفعّلة |
| حفظ قوالب المجموعة وإصدارها واعتمادها وأرشفتها | مدير النظام فقط |
| قراءة دليل القنوات وجداول المصادر | مدير النظام أو تفويض أتمتة ساري (لم تعد لكل عضو) |
| سند | يقترح فقط؛ لا يحفظ ولا يعتمد ولا يفعّل ولا يرسل |
### فحص إصدار VPS وعزل عمليات الاختبار — 2026-11-28
| الإجراء | السلطة والحدود |
|---|---|
| إصلاح سجل متطلبات الأتمتة | ترحيلة أمامية محددة؛ إضافة أربع قيم منصة عامة فقط عند غيابها، دون توسيع RLS أو تعديل منح مستخدمين |
| تنظيف بيانات اختبار السحابة لمرة واحدة | خارج مسار ترحيلات VPS؛ تحقق ببصمة المصدر ومطابقة تعليمات البنية البديلة؛ لا تصريح حذف ضمن إصدار التطبيق |
| التحقق من إصلاح غير مطبق على السحابة | قراءة فقط؛ لا يقبل إلا إضافة سجل ثابت مثبتة البيانات أو بديل بنية مطابق لترحيلة مطبقة، مع المقارنة الكاملة للبنية والامتيازات؛ بقية الفروق توقف النشر |
| تشغيل عامل الأتمتة الخادمي | عنوان VPS داخلي وسر Vault مستقل؛ لا وصول بلا سر، ولا إرسال حي دون بوابتي المنصة والبيئة، ولا تفعيل قواعد أو معالجة تاريخ ضمن الفحص |
| بيانات الإنتاج والأسرار وMCP | الصلاحيات المعتمدة الحالية محفوظة؛ لا نسخ بيانات أو مفاتيح إلى السحابة، ولا توسيع صلاحيات MCP |
- 2026-11-30: no capability changes. publish_timetable now re-checks duty conflicts after the new version becomes current (alerts principal/vice once); who may publish is unchanged.
### حدود مراجعة تحديث VPS — 2026-11-30
- تصحيح تحميل قواميس اللغة: إعداد حزم الواجهة واختبار إنتاج مصغر فقط؛ تبديل اللغة لا يغير السياق أو الأدوار أو RLS أو البيانات. تُعرض أسماء المدارس والأشخاص المسجلة كما هي، ولا تُترجم بيانات المستخدمين آليًا.
- اختبار توقيت الجسر ثابت عبر حواف المللي ثانية؛ لا تغيير لصلاحية الاستقبال أو التفعيل أو حارس الحركات قبل حد الاعتماد. التعديل يخص بيانات الاختبار فقط.
- فروق خدمة إشعارات الجوال الموجودة: وصف بصمات وصلاحيات قائمة فقط؛ المقارنة صارمة خارجها وتمنع أي تعارض لاحق مع ملفات التطبيق. دور push_worker في الاستعادة المعزولة هوية بلا تسجيل دخول أو كلمة مرور أو عضويات أو تجاوز RLS، وليس تعديلًا للدور الحقيقي. لا تغيير لصلاحيات MCP أو الخدمات.
| العملية | الحدود |
|---|---|
| تنظيف مجموعات اختبار السحابة | سبعة مصادر ثابتة البصمة تخص السحابة فقط، خارج ترحيلات VPS؛ لا تنفيذ حذف في QA، ولا اختراع سجل سحابي مفقود |
| اختيار سنة المقرر متعدد الشعب | خيارات المدرسة المقروءة بالصلاحيات الحالية فقط؛ لا اعتماد تلقائي لسنة قيد التجهيز، ولا تغيير لعام المدرسة الحالي |
| هوية HR في my_profile | هوية صاحب الجلسة نفسه من الملف النشط عند غياب هويته السابقة؛ لا تعديل بيانات، ولا تنفيذ للزائر؛ الترحيلة البديلة لا تُطبق مرتين |

### موجز 579 — اختبار فقط
- النقل يتطلب can_place_students في المدرستين وكتابة العامين؛ لا ينشئ حسابًا أو رابط أسرة جديدًا.
- كتابة الحضور وأصل المطالبة تتطلب year_writable؛ السداد يتحقق من مدرسة كل مطالبة ويمنع خلط مدارس في تحصيل واحد.
- الأسرة تقرأ المطالبات الأصلية عبر رابطها المتحقق؛ التقرير يحتفظ بتاريخ المدرسة الأصلية. وصول واجهة المحاسب بعد النقل غير مكتمل.

2026-12-01 (stages/grades rename/remove, course save): school_year_structure_rename/_remove are SECURITY DEFINER with live is_org_owner plus open-year checks (anon/PUBLIC revoked; non-owner refused in test). subject_save is SECURITY INVOKER, so subjects RLS (_ws_ok_schools academic_subjects edit) still decides writers; it only adds the school/year stage-grade check.

2026-12-01 (remix compile repair): repaired the case referrals tab's corrupted comparison only; existing counselor access and server authorization are unchanged. Mobile hook verification required no code change.

### 2026-12-02 — مراجعة الإصدار
- استعادة الترميز وعميل البيئة لا تمنح أذونات جديدة؛ اعتماد العميل العام يبقى خاضعًا لـRLS، وجلسة المستخدم تبقى منفصلة عن اعتماد الخدمة. لا نسخ بيانات أو أسرار بين السحابة وVPS.
- منح العام المغلق الجديدة لكل مستخدم مسمى (عرض/تعديل)؛ إلغاء المنح المبنية على الدور مدقق، ويشترط فحص عددها وحفظها قبل أي تطبيق. حفظ العقارات للمالك فقط والقراءة عبر maint_school.view؛ الفحص الداخلي للخدمات لحساب الخدمة، والواجهة للمالك فقط. اختبار الاستعادة مع الشبكة مغلقة وcron معطل؛ لا تغيير لدور Push أو MCP أو خدمات التكامل القائمة.

- تقويم مستندات HR: ترجمة أسماء الأشهر والأيام والتلميحات فقط؛ صلاحيات المستندات ومصدر التواريخ والتحقق unchanged.

## 2 ديسمبر 2026 — مستلم العهدة ومالك المنصة (بيئة الاختبار)
- مستلم العهدة: أي موظف نشط في المؤسسة، دون اشتراط صلاحية «العهد والمشتريات»؛ استلام العهدة لا يمنحه أي صلاحية في القسم. الطالب وولي الأمر لا يستلمان.
- مالك المنصة: بلا حد اعتماد، ويراجع ويعتمد ويسجّل الدفع حتى على ما قدّمه بنفسه (عهد، مصروفات، طلبات عهد، طلبات صرف)، ويُعامل كمدير النظام في صلاحيات المدارس وتقييم الأداء ومراجعة البلاغات. مدير النظام وبقية الموظفين تبقى عليهم قاعدة عدم اعتماد طلباتهم.

## 2 ديسمبر 2026 — الحوالات البنكية وبنود طلب الصرف (بيئة الاختبار)
- الحوالة البنكية: يسجّلها من له صلاحية التحصيل فيتغيّر الرصيد ويصدر السند فورًا؛ مراجعتها (تأكيد أو رفض) لمن له صلاحية الاعتماد في حسابات الطلاب. الرفض يلغي السند ويعيد الرصيد. بقية طرق السداد بلا مراجعة.
- طلب الصرف: المراجع نفسه يعلّم كل بند معتمدًا أو غير معتمد؛ لم تتغير صلاحية أحد.

## 4 ديسمبر — إتاحة نماذج الإشراف (الاختبار فقط)
- إدارة إتاحة الإصدار المنشور: مدير النظام أو مفوض النماذج الحالي فقط؛ المدارس من المؤسسة نفسها والمفعلة.
- التعبئة: أدوار مختارة، مع بقاء إسناد المشرف الساري وهوية المعلم وحدود المدرسة؛ منع المدرسة غير المختارة من الخادم.
- المراجعة والاعتماد: اختيار منفصل لمدير المدرسة/مدير النظام/مفوض الاعتماد؛ عدم اعتماد المنفذ عمله. المراجع يعيد السجل للاستكمال، والمخوّل المختار وحده يعتمد.
- الإتاحة محفوظة منفصلة عن القالب المنشور؛ صلاحيات السجلات القديمة لا تتغير. جدول sv_form_access محمي بلا سياسات مباشرة عمدًا، والإجراءات العامة تتحقق من الهوية والصلاحية؛ تنبيهات هذا النمط مقصودة وليست وصولًا مفتوحًا.

## 4 ديسمبر — أثر نواتج التعلم: فرق الدرجات في اللوحة والتقرير (الاختبار فقط)
- لا تغيير في الصلاحيات: لا منح جداول، ولا أدوار، ولا memberships، ولا تعديل في `_sv5_scope` أو `_sv4_lead`. `private.sv5_dash` أضاف فقط فرق الدرجات الرقمي لصفوف مؤشر «الأثر” من لقطة المقارنة المحفوظة في الإجراء.
- اللوحة والتقرير المنزَّل يستمدّان نص الحالة من دالة واحدة، فلا يختلفان فيمن يُحتسب أثرًا.
- مساعد تنظيف المؤسسات التجريبية `_purge_test_org` (service_role فقط) وحارس `private._sv5_log_guard`: يسمحان بالحذف أثناء تنظيف مؤسسة تجريبية معتمدة فقط، ولبصوف تلك المؤسسة فقط؛ كل جلسة حقيقية تبقى ممنوعة من تعديل أو حذف سجل الإجراء.

## 4 ديسمبر — النتائج المعيارية (نافس/القدرات/التحصيلي): رحلة اختبار بلا تغيير صلاحيات
- لا تغيير في الصلاحيات: لا منح جداول، ولا أدوار، ولا memberships، ولا تعديل في `_sv5_scope` أو `_sv4_lead` أو سياسات الملفات. الأنواع الثلاثة كانت مقبولة في `sv5_measure_save` من قبل؛ هذه الجولة اختبرتها فقط.
- المقياس المعياري يظل `origin='external'` ولا يُبنى من اختبار في النظام (`sv5_measure_from_test` يقبل الأنواع المدرسية وحدها)، ونتائج `origin='system'` لا يقبل الاستيراد استبدالها.
- اللوحة لا تعرض إلا ما يقرؤه المتصل نفسه: مقياس في مادة خارج إسناد المشرف لا يظهر في لوحته ويظهر في لوحة المالك — القاعدة قائمة ولم تُعدَّل.
- additions: `scripts/sv-lo-std-e2e.ts` و`scripts/sv-lo-std-journey.py` (اختبار فقط)؛ لا ملفات إنتاج جديدة.
- 2026-12-05: pc_disb_finalize is system-manager only and needs _pay_date; new pc_disb_commission (accountant: reviewer/payer, not approver/creator).

## 5 ديسمبر — الزي المدرسي (الاختبار فقط)
| الدور | إدارة الزي | عرض الزي والصور |
| --- | --- | --- |
| مدير المدرسة / مدير النظام | إضافة وتعديل ونشر وإيقاف ضمن المدرسة والعام القابل للكتابة؛ الصفوف من تخصيص المدرسة والعام والمرحلة فقط | كل الحالات والصور داخل نطاق المدرسة |
| ولي أمر موثق `can_follow` | لا | المنشور فقط المطابق لمدرسة الابن وعامه ومرحلته وصفه في القيد النشط؛ المسودة والموقوف والصف الآخر والابن غير المرتبط مرفوضة |
| بقية الأدوار / مدرسة أخرى | لا | لا |

- جداول الكتالوج بلا قراءة أو كتابة مباشرة؛ كل الإجراءات عبر `uniform_*`. الصور في `rikaz-files` وتخضع لـ`can_read_file` بالقاعدة نفسها. النقل الداخلي لا ينسخ زيًا: القراءة تتبع القيد النشط الجديد بعد سريانه.

## 5 ديسمبر — تنظيم شاشة القبول
- تغيير عرض فقط: «طلبات القبول الخارجية» و«طلبات القبول الداخلية» تحت «طلبات القبول»، والداخلية تتفرع إلى «الطلبات الصادرة» و«الطلبات الواردة»؛ لا تغيير للأدوار أو RPCs أو السياسات.
- مدير المدرسة المرسلة يرى سجله في الصادرة، والمستقبلة في الواردة؛ تحقق المتصفح على المدرستين والكمبيوتر والجوال (4/4)، مع فتح معرّف الطالب نفسه. عناوين طلبات ولي الأمر والإعدادات تتبع القسم المحدد.

## 5 ديسمبر — إدارة تكامل أجهزة البصمة (الاختبار فقط)
| الدور | إدارة الربط | سجلات الحضور والتقارير |
| --- | --- | --- |
| من يملك إعدادات الحضور (مدير النظام أو من يُمنح) | بطاقة «أجهزة البصمة» في «التكاملات وواجهات API ← الخدمات المتصلة»، أو «إدارة التكامل» من صفحة الحضور — نفس RPCs ونفس التحقق | نعم |
| بقية الأدوار | لا: شاشة التكاملات لمالك المجموعة، وadms_overview يرفض بـ_adms_ok | حسب صلاحياتهم |

- النقل تغيير موضع فقط: لا صلاحيات جديدة، والمفاتيح تبقى في إعدادات المنصة ولا تظهر قيمها في الشاشة أو السجلات.

### 2026-12-05 — حراسة تحديث VPS
استعادة الترميز والخطوط وعميل البيئة لا تغير صلاحيات. حراسة النسخة ترفض تغيير مصدر ترحيلة مطبقة وتمنع اتصال متصفح VPS بقاعدة الاختبار. لا نسخ لأسرار البريد المدارة في Lovable أو تفعيل لإرسال/أجهزة أو إعادة طوابير تاريخية في الاختبارات؛ المقارنة تحفظ فروق الصلاحيات المعتمدة لكل بيئة.

### 2026-12-05 — مراجعة سندات القبض (الاختبار فقط)
- تغيير عرض المراجع فقط؛ لا منح أو تعديل صلاحيات أو سجلات مالية تاريخية. السند الآلي يخفي مصدرًا بشريًا، واليدوي يحتفظ باسم المحاسب من النسخة المحفوظة. اختبار يدوي بحساب محاسب مستقل وطالب له ارتباط ولي أمر موثّق؛ لا إرسال أو دفع فعلي أو نشر.

### 2026-12-05 — إضافة ربط جديد (الاختبار فقط)
- زر الخدمات المتصلة يعيد استخدام إعدادات مقسم/واتي/البصمة، ولا ينشئ صلاحية جديدة. الربط المخصص يستخدم api_key_save والكتالوج والنطاق نفسه؛ القراءة والأحداث والاستقبال لا تمنح حقولًا أو مدارس خارج الإعداد.
- المعلم مرفوض في القائمة والحفظ والتعديل والمستكشف؛ مدرسة ب مرفوضة بمفتاح مدرسة أ. تنفيذ تجربة قبول من البطاقة محصور خادميًا بقاعدة czoaudsfbinpkwqsmhrd، ومالك المفتاح، ومورد admissions وحده؛ _api_call يراجع النطاق والحقول والتكرار. مفاتيح الواجهة لا تعرض قيمة السر إلا مرة واحدة عند إنشائه.
<!-- Release review 2026-12-06: test-payment UI and custom-admissions acceptance gates use the actual configured Supabase URL, never the public project-id label. Unsupported environments render no guardian payment action, simulator controls or credential-entry form. Existing server/RPC authorization remains unchanged. -->
- Optional gateway configuration is forwarded only when present; production display gates and all server/RPC permissions remain unchanged by the type correction.
- Test-tool presentation is a build boolean, not a client URL comparison or authorization input. The exact server URL check, RPC/RLS checks and production-output isolation guard remain mandatory. CI now verifies the production-target build in network-none with a dummy key.
# بوابات الدفع الإنتاجية — 6 ديسمبر 2026

- إعداد البوابة والمدارس والافتراضية: مالك المجموعة فقط، مع تفعيل قسم integrations ونطاق مدارس المجموعة.
- إنشاء طلب الدفع وقراءة إتاحته: ولي أمر مرتبط بالطالب فقط؛ لا صلاحية تحصيل.
- حفظ الاعتماد وفحص الإثبات والتأكيد المالي: دوال الخدمة فقط بعد تحقق الخادم؛ لا امتيازات مباشرة على جداول pg_* للمستخدم أو الزائر.
- تفعيل المدرسة يحتاج اختبار اتصال وإثبات دفع من المزوّد لنفس revision؛ فتح الرابط أو إدخال حالة نجاح من المتصفح لا يمنحان الإثبات.
- أصل عودة الدفع إنتاجيًا مثبت في إعداد الخادم RIKAZ_PUBLIC_ORIGIN؛ لا سلطة لمعامل عميل أو ترويسات Forwarded لتغييره.
- إنشاء طلب المزوّد يطابق revision واعتماد البوابة مع نية الدفع قبل claim أو اتصال خارجي، للحماية من تغيير الإعداد المتزامن.
- Lovable يحتفظ بالمحاكاة وSQL الاختبار؛ ترحيلة دعم الإنتاج خاصة بـVPS، ولا أسرار أو بيانات مستخدمين منسوخة بينهما.

## 2026-12-06 — Parent requests menu alignment (test only)
- Parent requests now follow admissions directly in the authorized school menu; visual alignment only, with no role, RPC or RLS changes. Guardian navigation remains unchanged.

## 2026-12-06 — Transport menu simplification (test only)
- Transport follows parent requests with the same subitem styling. Its buses, allocated students and subscription requests remain page tabs only. Existing authorization unchanged.

## 2026-12-06 — Registered-student bus placement (test UI)
- Transport adds a registered-student name picker scoped to an authorized school; student reads remain RLS-bound. `sf_get.caps.transport` gates opening the existing subscription dialog, and `sf_transport_save` remains the only existing write authority. No grants or database changes.

## 2026-12-06 — Unified internal section appearance
- Supervision, admissions, transport, parent requests and integrations use the same section tile control; existing internal tablists and labeled section navigation inherit the same page-scoped styling. All role filtering, selected URL destinations and action permissions remain with their original callers; no database or permission changes.

## 2026-12-06 — Transport add-student placement
- «إضافة طالب» is displayed only in «الطلاب المسكنون»; existing school scope, capability checks and subscription RPC permissions remain unchanged.
- Release review 2026-12-08: `cr_campaigns`, `cr_responses` and `cr_events` are RPC-only at both the ACL and RLS layers. Migration `20261208052710` removes inherited PUBLIC/anon/authenticated table grants, including TRUNCATE/REFERENCES/TRIGGER. Existing scoped RPC grants and service_role access remain unchanged; no other tables, roles, policies or rows are modified.

- Banking accounts (phase 02): org owner adds/edits via bank_account_save; finance viewers (student_finance.view) read masked accounts of their branch via bank_accounts_list; nobody reads bank_* tables directly; ingest service-only.
- Banking admin (phase 03): /app/banking for org owner only (overview, banks, accounts, legacy migration, connections, sync, audit); global SNB/RJHI editable only by platform admins; accountant keeps masked read via bank_accounts_list; guardians unchanged.
- Banking reconciliation (phase 04, test only): /app/bank-reconciliation is independent of academic years. Owner has full access; every other staff member needs explicit bank_reconciliation.view for read and bank_reconciliation.import for preview/import, scoped to branch or org. Principal/accountant/teacher/guardian/student receive neither by default. Import never pays, issues receipts, matches/approves automatically, allocates money or changes student balances. Private statements/logos have no direct Storage read; global templates are platform-admin only.

- 2026-12-09 (banking phase 06, test only): new explicit bank_reconciliation grants match_view, match_run, match_confirm, match_reject, match_unconfirm, txn_classify, payer_view, payer_verify (branch/org, no role defaults; owner full). Matching settings are owner-only. Guardians see only their own claim status (incl. «بانتظار الاعتماد المالي»), never scores, other candidates or hashes. Confirmation never pays, issues receipts or changes balances.
- 2026-12-09 (phase-seven isolated development): staged financial RPCs check explicit financial_view/financial_approve/financial_reject/financial_reverse grants before replay, with no principal default or direct authenticated finance writes. Original perm_allows/sf_collect/sf_transfer_submit entry-point ACLs are mirrored locally; internal role helpers remain inaccessible. Functional preflight 14/14 and actual synthetic approval/replay/failure/concurrency checks pass. School financial/settlement route access mirrors each specific grant. These RPCs are NOT installed on the connected backend; readiness is closed. Full recovery, reversal, trusted settlement approval and browser acceptance remain incomplete.

- Bank connections (8.5): connection settings, secrets, certificates, IP lists, tests, enable and suspend — group owner (مدير النظام) only; platform-wide bank halt — platform admin only; no other role sees connection data.
- Bank notifications (8.6): no user role receives or reads deliveries or refusals; only the server route saves them for the connection's own group, and accepted transactions follow the existing reconciliation/matching permissions.

- Bank synchronization (8.7, test only): group owner requests pulls, manages schedules and explicitly resumes jobs, reads paged safe jobs/events/accepted/refused/alerts via RPCs; platform halt stays platform-admin only. All worker tables and internal sync functions are service-only (no inherited user TRUNCATE/REFERENCES/TRIGGER). Accountant/guardian permissions and all payment/receipt authorities are unchanged.

- Banking VPS preparation (8.8): no new browser capabilities or table grants. Gateway/worker use the same service-only banking RPCs; owner, accountant and guardian authorities remain unchanged. Runtime credentials are encrypted by systemd and never exposed to browser or logs; VPS operators may stop services but do not gain app role authority. New catch-up SQL is staged, not installed on the shared test/production backend.

- Banking 8.9: catch-up installed on test after a fresh read-only backup; VPS uses an eight-function NOLOGIN/NOBYPASSRLS role with no table grants via typed TLS PostgreSQL calls, never a broad service key. Existing hosted service authority remains unchanged. Role/parallel/identity tests pass; original finance SHA-256 before/after/cleanup identical. Why: a client RPC allowlist does not limit a stolen service-role key. Final A001–A100 report preserves partial/cloud/PITR/real-VPS/bank blockers and stops before phase nine.
- Final 8.9 local-only: bank_finance_prepare/candidates/unmatched and bank_claim_attach/late_claims require financial_approve on the transaction school; settlement accounts require settlement_view. Original guardian-child approval rules remain, and accountant-selected students need same-school obligations plus revision checks. Late proof only links already-posted entitled collections, no money or receipt writes. Family summary reads only its verified claim children; tables remain RPC-only with no authenticated direct grants. None of these development-only SQL changes is activated on the shared test/production backend; capabilities remain server-controlled.

- Cloud 8.9 partial: financial RPCs require existing owner/delegated actions plus exact private school/MOCK-account scope and closed readiness; private scope is operator-only. Guardian proof accepts only explicitly scoped MOCK accounts while retaining verified-child/Auth/Storage checks. bank_finance_verify requires financial_approve; VPS role never receives finance authority.

- Final cloud8.9: accountant operation verification requires server financial_approve; guardians read actual entitled late-proof collection summaries regardless of submitted claim status. Returns keep same scoped authority and confirmed unconsumed evidence. Worker has no finance authority; original scopes remain closed.

- SNB phase-nine preparation: no new browser capabilities, RPC grants or account activation. The independent adapter rejects production, mismatched connection types and all unapproved services/notifications. Offline RSA helpers and evidence assessment grant no authority and never change the existing closed readiness/MOCK scopes; accountant/guardian permissions remain unchanged.
- SNB continuation: protocol/factory injection is internal isolated-test code only; public routes do not accept protocol objects. Default registry SNB remains closed and XML ACK occurs only after the existing guarded ingest. No grants, RLS changes, new finance authority or real-account activation; the standalone TLS lab only accepts loopback.

- SNB ISD continuation: exact documented decoders and client-header/signing helpers remain behind internal isolated factory only, not a public protocol selector or live adapter registry. No new permissions, RLS/RPC grants or account activation; account scope checked explicitly, virtual IBAN is not substituted and sensitive personal XML fields are not persisted in normalized raw. Existing accountant-only financial approval and guardian entitlement remain unchanged.

- Phase ten RJHI: the default registry adapter rejects production and all unconfigured services; a private isolated contract accepts only labeled Rikaz fixture data and cannot be selected through public request input. No new permissions, tables, RLS/RPC grants or account activation; account/currency checks precede shared ingest and no finance RPC is called from notification/sync. Owner configuration, one-time Vault tickets, accountant-only approval and guardian entitlement remain unchanged. Synthetic ACK/coverage is not bank acceptance or settlement authority.
# مراجعة الربط البنكي المعزولة — 2026-12-10

`bank_*` و`verified_payer_accounts` تبقى RPC-only. تصحيح ACL المحدود يزيل الوصول المباشر للأربع جداول والتسلسلات البنكية دون توسيع صلاحيات أي دور. عامل الاختبار يحصل فقط على هوية مستقلة بعضوية `rikaz_bank_worker`؛ التشغيل المالي واتصالات الإنتاج يظلان مغلقين.

تصحيح reverse يحترم المنح الحالية داخل النطاق المالي الاصطناعي المهيأ وحده دون تغيير `_sf_ok`. اختبارات SQL المعزولة ترفض principal دون المنح والجلسة الغائبة، وتثبت التفويض القديم عند غلق النطاق. الإثبات المتأخر يربط سند المستحق فقط دون منح ولي الأمر صلاحية المحاسب.

## 2026-12-15 — مسار حساب محاكاة مالي
إنشاء حساب محاكاة متاح لمدير النظام فقط داخل واجهة بيئة الاختبار، ويثبت بنك MOCK والعلامة الاصطناعية والخفاء عن أولياء الأمور. الحفظ يعيد استخدام `bank_account_save` الذي يتحقق خادميًا من ملكية المجموعة ومن أن الحساب اصطناعي وبنكه MOCK؛ لم تُضف صلاحيات أو منح أدوار جديدة، ولا يُنشأ اتصال بنكي أو مسار إرسال خارجي. `bank-access-e2e.ts` يثبت رفض المحاسب، وصفر حركات واتصالات، وحظر كل الاتصالات الشبكية خارج مشروع الاختبار (44/44).
# Stage three operational recovery boundary (2026-12-11)

Production recovery snapshots are root-only and encrypted outside Git. They do not
grant any application role additional capabilities. The guardian proof upload and
accountant approval acceptance used the existing RLS/RPC permissions and independent
synthetic sessions; another organization was refused proof access. No live bank or
Wafeq permission, account, test scope or finance-ready row is enabled by this release.

### SNB ISD 7269 test connection and certificate custody — 2026-12-12

- Existing org owner/platform authority alone edits connection profiles, obtains tickets, requests CSRs, installs certificate pairs and enables a tested current revision. School/guardian roles cannot use these controls.
- `bank_certificate_requests` is RLS enabled with no PUBLIC/anon/authenticated table grants; the owner RPC returns public CSR/status only. Internal CSR/private-key RPCs remain service-only. Generated private keys never return to the browser.
- The gateway/worker retains the eight typed RPCs and no direct financial or bank-table rights; no new role or membership is granted. The limited automatic worker excludes old queues and simulator configurations.
- The relay accepts only authenticated, current, linked-account, RSA-signed MT940/MT942 reads. It cannot route payments, arbitrary URLs or production requests. Existing accountant confirmation and sf_* finance authority remain unchanged.

Legacy SNB API draft conversion is presentation-only; the same owner save RPC, revision invalidation and activation checks remain authoritative.


Production SNB configuration (2026-12-12): only the organization owner/platform admin may save that organization’s production profile, request secret/CSR tickets and install matching certificates. Configuration permission is independent from transport approval. Teacher/accountant/foreign-org identities retain no bank-connection setup authority; direct bank/Vault tables remain inaccessible. The separate worker has eight typed RPCs only; no finance/table grants or service key. Real production test/enable/notification/sync remain closed pending separate operational approval.

Production bank OS access: executable code directories are root-owned 0755; secret configuration stays 0700/0600. Nginx has search-only access to the new runtime directory and read/write on its socket, with no new group memberships or credential access. Worker database grants remain exactly the previously reviewed eight RPCs.

## Intelligence phase 2 — 2026-12-13 (test only)

`intelligence` exposes ten capabilities through the existing owner-only `perm_apply`/templates: view, indicators, run, create, simulate, review, approve, manage, export, stop. Owner retains full organizational authority; staff have no new base permission. Live school membership, school/org/year validation and section availability apply on every RPC. `people_family`/`staff_view` and academic-section permission remain independently necessary for aggregate sources. Saved result/linked-study/scenario/export re-checks current source access; denied users cannot read the underlying run/study/scenario/audit tables. Approved versions and audit are immutable. No student, finance, banking, automation or Sanad write capability is added.

### Intelligence phase-two continuation — 2026-12-13 (test only)

Decision criteria weights total 100%; scored alternatives and sensitivity use the checked study reader plus pure invoker evaluation. Current-study edits create immutable revisions; editing an approved study invalidates only current approval and retains historical events. Study create/review/approve/export stay distinct. Algorithm versions are immutable; management creates/tests/submits/activates, review returns, approval approves a tested reviewed version, stop pauses/suspends/resumes a single algorithm. Central stop remains. New lifecycle/controls and existing scenarios have no direct authenticated writes; source/organization/school/year authority is unchanged. No general query-cancellation permission, external AI, finance, bank or automation write authority is added.

### Intelligence package-three gate work — 2026-12-13 (test only)
No role, source permission, operational write, lifecycle or cancellation privilege changes. Forecast fitting/holdout calculations reuse a materialized typed series; immediate execution omits the large input while the checked saved reader preserves it. Intelligence-only budget indexes do not alter quotas. All financial/banking/automation functions and policies remain outside the change scope. Full package expansion remains gated by measured performance, core-operation protection, security and rollback.

### Intelligence recovery checkpoint — 2026-12-13 (test only)
No permission, role, source access or worker grant changed. The pre-existing service-only sandbox retirement removes only registered synthetic memberships and deactivates that fixture; Auth API bans only its exact 22 registered test identities. Historical audit/engine rows remain. Per-user session consent is not bypassed; global revocation and new load acceptance remain blocked.

### Intelligence engine removed — 2026-12-13 (test only)
The `intelligence` section, its ten capabilities and all direct grants no longer exist; no other role or permission changed.

### Wafeq phase-two connector — 2026-12-13 (test only)
Only the organization owner/platform admin manages Wafeq credentials, organization/school mappings and administrative approvals. The new `wafeq` catalog section supports explicit view/sync/reconcile grants; it grants no connection management or financial posting. Delegated accountants see only the Wafeq workspace, not the rest of integrations. Direct authenticated access to all ten wf tables is denied; RPCs recheck identity, organization and scope. D01–D23 remain unapproved, the worker and financial posting are disabled, and no sf/bank/fin authority changed.


### Wafeq phase-three previews — 2026-12-13 (test only)
Owner alone stages trusted financial-source snapshots and runs synthetic simulation. Branch delegates read only authorized-school operations/findings; shared contact/reference sync needs org-scoped authorization and no audit/secrets are exposed to branch delegates. student_finance.approve is an independent explicit branch/org grant checked by _sf_ok and existing sf_transfer_decide; it never grants collect. All internal _wf helpers are service-only. Live tests: 36/36, source revocation and 2,000-row school isolation included; real posting and worker remain disabled. Five intentional guarded authenticated SECURITY DEFINER API flags remain documented, not suppressed.

### Wafeq phase-three completion v2 — 2026-12-13 (test only)
Owner technical access remains /app/integrations?tab=services&svc=wafeq; accounting access moves to /app/finance?v=wafeq, separately guarded by wafeq.view for delegates. Student_finance.view is not implicitly granted. Credentials, mapping/policy writes and simulation remain owner-only. Original five guarded APIs retain their checks; wf_checked_call adds fixed-call/subtransaction durable refusal audit without accepting actor IDs from clients. Internal event/recovery helpers remain service-only. SECURITY DEFINER warning for the facade is intentional and reviewed, not suppressed; total linter 1651 (1650 pre-existing, including five Wafeq APIs). RLS suite 96/96; live delta 9/9 plus 36/36 original suite; browser delegate isolation 5/5.

### Wafeq phase-four safety work — 2026-12-13 (test only; NOT ACCEPTED)
External reference/OAuth access now requires deployment-owned expiring approval bound to Demo connection revision, official organization, approved resource and exact OAuth origin on the test backend. No approval was installed. Existing actor/org/branch checks remain; each network page and cache action rechecks connection state. Atomic database page fencing and token-refresh serialization remain unfinished and block external enablement. Financial gates, roles and grants unchanged; HTTP write-contract exercises moved to test support. Independent-user scoped reads and owner/delegate browser tests do not prove worker or accounting acceptance.

## 2026-12-13 — Wafeq Phase 04 v2 security and worker preparation
Owner-only authenticated server actions approve/revoke expiring reads and manage optional Webhooks. Internal approval/reference/refresh/signing/event/real-worker RPCs deny anon and authenticated execution; the handler supplies the verified actor. Shared school permissions remain unchanged. Reference commits bind approval UUID, revision and organization while holding the connection lock. Financial posting remains hard false; the installed real transport grants no execution authority. Original RLS suite 96/96; database security26/26; local replay+snapshot71/71.

## 2026-12-13 — Wafeq Phase 04 v3 partial checkpoint
Journey staging/dependency/sync helpers remain service-only and actor/org/connection scoped; browser roles and student-finance grants are unchanged. Simulation still cannot set official wafeq_id or enable posting. Only the multi-child alternate-provider path passed 13/13; full RLS/security/browser regression was not rerun in v3, so no new security acceptance is claimed.

## 2026-12-13 — Wafeq continuation, test only
Atomic _wf_stage_journey and fenced event completion remain service-only; both source and planned staging recheck actor, organization, source hash and school. Existing owner-only mapping writes validate original invoices/credits/bills and journal accounts against the selected connection. Economic-fact representation locks prevent preparing one procurement expense as Bill and Expense across requests. No new role, student-balance, bank or external-posting authority. RLS96/96 and database security26/26 passed; isolated71/71 covers the prior chain, while new atomic/fencing functions have live synthetic checks.

## 2026-12-14 — Wafeq OAuth organization discovery
No role, grant, schema or financial authority changed. The existing owner-approved expiring organizations/OAuth read scope remains the only authority for actual discovery. An empty provider result cannot be approved or selected and leaves the connection pending; tokens stay encrypted and financial posting/sync remain disabled.
# 2026-12-14 — Verification image input

Including the existing isolated public-data restore helper in the verification image grants no application, database, Wafeq, banking or MCP capability. The two restore tests retain their existing rejection and typed-row/FK checks; production credentials and networking are not provided to verification containers.

2026-12-14 Wafeq localized reference labels: display normalization adds no role, grant, schema, RPC or financial authority. Existing owner-only management, expiring read approvals, resource scopes and connection identity checks remain unchanged; reference IDs stay the mapping values.

Serving the existing Wafeq logo as a public static SVG adds no connection, synchronization, credential, financial-posting or banking authority.

2026-12-15 release replay correction: the already-applied synthetic Wafeq acceptance fixture remains source- and ledger-verified, is excluded from VPS replay, and is replaced by a no-op only in empty-schema cloud QA. No application role, grant, policy or financial authority changed.


## 2026-12-14 — Wafeq phase 2 corrections and posting report
- Existing `student_finance.approve` remains required for an approved-session correction; opener and closer cannot correct their own session. No new base role grant.
- Only the org owner/platform admin may stage the correction's blocked journal preview, and only for the designated Dahia girls test school with the connected posting-disabled test connection. The authenticated server path checks owner membership, then the service-only RPC rechecks the verified actor.
- `student_finance.view` remains sufficient for the posting report. The server path checks `sf_can(view)` and the service-only report rechecks school/org/section and actor scope. No credentials or financial-send authority are exposed.

## 2026-12-14 — Extra-fee tax and opening receivable corrections
- No new roles/grants: existing owner-only mapping save with explicit approval, connection/school scope and audit remains authoritative. Separate tax.extra type mappings use the existing tax category and catalog. General revenue account approval never authorizes an inferred type tax. Internal mapping-needs helper remains service-only.
- Opening-receivable shortcut in existing account/customer editors adds discoverability only, not new financial or external-send authority.

## 2026-12-14 — Current phase-two worker fixes
- Owner per-outlet execution uses existing is_org_owner authority, not a new role/grant; staff still require the explicit outlet user list, financial collect permission and permitted active method. Audit records the actual actor.
- Synthetic staging is authenticated, connection-manage checked twice, test-backend/connection/school/student scoped, financial-posting disabled. Pending bank collections cannot stage payments without accountant approval; terminal failures cannot be reclaimed. No permission bypass for refunds or official original documents.

## 2026-12-15 — Financial test-path linking
- bank_account_test_path and bank_account_test_path_set require a real authenticated org-owner/platform-admin session; accountant, principal, anonymous and other-org callers cannot manage the scope. Both resolve org/school from the stored account, never browser input.
- Linking accepts only active synthetic MOCK accounts on the authorized test database, records actor and deduplicated audit changes, and never updates bank_accounts, bank_connections, financial permissions, global test readiness or Wafeq posting flags.
- Explicit owner_authorized scopes support the approved shared test database without classifying student data by flags or registering the entire school as a sandbox. Existing account-specific MOCK and financial-action checks remain authoritative. Verified by 14 targeted server checks and the signed-in edit-dialog save/reload journey.

## 2026-12-15 — Banking list scope recovery
- Listing/reset/refresh continues to use owner-checked bank_admin_accounts with the selected organization; no automatic cross-group lookup or role grants. Organization changes remount banking sections to discard prior filters/dialogs. Reset is read-only; test-path authority and real-account restrictions are unchanged.

## 2026-12-15 — Existing invoice reconciliation
- Administrative reconciliation is explicitly restricted to the approved test connection/operation, unique verified provider ID and unchanged accounting source. No user permission, role or posting flag is changed. Saved identity is not full payload acceptance: custom-field differences retain needs_review and payment dependency remains blocked.
- Existing wf_operations_list preserves the same view authorization and only adds saved provider status; no provider credentials or response payload are exposed.

## 2026-12-15 — Guardian fields on one approved test invoice
- Owner-authenticated correction uses actual session userId and service-only _wf_invoice_fields_claim/_authorize/_finish, fixed existing invoice identity, test connection, active MOCK scope and per-request fenced owner checks. Delegated readers cannot trigger it.
- Provider writes are only missing SALES TEXT definitions and custom_fields PATCH on that draft; no new invoice, payment, posting, source balance or real bank-account change. Nil identity, stale lease/fence/revision, incomplete readback and incompatible/duplicate definitions are refused.

## 2026-12-15 — One existing invoice finalization
- Only an authenticated current system manager can finalize the fixed linked test invoice through the server action. The service-only claim/authorize/finish helpers require the existing owner MOCK execution scope, exact test connection/provider organization, live fence/revision and unchanged 250/32.61/balance250 evidence. Anonymous/delegated/other-operation callers have no grant.
- Finalization changes only the provider document status; balanced journal readback is required for recording verification. It neither creates a new invoice nor pays it, grants financial authority, alters real bank accounts, opens general posting or invokes tax reporting.
- Existing saved-payment dispatch additionally rejects draft originals, wrong 250-SAR allocations, incomplete duplicate searches and any previous invoice allocation. Unknown recovery remains read-only. 33 targeted tests passed; live owner execution is unavailable to the agent.

## Dec15 phase-two historical document and supplier-read boundaries
- Owner: explicit current-connection supplier GET/search only in the new independent panel; no supplier/customer creation or inferred linking. Reference/preview/saved-link actions retain existing authenticated RPC authority.
- Historical student documents: _wf_p2_document_branches is service-only; owner/verified own-child family see only matching-contact approved branches in the same org. Staff branches require student_finance.view in that school; current-school authority alone never authorizes historical source preview. _wf_p2_source retains original school and its own registration/collection preview requirements.
- Payments have no assumed branch/status: match the verified child contact and every invoice allocation against the authorized visible invoice set, reject private/mixed/advance payloads; family additionally requires a provider journal. Every list/detail/download rechecks current authorization and consent, family sees no DRAFT/FINALIZED invoice or credit. Invoice PDF stays official-only, unsupported other downloads remain explicit.
- Service coverage is owner-only read of actual offered grades/recorded transport and verified item identities. Filters do not approve or save links. Invoice numeric line discounts survive validation, but no real send/posting authority is added. Original header-discount credit amounts stay blocked pending proven allocation.


## Dec15 canonical C-Smart phase-two continuation
- Owner only: explicit all-student canonical-reference sync/readiness aggregate and confirmed actual contact create/legacy missing-reference repair on the already approved demo connection. Provider contacts.write is independently checked; read consent alone grants no writes. Durable claims are never reclaimed or re-sent automatically.
- Existing delegated registration/reference rights remain unchanged; both save facades verify exact canonical students.csmart_no and preserve the existing address field. Family has no creation/sync/readiness access; official invoice/credit/payment reads keep their existing child/contact/historical/allocation fences.
- Private wf_phase2_contact_runs and new helpers have no direct anon/authenticated access; service-only helpers keep owner/session authority and current organization/revision checks. Successful attempts require an existing verified customer link; simulations cannot create that evidence.
- Automatic canonical binding applies only within connected demo organizations; exact existing numbers are immutable and group-wide conflicts/reserved values are refused. No new financial, supplier-write, general-posting or production authority. Service-save success now requires exact persisted-dimension readback.

## Dec16 direct phase-two automation and item/supplier execution
- New-student automatic contacts run only through the existing live owner/read-approval/test-connection fences and the allowlisted demo connection; outbox, item attempts and supplier attempts are service-only with no direct authenticated/anon table or helper access. Unknown writes stay review/unknown and never auto-resend. No existing student was backfilled.
- Course-item creation and registered-supplier creation require the authenticated organization owner plus explicit confirmation and current demo connection authority. Course service links additionally require an actual approved sf_extra_fees row, exact item/account417/15%VAT proof and existing approved branch. These paths create no invoice, payment, credit note or general-posting authority.

## Dec16 phase-two role acceptance and temporary-fixture cleanup
- Real owner/delegated-staff/guardian checks against the connected demo provider: owner read+preview, staff read+preview without discount/reference authority, guardian own-child read only. Guardian preview, outsider read, other-child read and cross-document download were denied. Real student-linked reads returned0 documents; family display of an actual student DRAFT remains unobserved, while the existing DRAFT/finalized/other-child filter tests pass.
- Four temporary test users, their memberships/grants/platform-admin entry and the additional temporary guardian link were deleted after acceptance. The real student, original guardian link, verified Wafeq contact and isolated simulation evidence remain. No permanent role/grant/policy or posting authority changed.

## Dec16 complete phase-two reference and persistence proof
- Existing owner/scoped registration link authority is unchanged. Lookup/preview scans all contact categories for canonical-number/identity collisions; it never sends provider writes. The final student proof rechecks the current canonical reference, national identity, previous link and custom-field definition before persistence.
- Student/supplier link success additionally requires exact persisted readback under unchanged connection identity. No new supplier/customer/financial write grants, no family DRAFT access, no general posting.
- Live provider owner-read diagnostics prove3 existing issued invoice reads/official PDF downloads only; signed-in application save/reload and student/family download acceptance remain unverified.

## Dec16 authorized billing-code and bulk service execution
- Only the existing owner-authorized demo contact execution may create/repair contacts. Billing code, external_id and the CONTACTS student-number field must all equal immutable C-Smart; any conflicting identity/reference stops the write. Unknown outcomes remain non-reclaimable and never auto-resend.
- Owner-only bulk service approval accepts only the explicit workbook stage/grade/transport structure, verifies the existing approved branch and exact current item, and rereads each persisted link. It grants no provider item/branch/price write, financial document, posting or delegated configuration authority.
- Missing address remains an invoice prerequisite only and does not disable the owner contact action. Actual first-contact provider/local readback and41 persisted service approvals are evidence; the remaining contact batch is still in progress at this checkpoint.
- Final authorized continuation:258 student contacts independently verified with exact triple identifiers and student identity,258 successful durable attempts and0 unresolved. Unknown outcomes recovered only by provider reads/reuse.41 approved services retained; no new permission grants, supplier writes, financial documents, general posting, branch/item changes or publication. Two incomplete students remain excluded.

## Dec16 native line-discount correction
- Native per-line percentage discounts no longer require a document discount account; the existing explicit discount capability and upstream approved-source mappings are unchanged. Family/staff/student permissions, realSendAllowed=false and financial_posting_enabled=false remain unchanged. Actual-source isolated save/replay used a temporary platform owner deleted immediately afterward; no permanent grant or provider financial write occurred.

## Dec16 evidence-only 2027/2028 academic continuation
- Existing organization-owner academic setup and assignment-approval paths were used; no role, grant, policy, student placement or timetable-publication permission changed. The new target timetable remains an inactive draft. Only three already-documented middle-school English courses/assignments and two existing teacher loads were copied, with server validation; no missing grade or subject authority was inferred.
- The later fictional-tuition/second-section request used the same owner-only setup path. It changed no placement or role authority and did not reprice the51 existing obligations. Arbitrary real-student grade assignment and fabricated remaining course/teacher plans were not inferred from the fee authorization.
- A subsequent explicit owner approval authorized synthetic grade distribution and subject/teacher planning. Placement still used the existing can_place_students-protected student_place path and assignment approval used decide_assignment; no role, grant or policy changed. Synthetic teachers have no user accounts, and the timetable remains excluded from publication except through the existing owner-authorized publish path.
- Timetable generation used the owner-authorized tt_gen_start/finish/apply sequence with input-hash freshness and per-slot server checks. The final630-slot draft passed tt_validate and remains inactive/unpublished; no publication or role authority was added.

## Dec16 phase-two statements and payment reads
- Student statement/document access remains scoped by `_wf_p2_authorize`, verified student contact, historical branches and live read approval. The resource-fence fix adds only official `journals` and `payments` GET reads; preview/reference resources and every provider write/posting permission are unchanged.
- Incomplete contact/branch/date/currency/amount scope returns an incomplete statement with no substitute zero balance. Real owner-scoped checks returned matched0.00/zero movements and paymentError=null/zero payments. No family draft access, supplier write or financial-document grant was added.

## Dec16 09:41 final pricing acceptance
- Existing owner-authorized D05 edit keeps the same policy ID and year scopes; no role/grant/outlet permission changed. Identity proof is still required for Saudi tuition, never inferred from number/name alone. General transport/extra VAT requires its approved service mapping but not citizenship.
- Mixed-pricing conversion retains per-student preview/discount authority and realSendAllowed=false. QA install identity is confined to a hash-pinned network-none container, financial ready=false; no live database or provider permission is added.

## Dec16 10:15 — Explicit existing250 payment approval
- Service-only `_wf_payment_once_requalify` and `_wf_payment_once_dispatch` accept only the existing approved payment/connection and current owner scope, retain the original failed attempt in immutable audit, and consume the approval once. A BEFORE UPDATE budget rejects sending attempts beyond the single approved additional attempt; read-only recovery can still advance its fence without another attempt.
- No authenticated/anon grant, role, student/customer/service link, collection, general-posting flag or publication setting changed. Real send used the existing scoped worker and existing verified receipt-save trigger. The legacy synthetic student's official statement/document view still refuses its unverified customer-link metadata; this read guard was not bypassed or widened.

## Dec16 10:30 — Existing receipt visibility and ordinary collection
- Owner-approved metadata-only repair verified the existing synthetic link from its succeeded payment, original collection/student, unique contact and issued invoice; only verified_at/wafeq_organization_id changed, with immutable wf_audit evidence. No contact/student identity, role or grant changed.
- Family reads retain contact/organization/historical-branch isolation and hide DRAFT/unsent FINALIZED. An issued PAID invoice with an official journal remains visible with its receipt. Statement reads expand only the accounts attached to the authorized student journal movements; no broader accounts permission was added.
- Authenticated recorded-collection handoff checks RLS student/collection identity and collect permission; bank-only approve permission can resume a reviewed bank collection. Existing Wafeq worker authority and the hard-false saved posting gate remain mandatory. No new public endpoint or general posting activation. Unknown responses recover by original request key/read only; a display/download failure never authorizes another collection.

## Dec16 11:23 — Collection method/outlet authority
- Method classifications/custom names remain owner-only via sf_method_save; used economic method identity locks once configured. Network/provider metadata never establishes a verified electronic integration or opens financial posting.
- Method-specific staff lists save through existing owner-only sf_outlet_save. Internal sf_method_access_save is service-only; sf_method_access has RLS and an explicit deny-direct policy. Selected employees must be active non-family members of the outlet branch (or group-level members). No existing current grants were changed.
- sf_my_channels filters active outlets to the requested branch and active compatible methods to outlet+method user authority; owner retains complete group authority. Collection insert rechecks branch collect permission and method-specific grant. Explicit incomplete channel IDs refuse rather than taking the legacy path.
- Confirmed ordinary methods need no accountant approval. Bank transfer review remains unchanged. Uncollected cheques/COD/deferred promises refuse before recording unless actual collection evidence is confirmed and referenced. Historical rows/verified gateway paths are unchanged.
- Original request payload remains immutable for sf_collect replay; method snapshot is separate. Existing saved250 is reused without another claim or provider call. General posting remains disabled.

## Dec16 11:48 — Independent collection acceptance fixes
- Method-only permission no longer grants all-method outlet membership. Runtime discovery and insert accept only the exact method grant, or existing general outlet membership subject to explicit method restrictions. Existing memberships are not rewritten.
- Existing owner outlet save rejects non-staff/cross-branch users, including retained users or method grants when moving an unused outlet. Group-level active staff remain eligible; owner authority and ordinary collect permission remain mandatory.
- Original-key positive recovery resumes only the existing authenticated recorded-collection handoff; no second sf_collect/transfer submission. Bank-only review, posting gate, receipt identity and current policies are unchanged.

## Dec16 12:00 — Reopened isolated collection-cycle acceptance
- Existing staff authorization and exact method/outlet rules are unchanged. Restored isolated sf_get returns the same committed request; linked guardian cannot collect and cannot read an unrelated child. Actual bank path alone creates review; no extra approval for cash/mada.
- Receipt and statement printing consumes only authorized frozen receipt/finance results; six isolated print-document openings are evidenced, not physical printing or a live authenticated provider issue. No permission, current grant or financial policy was changed.

## Dec16 16:46 — GitHub typing correction
- Explicit pagination URL types only; authenticated owner claims, per-request fences, student-contact identity checks and all financial permissions remain unchanged. No runtime or financial records modified.

## Dec16 16:55 — Synthetic fallback only
- No permission or policy changed. Shared payment proof retains exact student/contact/outlet/account/allocation and issued-invoice checks; synthetic provider acceptance remains false. Existing bank-only review and cross-child isolation acceptance were not rerun or bypassed.
- Desktop/mobile synthetic print controls use frozen scenario results; no privileged live session was fabricated and no actual financial operation was authorized by this test.

## Dec16 17:22 — Reload recovery and sections09/10 acceptance
- Collection recovery stores only a student-scoped transient request key plus uncertain/recorded state and the saved collection ID in the browser tab; it grants no role, read scope or write capability. Existing RLS/RPC checks remain authoritative. Submission fails closed when that transient recovery state cannot be stored; restoration queries the same authorized student+key and never creates another collection.
- New electronic-cheque/COD/deferred evidence tests and the1000/20/3/977 settlement cycle add no grants or policy changes. Actual five methods/outlet/grants/accounts/bank links were read only; all test fixtures rolled back. Bank review, owner setup, method-specific staff and cross-child rules remain unchanged.
- Mada150 and cash200 remain blocked by actual source/reference/account/period inputs. No financial send, contact/invoice/payment creation, general-posting activation, publication or VPS change occurred.

## Dec16 18:09 — Independent collection proposal
- Offline proposal grants no permission and creates no trusted identity/link/source. Existing owner, school, method, student-contact, issued-invoice, period and duplicate checks remain required at actual execution. Old150/200 and250 receipt are untouched; no new financial record or provider send is authorized by preview generation.

## Dec16 18:14 — Existing-student source-only preview
- Replaced cancelled synthetic proposal with a verified existing student and approved existing fee. Preview and official GET evidence confer no customer/invoice/collection/send permission, change no balance and bypass no reference-action guard. Actual invoice and payment require exact separate owner approval, same-student issued-original proof, actual collection evidence and a valid period; general posting remains disabled.

## Dec16 18:17 — Exact existing-student DRAFT authorization
- _wf_test_operation_allowed retains its owner/test/MOCK/section/active-organization checks and prior synthetic scopes; one existing-student invoice exception requires exact operation/source/request hashes, DRAFT status, current verified contact, zero allocations and initial attempt or read-only recovery/replay. It grants no other-student access, second POST, FINALIZED issuance, payment, period change or general posting. RPC permissions remain service-only.

## Dec16 18:27 — Conditional approval does not bypass original-ledger isolation
- Exact owner approval for one100 test collection and current invoice issuance is conditional on protecting original financial data. Demo connection/disabled general posting are not an isolation grant for sf_collect: it writes original sf_collections/sf_allocations. Preflight stops before financial calls while the source is genuine and not separately isolated. No RPC permission, period, source identity or owner/synthetic scope was modified.

## Dec16 18:31 — Owner-approved100 test collection and partial-payment reads
- Exact service-only owner finalization/collection delegates retain test backend, existing student/contact/source/organization, consumed dispatch/fence and original sf_collect authority. Neither RPC is callable by anon/authenticated, changes role grants, or enables general posting.100 payment grant names only its saved source/request hashes and permits initial attempt or read-only recovery/replay.
- Family PARTIALLY_PAID/FINALIZED visibility requires posted journal plus existing exact child/customer/organization/branch permission; other-child and drafts remain blocked. Normal worker saves official receipt confirmation, and same-key replay returns original IDs without another financial write.
- Dec17 2026: supplier contact creation (step2) and Rikaz link persistence (step3) split into two owner-confirmed actions; same owner/manage checks and demo-connection fence, no new grants.

## Dec17 — Integration internal presentation
- Lateral integration/banking navigation and collection settlement panels retain existing owner/delegated server authority and all destinations. Presentation-only changes; no permissions, database policies or provider settings changed. Isolated UI verification does not establish live authorized-session acceptance.

- Dec17 sidebar correction: integration children render only under the already-visible integrations NavKey in the original main menu. No new visibility grants or role checks; banking destination unchanged.

- Dec17 collection form refinement: default POS commission inputs use existing sf_outlet_save fields; dated tariff panel uses original sf_pos_tariff_* authority on existing outlets. No automatic tariff save, employee-grant rewrite, balance change or provider action introduced; UI verification isolated only.

- Dec17 single tariff editor: external register is read-only; existing owner-only device dialog retains sf_pos_tariff_save/end authority unchanged. No new permission or financial/provider write.

- Dec17 carried receipts: server-authorized sf_receipts/sf_student_receipts remain the only receipt access gate; academic year_allowed still gates historical sf_get calls. No policy, role, grant or financial data change.

## 2026-12-17 — Wafeq worker continuation follow-up
- No role, grant, RLS or membership changed. The contact task used the existing service-only resume/worker path; the private preview gateway refused it before the app, and the previous documented worker destination was restored. Outbox remains review/current_preview_worker_gateway_401.
- Student-file status remains session-derived and its positive authorized journey is NOT TESTED because user-managed Auth session issuance is unavailable. No impersonation, credential request or permission bypass. Test-only fixture corrections add no runtime authority.

## Dec17 — Public preview worker alias and custom-field execution
- The public worker alias invokes the same handler and service-only Vault bearer check as the internal route. Missing/invalid credentials stop before files, contacts or sync; no anonymous work or private response was added. Existing scheduled destination, roles, grants, RLS and memberships remain unchanged.
- Actual Demo custom-field creation reused the existing owner/manage/test-connection fences and deterministic UUID idempotency. Six definitions were read-verified; Wafeq403 at the eleventh stopped before any contact PATCH. No user authority, financial posting, student number/balance or document changed.

- Dec17 matching readiness: existing owner-authorized _wf_p2_readiness gate precedes scoped read-only link counts/test-record classification; no policies, permissions, student/link data or financial actions changed. Non-owner finance views retain their existing scoped indicators.

## Dec17 — Independent Wafeq document display-scope review
- `wafeq.branch_propose` + school `student_finance.view`: propose only for a same-connection verified student contact in the selected permitted school. No automatic approval or provider write.
- Owner or explicit `wafeq.branch_approve` scope `org`: approve/reject display scope independently; no role granted by installation. Original accounting branch remains untouched.
- All review RPC overloads and internal scope projections are service-only; authenticated server functions derive the actor from the verified session, never the request payload. SQL retains actor/organization/connection/revision/contact/school checks and audits every decision.
- Staff lists/detail/download remain scoped; family requires exact verified child and issued documents. Proposal-only scope never authorizes download; payment allocations must all belong to permitted invoices. Changes in scope or permissions during a read fail closed.
- Actual signed-in role journeys remain NOT TESTED; isolated SQL and server/HTTP-mocked checks are not live role acceptance.

## Dec17 — Final acceptance round, isolated identities only
- A real owner-session perm_apply attempt exposed that _perm_valid rejected the two newly catalogued review actions. A test-only forward migration adds branch_propose (branch/org) and branch_approve (org only), retaining all older validation and service-only execution. No original-org grants changed;25 affected policy tests pass.
- Seven newly created synthetic Auth identities belonged only to a separate registered two-school test org. Memberships were created through owner-only invitations and matching confirmed-email acceptance; test grants through its owner session, not direct membership writes or original-owner impersonation.
- All seven real sessions returned no foreign reference rows and could not call service-only review directly (14 checks). Actual app-browser requests for list, invoice/payment details and both PDFs were refused (35 checks). These are cross-org negative checks, not positive acceptance or same-org child/branch tests.
- The temporary org and seven identities were removed through registered TestRun cleanup. Positive case15 display/PDF/export and in-org family scope remain NOT TESTED; original pair approvals were absent at09:31UTC, then verified approved in the09:46–09:50UTC follow-up. See docs/WAFEQ-FINAL-READINESS-20261217.md.

## Dec17 — Saved scope follow-up
- Read-only verification confirms both original documents approved for the same DHG school/current connection revision and organization, with recorded proposal/decision identities; this is display authority only, never original-branch proof. No user grant or membership changed.
-46 isolated tests pass; actual unauthenticated finance route redirects to sign-in. Owner-session issuance refused for user-managed Auth; positive role PDF/export and same-org child/branch checks remain NOT TESTED, not bypassed with admin reads.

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


## Dec17 — final capacity-limited contact continuation
- Same owner-checked Demo contact executor now uses existing compatible fields only; absent definitions are deferred, ambiguous/incompatible canonical definitions still refuse all writes. Financial transport remains unavailable.
- Actual fixed synthetic contact PATCH/readback/replay and durable audit/link succeeded; no real-user grants, roles or memberships changed. Synthetic outbox correction was fenced by successful current run + freshly verified same-contact link.
- Stable preview public alias returns application401 without a credential; `_au_worker_check` and contact claim remain non-executable by anon/authenticated. Authenticated scheduled dispatch is NOT TESTED; private credential administration unavailable. Original-org positive and child/branch privacy journeys for15/18 remain NOT TESTED, not replaced by owner helper reads.

- Legacy approved-draft guardian-field correction now defers missing SALES definitions before provider writes; its original owner/draft/fence guards stay intact.19 isolated tests pass; no actual draft invoked or changed.


## Dec17 16:53 — automatic-cycle review
- Optional absent SALES fields no longer block previews alone; source year/calendar, student/contact scope, duplicate definitions, tax and pricing checks and disabled real-send authority remain mandatory. No RLS/grants changed.
- Shared student/family invoice preview carries deferred-field notices; family issued-document-only guards unchanged. Actual anonymous browser redirects verified, authenticated15/18 remain NOT TESTED due to user-managed session refusal.
- Recorded collection requires accountant bank approval before Wafeq dispatch, and retains financial_posting_enabled=false fence; no collection or provider financial document created. Existing SQLcron success is not current authenticated callback proof.

## Dec17 17:04 — final execution authority check
- Current stable public worker alias rejects unauthenticated POST401; direct EXECUTE remains denied to anon/authenticated for worker verification and contact claims. No grants, memberships or user roles changed.
- Original source dates/tax verification are absent; expired D18 is explicitly limited to prior Aryam operation. Retaining these blockers is required, not an authorization defect to bypass.
- Current user-managed Auth refuses platform session minting; positive15/18 child/student/branch privacy and complete action audits remain NOT TESTED. Privileged provider reads are not a signed-in browser acceptance substitute.
- One existing contact and ten definitions verified read-only; no new financial operations/collections since17:04 and general posting stays false. New financial writes require exact qualified operation approval; latest scheduled autonomous completion remains unproven.

### إضافة طالب جديد (نموذج المراحل) — 17 ديسمبر 2026
- الإرسال والتحقق والحفظ: من يملك can_edit_students في المدرسة فقط (مدير النظام أو من مُنح تعديل الطلاب)، والتسكين يتطلب can_place_students. رمز التأكيد خاص بالموظف الذي أرسله؛ جدول التأكيدات غير مقروء لأي مستخدم. تاريخ الاستحقاق واختيار الفصول يُطبقان على رسوم الطالب الجديد فقط داخل عملية الحفظ.

- تعديل بيانات الطالب وولي الأمر (نافذة التعديل في صفحة الطلاب): من يملك تعديل الطلاب فقط (can_edit_students)؛ هوية ولي الأمر تُقفل بعد إنشاء دخوله. التصنيف الضريبي للطالب يُحدَّد تلقائيًا من الجنسية.

### Wafeq general sending switch (Dec 17 2026)
| Action | Org owner (مدير النظام) | Everyone else |
| --- | --- | --- |
| Open/close general sending and choose approved academic years (wf_posting_set, reason + audit) | yes — demo connected connection on the test backend only | no |
- Wafeq automatic invoice on save: any user with can_edit_students; opening the sending switch is the delegation.

2026-12-18 Riyadh (internal receipt preview): display-only consolidation of ReceiptsList onto the existing shared ReceiptButtons. Existing caller-bound sf_receipts and sf_student_receipts authority unchanged; receipt/collection IDs are already returned by those authorized RPCs. No table writes, provider sends, permissions, posting activation or publication.

2026-12-18 Riyadh (sending switch visibility): current five-tab Wafeq configuration now mounts the existing owner-only switch via wf_scope_status. Opening the page reads only; opening/closing still uses wf_posting_set with owner identity, explicit year choice, confirmation/reason, test/demo gates and audit. No grants/schema changes, activation or financial sends. Non-owner receives no posting control.

2026-12-18 Riyadh (edit enabled posting scope): owner-only existing wf_posting_set(_enable=true, full selected year set, explicit reason) updates scope without an intermediate disable. No schema/grant change or new authority. Editor preselects existing approved years; cancel performs no write, empty scope cannot be saved, removed scopes are named in confirmation. Actual scope not changed during testing.

2026-12-18 Riyadh (Excel student intake + Wafeq handoff): prepareImportedStudentFees requires an authenticated caller with both can_edit_students and can_place_students plus a readable active enrollment in the exact student/school/year before calling service-only _student_import_fees. Signed-in and anonymous roles cannot execute the internal writer. It refuses any tuition with an unreversed collection or accounting confirmation and audits term/date changes. Invoice issue still uses issueSavedStudentInvoices and its existing owner-opened year/authority gates; no bulk privileged posting path or new grant. Re-import of an existing unchanged placement performs no fee/invoice write.

2026-12-18 Riyadh (Wafeq backlog batches + scheduled recovery): the new invoice backlog/batch server functions require an authenticated owner and the existing connection-manage authority, exact connected demo connection, approved year and approved school links. They create DRAFT invoice operations only; no finalization, payment or new grant. A successful official operation with a provider ID is reused; incomplete rows remain visible for review. The existing automation worker additionally processes only already-staged financial operations under the recorded opening owner and live year gates; it does not stage new source facts. UI confirmation/reason is mandatory and cancellation sends nothing. Focused batch/UI/scheduler tests pass; signed-in acceptance15/18 remains separately unverified.

2026-12-18 final batch evidence:249 new test-backend DRAFT invoices; all250 approved-year pending sources have unique successful provider operations,611300 SAR, remaining0. No payment/finalization, scope widening or successful-operation replay. Full Wafeq tests1002/1002; actual signed-in15/18 acceptance remains unverified.

2026-12-18 final100% verification: non-test financial scheduler returns disabled without reads/writes; it cannot block unrelated successful automation. Batch authority stays test-only owner/manage + exact approved year. New missing/revoked opening owner and unapproved-year regressions pass.1014 tests/4 unsigned browser checks pass; positive same-org role/privacy and latest-code scheduled live acceptance remain unverified. No grants/session impersonation/provider writes/publication.

## 2026-12-18 Riyadh — selected security authority corrections
| Area | Authorized behavior now | Explicitly denied |
| --- | --- | --- |
| Guardian payment intent | Server computes full remaining balance from the verified obligation | Browser-supplied amount/partial intent; different-amount replay |
| ID sign-in | Generic challenge-sent result | Returning any part of the user's phone number |
| Sanad | Entry = existing is_org_owner (org owner / platform admin acting as owner) or an active membership of the selected group/branch; memberships determine role labels and family/staff mode; every tool still passes its own RLS/RPC guard | Client-selected role label; a membership of another group or branch |
| Bank transfer claim | Only documented draft/allocation fields survive server allowlisting | Extra root/allocation fields, including protected-state attempts |
| Manual webhooks | Existing safe public HTTPS plus exact server-approved origin | Empty allowlist, lookalike hosts, unapproved destinations, automatic sending |
| Organization activation | Platform admin or service administration only | Organization owner changing active/inactive state |
| Teacher student visibility | Active, unsuspended teacher membership in the assigned school | Deactivated/suspended membership through assignment history |
| WhatsApp staff replies | Active owner-managed quick reply selected by ID | Staff arbitrary text, attachments or voice notes |
| WhatsApp staff templates | Server conversation contact/branch values | Staff-supplied template variable text |

No new role grant or privileged browser path was introduced. Database proofs used isolated PGlite and synthetic fixtures; no real user permission or data was changed.

## Wafeq acceptance rerun —18 Dec2026
| Path | Authority retained | Verified boundary |
|---|---|---|
| Sync queue claim | service_role only; owner read approval and current connection/org checks | Unavailable authority deferred alone; next valid connection continues; unexpected failures remain visible; eight-attempt ceiling |
| Current setup revoke/delete | Existing authenticated owner server functions and database guards | Reuse only; delete shown only for can_delete; archived settings read-only; no new grant |
| Current connection audit | Existing wf_audit_list scoped to caller organization/connection | Read-only; no secret return or edit path |
| Financial rerun | Existing saved posting/year/owner gates | Read-only official evidence this turn; existing50 remains unconfirmed and not sent |

Positive target-group15/18 browser acceptance and latest-code autonomous deployment remain unverified; isolated role tests never replace them. No permissions were added to real users.

Deletion clears only the removed connection from the current caller cache; it never changes permission checks or suppresses genuine access denials. Full clean browser rerun remains separate from backend lifecycle acceptance.

Synthetic owner full browser journey17/17 now verifies existing connection/sync/preview/simulation/export paths without provider calls; it does not certify target-group15/18 permissions or private child downloads.

Load diagnostic22:43 UTC:10 independent synthetic owners passed500 sources/3000 simulated documents without duplicates;20-owner source staging failed48 journeys on statement timeout. No authorization or connection-lock change was made to hide the failure; cumulative query statistics do not prove a sole cause. This does not close performance or real-role acceptance.

2026-12-19 scheduler authority: financial-only wake is service-only and limited to enabled connected demo connections with nonempty owner-approved years, no blockers/terminal failure and due retries. Collections require every allocated year; null/empty lists never wake. Worker queries exclude future retries before claim. Six isolated SQL checks plus due-filter regression pass; current eligible rows0 and legacy250/150 operations remain untouched. No new browser privilege, grant or provider write.

- 2026-12-19: Wafeq archived-connection screen fix and staging lock change alter no capability; `wf_scope_status` still refuses archived connections and all staging helpers remain service-only.

- 2026-12-19 isolated role acceptance: no application grants changed. Registered test-only accountant received student_finance.view + people_family.view in its branch; guardian/student remained self/verified-link only.32 SQL +43 actual browser checks prove scope/refusal, not positive official-document downloads. All trial identities retired after checks.

- 2026-12-19 official synthetic read closure: no grants, memberships, sessions or student links changed. Official existing invoice/payment/PDF GET proof is administrative only; separate isolated accounts remain unable to read the protected original group. Published worker refuses missing credential401; autonomous scheduled financial handler calls do not authorize a new send. Positive signed-in access to the originally linked synthetic student awaits narrowly approved account linkage.

- 2026-12-19 scope-read correction: existing connected Demo/org/student/branch authorization retained regardless of posting switch; review-write guard unchanged and scope reader service-only. Owner-approved temporary student membership/link removed after original server+viewer acceptance. Student finance navigation and synthetic-directory isolation unchanged; no genuine user privileges widened.61 focused checks passed.

- 2026-12-19 09:30 remaining acceptance: case15's existing verified contact belongs to a non-synthetic student without a login. The temporary synthetic-student approval does not authorize creating that student's login or staff membership in the protected group. Four official GETs and58 regression checks changed no privileges; published worker still rejects an unauthorized request401. Existing authorized-session acceptance remains separate from administrative downloads.

- 19 Dec 2026 Wafeq reorganization: no capability changed. Owner-only tools (contact execution, service bindings, collection channels, queue preparation, bulk invoices, lifecycle, read approval) stay owner-only in their new finance/advanced locations; delegated wafeq.view users still see read-only finance panels and no connection management link.

- 19 Dec 2026 Wafeq main-sidebar sections: presentation only. The same ten authorized finance panels moved into the existing SfNav Wafeq entry; no role, grant, RLS, RPC, connection or posting authority changed. Owner and delegated wafeq.view visibility still comes from the existing shell checks, and every page/action re-checks its own authority.

- 19 Dec 2026 Wafeq non-accordion presentation: always-visible cards and contained record scrolling change no capability, visibility rule, draft guard or action authority. All existing owner/delegated checks and server confirmations remain unchanged; no data, provider or publishing action.

- 19 Dec 2026 complete Wafeq usability: no capabilities, RPCs or RLS changed. Collection editing stays owner-only at finance channels; Wafeq payment mapping is separate and delegated wafeq.view remains read-only. Dues missing/bulk modes retain owner-only access; cash-session and settlement caps are untouched. Target links preserve scopes without granting access.


- 20 Dec 2026 student Excel fee preparation: available on configured backends only after the caller passes RLS student read, can_edit_students, can_place_students and exact active school/year enrollment checks. _student_import_fees stays service-role-only; authenticated/anon/public cannot execute it directly. VPS parity retains paid/accounting protection and audit. No Wafeq sending authority, owner/year switch, simulation restrictions or production data changed.

- 20 Dec 2026 release parity: five new VPS schema counterparts retain runtime test/owner/year/organization checks and the closed banking installation gate. Two one-time cloud financial authorizations never enter the VPS stream. Schema suffixes accept only two immutable original hashes and exact declarative AST copies; original guards and migration history remain untouched. The new VPS schema contains no cloud installation identity, so wf_posting_set cannot enable production sending. No role or table privileges, MCP authority, provider credentials or production settings are widened. The CORS regression test enforces the approved phone-free public response without changing the allowlist or loading authentication during OPTIONS.

- 20 Dec 2026 financial fixture compatibility: row-wise synthetic inserts keep the real student-number uniqueness trigger and database-only fixture guard active. The full-schema acceptance verifies all four independent assigned numbers. No user capability, runtime numbering function or database privilege changed.

- 22 Dec 2026 browser boundary: Wafeq browser helpers load only exact decimal arithmetic. Existing financial callers keep the same exports and Node hashing. No financial authority, secret access, backend identity check or grant changed.

- 22 Dec 2026 resumed release verification: the test image includes the real quality config and five explicit C-Pay template/handoff files, never runtime.env or credentials. This changes test completeness only, with no grant, role, runtime authority, application activation or original database write.

- 23 Dec 2026 verification budget: only the existing isolated job's outer timeout changes from 40 to 60 minutes after the exact GitHub timeout annotation. All stages and approval/environment boundaries remain required. No role, permission, provider activation, original database or production service changed.

- 23 Dec 2026 Storage descriptors: au-files and org-logos remain private and use the existing policies already compared with the cloud schema. The proposed one-time creation does not grant browser/table access, change an existing bucket, migrate objects or authorize automation. Original Storage and all roles remain unchanged until explicit operational approval.

## 2026-12-20 — المسددون وإصدار الفواتير
- أسماء المسددين (sf_payers): القراءة والحفظ لمن يملك تحصيل حسابات الطلاب في مدرسة الطالب فقط.
- «إصدار الفواتير» للطلاب المحددين: عرض حسابات الطلاب + صلاحية إدارة ربط وافق على الاتصال ونطاق المدرسة؛ الإرسال الفعلي مغلق حتى موافقة منفصلة.
- «الفواتير» في حسابات الطلاب: عرض حسابات الطلاب للمدرسة، وكل طالب يمر بفحص قراءة مستندات وافق الخاص به.

- 21 Dec 2026 collection presentation: no permission/RLS/RPC change. Payer selection/save retains existing collect authority, channel discovery/evidence still fails closed, and collection idempotent recovery/transfer review unchanged. Carried allocation preview uses existing authorized previous-year rows only.

- 21 Dec 2026 Wafeq-only statements/receipts: every staff/family/selected-student entry reads through existing authenticated per-student Wafeq connection/branch/contact fences. No grant, RLS, role, sending gate or production policy changed. Multi-student selection reads separately; missing connection/scope/reads provides no local financial fallback. Internal collection/recovery permissions remain unchanged.

- 21 Dec 2026 direct Wafeq receipt register: existing RLS-bound branch student/guardian identity index supplies search labels only. Every connection/document/detail read still uses authenticated per-student contact/branch/approval fences. Automatic all-student enumeration is bounded to two concurrent identities; revoked/unlinked/partial sources are explicitly incomplete, never a broader organization payment list. No membership, RLS, RPC, sending, settings or settled-record changes.

- 21 Dec 2026 Jawhara receipt verification: canonical number display and same-row statement entry reuse existing identity/connection authorization. No RLS, role, scope, financial posting or source-data changes.

- 21 Dec 2026 receipt-only correction: removed statement navigation, retaining per-student receipt fences and existing synthetic exclusion. Full provider comparison is owner-authorized diagnostic only; no broader list access or posting changes.

- 21 Dec 2026 Nasser receipt: expanded official details retain exact contact/organization/allocation authorization and before/after read fences. Original PDF uses existing authorized download. Cache keys include user, active capacity and school; existing context resets/sign-out clearing retained. No scope, grant, sending or source writes.

- 21 Dec 2026 complete receipt loading: batched link discovery intersects caller-RLS-readable students with the selected school and exact verified same-connection/organization links, then checks _wf_p2_authorize for each returned identity. Only an existing org owner passing the original connection/manage/read approval fences can preselect paying contacts through the complete Wafeq payments index; delegated users retain individual reads. No provider payload from a broader scope is returned, no contact-name/amount matching, no grants/RLS/synthetic-isolation/posting changes.

- 21 Dec2026 receipt design/cache/digits: unchanged student/branch/document authorization; phase2Documents keeps live consent and before/after link, branch and allocation checks. Caches keyed by caller+capacity+student+connection (register also selected school/roster); no financial write, grant, sending-setting or settled-record changes. PDF serial recovery uses existing authorized download only; no reference/technical ID substitution or OCR. Required missing fields refuse receipt print/export.

2026-12-21 (receipt settlement supplement): Wafeq document reads retain existing student/contact/branch fences. Additional frozen payer/ref/notes/allocation facts use the caller's RLS client for sf_collections/sf_receipts and require one exact same-student/org Wafeq ID plus a same-connection succeeded payment.create operation. No match, denied read, reversal or unequal amount/distribution leaves the supplement unavailable. No grants, schema, posting or financial writes changed.

2026-12-21 (receipt visual refinement): Shared screen/print template only. Wafeq financial values, exact-link settlement requirements, current-balance rules, branding and existing read/print authority unchanged; no permission, data or provider changes.

2026-12-21 (details-first formal receipt): Presentation-only reordering and styling in the shared receipt template; source reads, authorization, settlement proof and print gating unchanged.

2026-12-21 (fee statement restoration): Client-safe projection uses only already-authorized receipt settlement and exact linked Wafeq invoice descriptions. No new reads, scope/grant changes or guessed amounts; statement remains visible even without a local settlement link.

2026-12-21 (receipt table readability): Copy/style-only shared receipt template changes; exact source/allocation, authorized reads and print gates unchanged.

2026-12-21 (Layla receipt cache): freshness only; existing caller/capacity/school/roster/connection keys and per-student Wafeq read fences remain unchanged. External-payment detection does not create collections or widen access.

2026-12-21 (frozen receipt payer): display/search uses only existing authorized Wafeq payments plus the existing exact-linked caller-RLS settlement supplement. No guardian/collector substitution, new reads, grants, financial writes or payer-record changes.

2026-12-21 (alternate receipt detail payer): Existing payment-detail response uses shared verified-settlement payer projection. Credit views, read authority, financial values and printing gates unchanged; no additional permissions or writes.

2026-12-21 (actual frozen payer read boundary): sf_collections/sf_receipts are private RPC-only tables (RLS, no authenticated SELECT). Receipt supplementation now uses existing session-bound sf_get + sf_student_receipts, never admin finance reads. Keeps exact org/student/payment/collection and succeeded same-connection operation checks; no new grants, policy changes or write authority. Both authenticated document/detail handlers share this path.

2026-12-21 (statement-first settlement layout): Shared receipt markup/CSS reorders and lightens existing verified content only. No source reads, permissions, financial values, provider actions or print gates changed.

2026-12-21 (settlement beneath student details): Presentation-only shared receipt column/table changes. Existing authorized source reads, exact payer linkage, amounts and print gates unchanged.

2026-12-21 (statement identity): Existing caller-bound student/verified-guardian identity reader reused after authorized statement read. No grants, policies, financial sources or scope changes.

2026-12-21 (Project monitoring payment applicability/draft guard): Existing sf_get per-student authorization remains mandatory before service projection. No new permissions, RLS, role, schema or sending authority. Untracked local/history payments are not classified as failed Wafeq journeys; tracked failures retain their warnings. Supplier filters/simulation do not mark editor drafts; proposal editing retains protection until saved/closed.

2026-12-21 (platform-wide audit): No role/RLS/RPC grants or runtime authorization changed. Public mobile request-code DTO continues to expose challenge only; the obsolete test expectation for masked identity was removed. Unsigned endpoint refusals and signed-out route guards do not certify positive authenticated role isolation; external advisor warnings require individual analysis, not blanket grant changes.

2026-12-21 (audit items 4/5): No role capability changed. Year lists everywhere now require available + year_allowed (Finance previously omitted the availability filter). Wafeq operation search reuses the existing connection/school view checks through wf_checked_call; the internal reader is service-only.

2026-12-21 (audit items 6/8): No role capability, RLS, grant or SQL changed. Wafeq environment checks are centralised in one helper with the same outcome (test backend + Demo only); production reads and all financial sending remain closed. Six route files only moved shared labels/helpers; page guards unchanged.

2026-12-21 (audit items 9/10): Quality configuration excludes only cache/tool outputs, generated schema/router types and three manifest-identified vendor bundles; no lint rule disabled. Scope/HR references now reflect approved finance/HR/transport without adding capabilities. The HR notification test reads only the current employee's two review events in its synthetic school through the existing RLS-bound client. No runtime permission, SQL, genuine student/staff data, WhatsApp or Wafeq activation changed. Signed-out browser guards do not certify signed-in role journeys.

2026-12-22 (Sanad audit-scope fault): private._sanad_log now mirrors the existing is_org_owner authority for platform admins without memberships, for a real school or schoolless search; ordinary active-membership behavior stays unchanged. No data-read permission, RLS policy, role, grant or financial execution authority changes. Anonymous callers, foreign nonowners and nonexistent schools remain refused. Test backend only.

2026-12-22 (Sanad workspace reads): four read-only Sanad tools reuse existing authority only — teachers and timetable rows through the caller's RLS, guidance through edu_guidance_me/edu_find (cases counselor-only; referrals limited rows for referrers). Role labels never grant access; selected school/year enforced first. No grant, policy, role or write capability changed. Test backend only.

2026-12-22 (Sanad native substitutes/guidance, test only): confirmed actions reuse the unchanged assign_substitute/cancel_substitution and edu_save/edu_case_session_save/edu_case_session_record/edu_case_follow authority. can_manage_school is rechecked for substitutes (including existing vice capability), but no base-timetable editing grant is introduced. Cases/sessions/follow-ups require the native counselor/read/manage guards; teacher referrals retain their assigned-student/limited-field restrictions. Actor, school, selected year, active synthetic sandbox, stale-state and replay checks apply at preview and execution. No new role, source-table policy or financial permission. Final acceptance is tracked in docs/sanad-services-2026-12-22.md.

2026-12-22 (C-Pay readiness): inspection and synthetic tests only. No runtime, role, grant, policy, gateway configuration, payment or accounting change. Existing webhook requires configured-gateway signature and exact request ownership; canonical confirmation retains amount/currency/transaction and duplicate checks. C-Pay-specific authentication, Callback and independent test receiver deployment await the official provider contract and separate publication approval.

2026-12-22 (payment browser Callback): the new public GET return validates the saved request's gateway and return-key state, then redirects to the existing authenticated family-finance page; it returns no student, school, invoice or payment data and never calls confirmation. POST is refused so server notifications stay on the signed Webhook. No role, RLS, grant, source RPC, gateway activation or accounting authority changed. External HTTPS publication and the exact C-Pay contract remain unapproved/unverified.

2026-12-22 (Classera C-Pay isolated contract): separate cpay-test public routes refuse production and require test-backend identity. Callback never confirms funds; Webhook remains collection-disabled, even for authenticated notifications, until a canonical merchant/invoice/request binding is installed. No RLS, role, grant, WhatsApp login, generic gateway or accounting authority change. Official-document conflicts and unconfigured credentials are explicit blockers, not permission bypasses.

2026-12-22 (C-Pay durable Sandbox binding): service-only cpay_test_* tables/RPCs link existing gateway, school, student obligation and request; browser roles have no table privileges or internal confirmation execution. Merchant setup uses existing is_org_owner plus existing active-school gateway mapping; Inquiry uses existing pg_request_get before outbound traffic. Verified payment uses unchanged _pg_confirm/sf_collect as the configuring owner and rechecks mapping/revision/amount/transaction. No existing role, RLS rule, login or financial authority widened; provider keys/signature approval remain unset and no live collection ran.

2026-12-22 (C-Pay management section): «الخدمات المتصلة ← C-Pay» is visible and usable by the organization owner (and platform admin acting as owner) only. Every server entry point re-checks is_org_owner, then the test-environment guard; the service-only SQL re-checks the same owner under the caller identity. anon/authenticated have no execute on _cpay_workspace, _cpay_workspace_read, _cpay_test_config_save, _cpay_test_merchant_save_v2 or _cpay_test_event and no table privilege on cpay_test_* (verified live). No role, RLS policy, school activation rule, collection path, WhatsApp login or Wafeq authority changed; no school was enabled for payment.


2026-12-24 (readiness review, PR #31): no original grants/RLS/MCP/identity changed. Narrow public RPC metadata types preserve SQL authority; central context deliberately sends NULL via the same session-bound SDK client, without editing generated database types or using an admin client. The historical disabled teacher-private-message button is removed as unreachable; SQL restrictions remain. Private org-logo uploads/deletes remain owner-only, member reads remain scoped, automation report writes remain service-only and reads require the actual report scope; 26 offline API checks passed including revoked access. Three synthetic callback tests prove only current-instance status updates and no old/foreign queue drain. New catalogue entries remain blocked. Resource preparation uses the existing root coordinator, adds only missing private buckets and an inactive scheduler; no application role receives a privilege.
# 2026-12-24 C-Pay build review

The independent receiver build-tool argument and quiet Compose validation do not grant database/provider access or activate a school. Existing environment, owner, merchant, signature and canonical collection guards remain unchanged; the review template is not installed or started.
# 2026-12-24 dependency and isolated-harness follow-up

Axios 1.22.0 and the callback checkout preparation change no application role, RLS, credential, provider switch or original database. Fresh CI audit failure remains a blocker; no live Agora call is made to validate this dependency patch.

2026-12-24: the final 30-file remainder changes presentation only, with parsed code structure, operators, literal text and semantic flags checked unchanged. No message, OTP, device reception, permission or original database action is authorized by formatting.

2026-12-24: callback acceptance uses the existing runner UID and private test workdir. Secret fixture mode 0600 and readonly source mounts remain intact; no CHOWN/DAC capability or application/database permission is added.


### 2026-12-25 · VPS integration delivery

| Capability | Authority | Boundary |
|---|---|---|
| Wafeq live reads and mappings | Organization owner with current revision, identity and resource grant | Live origin, approved provider organization and branches, no grant inheritance from test |
| Wafeq posting and recovery | Owner explicitly enables posting for agreed scope. Worker claims through guarded server functions | Approval, year, school and revision checked again. Ambiguous remote outcomes require reconciliation |
| C-Pay live profile, inquiry and workspace | Authenticated owner in the organization, via checked server calls | Scoped merchant and school, no secret or checkout URL in list views |
| C-Pay checkout | Authorized guardian with eligible outstanding request, live readiness and verified enabled merchant | Bound amount and merchant. Signed notice and provider inquiry before collection, no settlement from callback |
| C-Pay private evidence | Service-only checked RPCs | No direct browser grants on live checks, customers, orders or notices. No financial or integration role granted by this change |

- C-Pay Sandbox group setup and credential rotation require an authenticated organization owner, enabled integrations, the designated test backend and the existing server-only RPCs. Merchant edits use the scoped test mapping and cannot enable collections. Only credential-presence flags reach the browser. Production management and school activation stay separate.

## 2026-12-26 · Tenant boundaries (isolated review)

| Capability | Authority | Additional boundary |
|---|---|---|
| Registration URLs | Existing organization workspace authorization | A scoped URL never grants access. Separate group and sandbox selectors, no credential required to derive a URL. |
| Payment notification | Authenticated provider envelope and existing checked order binding | Resolve one group, gateway revision, merchant, school and obligation. Signed inquiry remains mandatory for settlement. |
| Bank drafts | Authorized connection list with the matching server environment | Stable token per connection. Existing transport, certificate and activation gates remain mandatory. |
| Wafeq | Authorized connection and approval revision | One-use OAuth state tied to the organization and approval. Webhooks and queue changes checked against the owning connection. |
| Reports and assets | Authenticated RLS policies, existing membership and sharing rules | Exact attachment path. No new client grants. |
| Staff, students and finance | Existing RLS and approved RPC permissions | Moves remain inside one organization. Collection, allocation and receipt agree with the original school and student. |
| Server and browser writes | Existing grants remain the upper bound | New integrity triggers validate tenant dimensions. Nine restrictive policies, no extra client EXECUTE grants. |

See [review](qa/tenant-isolation-20261226.ar.md) and [schema inventory](qa/tenant-scope-inventory.ar.md). No hosted migration applied.

- 2026-12-26 · WhatsApp access requires the configured inbox organization and a successful wa_org_ok check. Scope client caches by user, organization, school, role and context. Do not infer authorization from a cached result. The authenticated role retains existing policy-bound DML. Migration 20261226185500 removes direct TRUNCATE, REFERENCES and TRIGGER grants on postgres-owned public application tables and corresponding public defaults without changing service grants.
- Linux verification includes only the tracked tenant inventory SQL from docs. No database or runtime permission is added by the verifier build.
- Report Storage acceptance requires exact organization, report and file identifiers. Keep malformed-name rejection and revoked-reader checks active.
