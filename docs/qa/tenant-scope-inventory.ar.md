# نطاق التحقق في قاعدة ركاز

تطابق أسماء الأعمدة أدناه مع ملف أنواع Supabase في النسخة المراجعة. يبين الجدول مواضع فحص الكتابة في الترحيلة الجديدة فقط. لا يثبت هذا الحصر تفعيل السياسات على قاعدة مستضافة أو صحة كل مسار قراءة.

| الجدول | حقول التغيير التي تستدعي الفحص |
|---|---|
| `access_audit` | `org_id`, `school_id` |
| `account_requests` | `org_id`, `school_id` |
| `ad_applications` | `org_id`, `school_id` |
| `ad_sources` | `org_id` |
| `adm_meetings` | `org_id`, `school_id` |
| `adms_admin_sites` | `org_id` |
| `adms_devices` | `bridge_org_id`, `site_id` |
| `adms_events` | `bridge_org_id`, `device_id`, `employee_id`, `org_id`, `site_id` |
| `adms_orgs` | `org_id` |
| `adms_pins` | `device_id`, `employee_id`, `org_id` |
| `adms_sites` | `admin_site_id`, `bridge_org_id`, `school_id` |
| `api_deliveries` | `org_id`, `school_id`, `webhook_id` |
| `api_inbox` | `key_id`, `org_id`, `school_id`, `student_id` |
| `api_key_changes` | `key_id`, `org_id` |
| `api_keys` | `org_id`, `school_ids` |
| `api_requests` | `org_id`, `school_id` |
| `api_webhooks` | `key_id`, `org_id`, `school_ids` |
| `attendance_policies` | `org_id`, `school_id` |
| `au_delegations` | `org_id`, `school_ids` |
| `au_files` | `format`, `id`, `path`, `report_id`, `status` |
| `au_msgs` | `org_id`, `school_id` |
| `au_outbox` | `org_id`, `school_id` |
| `au_reports` | `org_id`, `rule_id`, `school_id` |
| `au_rules` | `org_id`, `school_ids` |
| `bank_accounts` | `bank_id`, `org_id`, `school_id` |
| `bank_connection_accounts` | `account_id`, `connection_id` |
| `bank_connections` | `notify_token`, `org_id` |
| `bank_events` | `org_id`, `school_id` |
| `bank_iban_conflicts` | `org_id`, `school_id` |
| `bank_import_batches` | `account_id`, `org_id`, `school_id` |
| `bank_match_runs` | `org_id`, `school_id` |
| `bank_payer_accounts` | `org_id`, `school_id` |
| `bank_receipt_groups` | `org_id`, `school_id` |
| `bank_reconciliations` | `account_id`, `org_id`, `school_id` |
| `bank_simulator_runs` | `org_id`, `school_id` |
| `bank_sync_alerts` | `connection_id`, `org_id` |
| `bank_sync_jobs` | `account_id`, `connection_id`, `environment`, `org_id` |
| `bank_transactions` | `account_id`, `org_id`, `school_id` |
| `bank_transfer_claim_allocations` | `org_id`, `school_id` |
| `bank_transfer_claim_attachments` | `org_id`, `school_id` |
| `bank_transfer_claims` | `account_id`, `org_id`, `school_id` |
| `circulars` | `org_id`, `school_id` |
| `co_materials` | `org_id`, `school_id` |
| `comm_audit` | `org_id`, `school_id` |
| `conversations` | `org_id`, `school_id` |
| `cpay_test_merchants` | `gateway_id`, `org_id`, `product_id`, `school_id` |
| `cpay_test_notifications` | `gateway_id`, `request_id` |
| `cpay_test_orders` | `gateway_id`, `gateway_revision`, `merchant_id`, `request_id` |
| `cr_campaigns` | `org_id`, `school_id` |
| `cs_auto_rules` | `org_id`, `school_ids` |
| `ct_batches` | `org_id`, `school_id` |
| `ev_log` | `org_id`, `school_id` |
| `evt_applications` | `org_id`, `school_id` |
| `evt_items` | `org_id`, `school_id` |
| `evt_tpls` | `org_id`, `school_id` |
| `family_requests` | `org_id`, `school_id` |
| `fin_branch_pay` | `org_id`, `school_id` |
| `fm_buildings` | `org_id`, `school_id` |
| `fm_rooms` | `org_id`, `school_id` |
| `guardians` | `school_id` |
| `gv_visits` | `org_id`, `school_id` |
| `hr_assets` | `org_id`, `school_id` |
| `hr_assignments` | `org_id`, `school_id` |
| `hr_att_close_log` | `org_id`, `school_id` |
| `hr_att_days` | `org_id`, `school_id` |
| `hr_att_devices` | `org_id`, `school_id` |
| `hr_att_holidays` | `org_id`, `school_id` |
| `hr_att_punches` | `org_id`, `school_id` |
| `hr_att_sites` | `org_id`, `school_id` |
| `hr_contracts` | `org_id`, `school_id` |
| `hr_employees` | `org_id` |
| `hr_hs_properties` | `org_id`, `school_id` |
| `hr_leave_policies` | `org_id`, `school_id` |
| `hr_pf_reviews` | `org_id`, `school_id` |
| `hr_rc_vacancies` | `org_id`, `school_id` |
| `hr_shifts` | `org_id`, `school_id` |
| `invitations` | `org_id`, `school_id` |
| `memberships` | `org_id`, `school_id` |
| `message_reports` | `org_id`, `school_id` |
| `mq_calls` | `org_id`, `school_id` |
| `mq_contacts` | `org_id`, `school_id` |
| `mq_creds` | `org_id` |
| `mq_followups` | `call_id`, `org_id`, `school_id` |
| `mq_numbers` | `org_id`, `school_id` |
| `mq_ticket_pending` | `org_id`, `school_id` |
| `mt_buses` | `org_id`, `school_id` |
| `mt_requests` | `org_id`, `school_id` |
| `org_contractors` | `org_id`, `school_ids` |
| `org_docs` | `org_id`, `school_id` |
| `org_subscriptions` | `org_id` |
| `pc_custodies` | `org_id`, `school_id`, `school_ids` |
| `pc_disb` | `org_id`, `school_id` |
| `pc_expenses` | `org_id`, `school_id` |
| `pc_requests` | `org_id`, `school_id` |
| `perm_assignments` | `org_id`, `school_ids` |
| `pg_gateways` | `config`, `org_id` |
| `pg_requests` | `gateway_id`, `obligation_id`, `org_id`, `school_id`, `student_id` |
| `pg_school_gateways` | `environment`, `gateway_id`, `org_id`, `school_id` |
| `pp_notes` | `org_id`, `school_id` |
| `pp_ops` | `org_id`, `school_id` |
| `pp_tag_links` | `org_id`, `school_id` |
| `pr_properties` | `org_id`, `school_id` |
| `sanad_academic_actions` | `org_id`, `school_id` |
| `sanad_actions` | `org_id`, `school_id` |
| `sanad_audit` | `org_id`, `school_id` |
| `sanad_placements` | `org_id`, `school_id` |
| `schools` | `org_id` |
| `sf_allocations` | `collection_id`, `obligation_id` |
| `sf_box_sessions` | `org_id`, `school_id` |
| `sf_collection_returns` | `org_id`, `school_id` |
| `sf_collections` | `org_id`, `school_id`, `student_id` |
| `sf_deposit_matches` | `org_id`, `school_id` |
| `sf_discounts` | `org_id`, `school_ids` |
| `sf_events` | `org_id`, `school_id` |
| `sf_obligations` | `school_id`, `student_id` |
| `sf_outlets` | `org_id`, `school_id` |
| `sf_pay_methods` | `org_id`, `school_ids` |
| `sf_pending_transfers` | `org_id`, `school_id` |
| `sf_pos_settlements` | `org_id`, `school_id` |
| `sf_receipts` | `collection_id`, `org_id`, `school_id`, `student_id` |
| `students` | `school_id` |
| `support_holidays` | `org_id`, `school_id` |
| `support_hours` | `org_id`, `school_id` |
| `support_tickets` | `org_id`, `school_id` |
| `sv4_dev_plans` | `org_id`, `school_id` |
| `sv4_needs` | `org_id`, `school_id` |
| `sv4_programs` | `org_id`, `school_id` |
| `sv5_actions` | `org_id`, `school_id` |
| `sv5_measures` | `org_id`, `school_id` |
| `sv5_portfolio` | `org_id`, `school_id` |
| `sv5_resources` | `org_id`, `school_id` |
| `sv_assignments` | `org_id`, `school_id` |
| `sv_delegations` | `org_id`, `school_id` |
| `sv_events` | `org_id`, `school_id` |
| `sv_forms` | `org_id`, `school_id` |
| `sv_records` | `org_id`, `school_id` |
| `sv_scheduled_visits` | `org_id`, `school_id` |
| `teachers` | `school_id` |
| `user_active_context` | `org_id`, `school_id` |
| `wa_actions` | `conversation_id`, `org_id` |
| `wa_bot_branches` | `org_id`, `school_id` |
| `wa_conv_tags` | `conversation_id`, `org_id` |
| `wa_notes` | `conversation_id`, `org_id` |
| `wa_team_links` | `org_id`, `school_id` |
| `wa_transfers` | `conversation_id`, `org_id`, `target_school` |
| `wf_audit` | `connection_id`, `org_id` |
| `wf_connections` | `org_id` |
| `wf_customer_links` | `connection_id`, `org_id`, `party_id`, `party_kind` |
| `wf_document_scopes` | `connection_id`, `org_id`, `school_id` |
| `wf_findings` | `connection_id`, `school_id` |
| `wf_mappings` | `connection_id`, `school_id` |
| `wf_operations` | `connection_id`, `school_id` |
| `wf_pair_approvals` | `connection_id`, `other_connection` |
| `wf_phase2_contact_outbox` | `connection_id`, `org_id`, `student_id` |
| `wf_phase2_contact_runs` | `connection_id`, `org_id`, `student_id` |
| `wf_phase2_item_runs` | `connection_id`, `org_id` |
| `wf_phase2_service_links` | `connection_id`, `school_id` |
| `wf_phase2_simulations` | `connection_id`, `org_id` |
| `wf_phase2_supplier_links` | `connection_id`, `org_id` |
| `wf_phase2_supplier_runs` | `connection_id`, `org_id` |
| `wf_prior_reviews` | `connection_id`, `org_id` |
| `wf_school_links` | `connection_id`, `school_id` |
| `wf_sync_queue` | `connection_id`, `org_id` |
| `wf_sync_runs` | `connection_id`, `org_id` |
| `wf_webhook_events` | `connection_id`, `organization_id` |

## مسارات HTTP في مجلد API

هذه قائمة من مسارات المصدر للتدقيق، ولا تعني فتح أي مسار على الإنترنت.

- `src/routes/api/integrations/adms/v1/events.ts`
- `src/routes/api/internal/adms/sync.ts`
- `src/routes/api/internal/automation/worker.ts`
- `src/routes/api/internal/messages/dispatch.ts`
- `src/routes/api/public/admissions/wordpress.ts`
- `src/routes/api/public/auth/request-code.ts`
- `src/routes/api/public/auth/send-sms.ts`
- `src/routes/api/public/auth/student-login.ts`
- `src/routes/api/public/auth/verify-code.ts`
- `src/routes/api/public/automation/worker.ts`
- `src/routes/api/public/bank/notify.$token.ts`
- `src/routes/api/public/hr/attendance.ts`
- `src/routes/api/public/maqsam/recording.ts`
- `src/routes/api/public/payments/callback.ts`
- `src/routes/api/public/payments/cpay-test/callback.ts`
- `src/routes/api/public/payments/cpay-test/webhook.ts`
- `src/routes/api/public/payments/webhook.ts`
- `src/routes/api/public/v1/$.ts`
- `src/routes/api/public/wafeq/oauth/callback.ts`
- `src/routes/api/public/wafeq/webhook.ts`
- `src/routes/api/public/wati/webhook.ts`

## مسارات البريد في Lovable

- `src/routes/lovable/email/auth/preview.ts`
- `src/routes/lovable/email/auth/webhook.ts`
- `src/routes/lovable/email/transactional/preview.ts`
