<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules (Rikaz)
- Scope reference: docs/rikaz-scope-v8.md. Build per shared function across all affected role dashboards.
- Authorization lives in Postgres RLS + SECURITY DEFINER helpers (can_manage_school, can_view_student, ...); UI nav (src/lib/roles.ts) only mirrors it — never rely on hidden buttons.
- Users/roles/invitations/memberships: org owner only, via RPCs (invite_member, revoke/resend_invitation, set_membership_active, change_member_role, decide_account_request); others only file request_account; acceptance needs matching confirmed email + live token; authenticated has no direct write on memberships; every change goes to access_audit — one accountable authority, no self-escalation.
- Platform admins: added only via SQL insert into platform_admins; no in-app path. Act as org owner (is_org_owner).
- One classroom per course, created only by decide_assignment via ensure_classroom (idempotent).
- Browser pages query Supabase directly with the RLS-bound client; the generic CrudTable in src/components/crud-page.tsx is the shared list/form/search component.
- Supervisors read only assigned teachers (supervisor_teachers) and their classes/students via supervised_* helpers, read-only; staff_view (school-wide read) excludes them.
- Staff scope: academic/timetable actions use named _ws_ok/_ws_view permissions (owner/principal defaults, explicit owner delegation); never widen is_school_principal globally. set_staff_scope remains the only scope writer; vice_teacher_ids()/supervised_teacher_ids() remain request-scoped. Tests: scripts/scope-e2e.ts, workspace-perm-e2e.ts.
- Timetables: one source (timetables + timetable_slots), drafts only editable, publish/revise via RPCs, deterministic solver (no AI); role views filter the same data. Details in src/components/schedule/AGENTS.md.
- Substitutions are per date+slot rows written only via record_absence/assign_substitute/cancel_substitution; they never modify slots, assignments or course ownership.
- Notifications are inserted only by SECURITY DEFINER code through _notify with a unique (user_id, dedupe_key) so retries never duplicate.
- Files: private bucket rikaz-files; a public.files row (created by create_post_file, which validates type/size against file_policies) must exist before upload, and storage read access is derived from the file's source (can_read_file). The UI opens files only through short-lived signed URLs.
- Unlinked files: only run_file_cleanup (cron → pg_net → Storage API); never delete storage.objects rows.
- Course rows are readable only through can_view_course (+ day substitute); dept heads see only their department's courses and no student records.
- Cleanup health: hourly check_cleanup_health over file_cleanup_runs (dedup cleanup_alerts, test channel isolated).
- Schools: owner-only org_school_save/org_school_set_active; suspension pauses branch memberships (branch_suspended); trigger blocks activation. Test: schools-e2e.
- docs/permissions-matrix.md (role capabilities) and docs/closure-log.md (evidence log): update with every change.
- scripts/, src/components/schedule/, src/components/comm/, src/components/attendance/, src/components/grades/, src/components/admin/ and src/components/support/ have their own AGENTS.md — read before changing files there.
- Homework & tests: homework → homework_targets → immutable submissions/attempts → homework_grades; the teacher's saved grade is visible at once (no review/publish), edits append homework_grade_history; observers read only. Tests: scripts/homework-e2e.ts, homework2-e2e.ts.
- UI primitives: native selects use selectCls (src/components/ui/native-select.ts); confirmations/reasons use ask/askText (src/components/confirm.tsx), never window.confirm/prompt — one consistent RTL look.
- Choosing people (groups, direct chat, tasks, duties, meetings, decisions) uses PeoplePicker (src/components/people-picker.tsx) over people_pick: the server pool per purpose is the only source of who may be listed — never a per-screen staff query. Tests: scripts/people-e2e.ts.
- Teacher permissions derive from teacher_assignments only via assignment_live(start,end) (school_today).
- Lists: CrudTable does server-side search/filters/paging and Excel/PDF export (src/lib/export.ts); imports run row-by-row with the RLS client — never a privileged bulk path.
- Attendance: all writes via RPCs on the server clock (Asia/Riyadh); details in src/components/attendance/AGENTS.md.
- School administration (adm_*: forms/requests/tasks, duties, meetings incl. Agora virtual rooms): writes only via adm_* RPCs; details in src/components/admin/AGENTS.md.
- Auto logins (fixed role per record): src/lib/accounts.functions.ts → service-only _provision_link/_complete_account_setup; account_setup blocks access until first login. Import rules: src/lib/people-import.ts. Tests: scripts/accounts-e2e.ts. Who may create: teachers/password issue → org owner only (is_org_owner); students/guardians → can_edit_students, called automatically after add/edit/link (provisionCore/autoAccounts); manual buttons render for the owner only. Guardian «account ready» WhatsApp: queued only when a brand-new guardian login is created (never for sibling/branch/re-import links), acct_outbox unique guardian_id, claimed as sending before the call, network/timeout → unknown (never auto-retried); template WATI_ACCOUNT_TEMPLATE params 1=name 2=school. Same guardian ID in another branch reuses the one login (upsert_student_guardian, audited guardian_branch_link).
- Owner-created staff logins: username → <name>@staff.rikaz.app via createStaffAccount → service-only _staff_provision (one transaction: memberships, perm roles, staff_logins, account_setup kind staff); resets via _staff_reset; passwords live only in Supabase Auth. Tests: scripts/staff-e2e.ts.
- Grades (term gradebooks) are a read-only administrative archive: all gb_* write RPCs are revoked; grading lives in homework/tests. Never re-enable approval stages. Details in src/components/grades/AGENTS.md.
- Support tickets: RPC-only access (support_*), identity from the session; see src/components/support/AGENTS.md.
- Section availability: platform admin toggles per-org sections via platform_set_section (logged); missing row = enabled; section RPCs check section_enabled() server-side.
- Flexible permissions (perm_*): owner-only RPCs; procurement via perm_scope(), school helpers via perm_allows() = _perm_base (old role rule) + grants − deny; maintenance sections (maint_school/maint_bus, area operations) use perm_allows and obey the operations switch. Tests: perm5/perm6/maint-roles-e2e. Per-person edits are drafted in the UI and saved only via perm_apply (one transaction); perm_preview applies the same changes in a rolled-back sub-transaction for before/after — never a client-side guess. Tree UI: src/components/perm-tree.tsx (section tick = basic view only). Test: perm7-e2e.
- Maintenance (mt_*): RPC-only; access via _mt_can_read/_mt_ok over maint_school/maint_bus perms; every change appends mt_events; maintenance never touches money. Details: src/components/maintenance/AGENTS.md.
- Procurement (pc_*): RPC-only; balances = sum of pc_moves; VAT on server; purchase needs (kind need) are principal-approved then routed to officers via _pc_need_officers and filled by line-linked invoices — need approval never replaces invoice approval. Tests: pc-e2e, pc2-e2e, pc-need-e2e. Procurement screens build only from src/components/procurement/ui.tsx primitives (Toolbar, TableCard, Panel, DetailHeader, FormCard) — one look across tabs.
- Operations staff (teacher-type membership + perm template, no teachers row) are detected by useOpsStaff (src/lib/ops-staff.ts): own title, ops-only menu and OpsHome — never the teacher dashboard; capabilities still come from mt_me. Demo accounts: scripts/seed-maint-demo.ts.
- Admissions (ad_*): RPC-only; access via _ad_ok over the 'admissions' perm section (own area, platform-switchable); accepting never creates a student/account/seat; linking to a student is explicit (ad_act link). Website intake only via signed /api/public/admissions/wordpress → service-only _ad_ingest. Tests: admissions-e2e, wp-e2e.
- Evaluation (cv_*/ev_*): RPC-only; visit-form.ts matches _cv_codes(); ratings keep form snapshots.
- HR (hr_*): RPC-only, single source; see src/components/hr/AGENTS.md.
- School health (health_*): RPC-only; see src/components/health/AGENTS.md.

- Notifications hub (bc_*): RPC-only; audience _bc_audience + fingerprint checked at send; perms notices/hub_meetings. Tests: bc-e2e.
- Guardian visits (gv_*): src/components/family-visits/AGENTS.md.
- ID sign-in: id-login.functions.ts → service-only _idl_* SQL; existing accounts only, generic errors. Test: idl-e2e.
- Family home, fin_*, section rooms: src/components/family/AGENTS.md.
- Live refresh, display names: src/lib/AGENTS.md.
- Route files export only `Route` and keep no unused top-level code; shared helpers, validators and components live under src/components or src/lib — anything else is bundled into app startup and blanks the dev preview.
- Subscriptions (org_subscriptions): platform-owner only via platform_sub_save, which applies the plan sections through org_sections (logged); members read status via org_subscription.
- People records edit rights: teacher writes use can_edit_staff; students/guardians/links use can_edit_students. Enrollment writes use can_place_students (people_family.place; existing edit grants retained unless place denied), and the UI calls atomic student_place so a failed transfer preserves the prior enrollment. Reads stay on can_manage_students/staff_view. Tests: staff-dir-e2e.ts, placement-perm-e2e.ts.
- Permission catalog informational entries remain locked; workspace sections and bt_* tools are grantable through owner-only templates/person edits. Tool grants never replace course assignment, participant, or private self-record identity checks.
- Export branding: every PDF/print/Excel export carries the active school (or group) name + logo via src/lib/export-brand.ts (synced by ExportBrandSync in the app layout) — never a per-screen header.
- Use one PermTree per editor to avoid duplicate controls.
- Integrations (api_*): src/components/integrations/AGENTS.md.
- Automation center (au_*): Postgres engine only, registries are the single source, rules start inactive, no cron per rule; full rules in src/components/automation/AGENTS.md (read before changing au_*).
- Automation channels reuse the existing WATI sender with a platform switch plus an environment gate; private report files render through the shared server worker and retain report RLS, so retries and downloads cannot bypass engine authority.
- Automation rule versions: UPDATE always refused; DELETE only inside service-only _purge_test_org (rikaz.au_purge = the purged org, never the two protected orgs). Why: approved narrow permanent exception so test runs leave no undeletable orgs. Test: au-purge-exception-e2e.
- Internal SECURITY DEFINER helpers (_name) that no policy/view/invoker function uses get EXECUTE only for service_role; review with the linter before granting authenticated. Why: limits direct RPC calls to internal checks.
- Student-linked read policies (students, enrollments, student_guardians, guardians, attendance_days, gate_movements, authorized_pickups, pickup_requests, family_requests, lesson_attendance_marks) use request-scoped sets (_student_read_*, _sv_*) that mirror can_view_student/is_teacher_of_student/is_guardian_of/is_student_self/is_supervised_student and per-school helpers exactly; change a helper and its set together. Why: per-row helper calls timed out at ~10k rows.
- Cleanup preflight is read-only; destructive attempts use an approved administrative transaction that rolls back on failure. Public-data backup verification restores every typed row and public FK in isolated PostgreSQL, explicitly excluding Auth, Storage binaries, Vault and application schema logic; partial restore must never authorize deletion.
- Academic years: created once per group (org_year_save, never sets current from the UI); each school's year has status preparing/current/closed kept in sync with is_current by trigger, and only school_year_approve (owner, audited) makes a year current for one school and closes its previous one. Why: schools prepare the new year in parallel and approve it when ready. Test: scripts/school-years-e2e.ts.
- schools.kind is school|branch with free-text activity for branches, changed only via org_school_set_kind (owner, audited). Why: branches may be non-educational.
