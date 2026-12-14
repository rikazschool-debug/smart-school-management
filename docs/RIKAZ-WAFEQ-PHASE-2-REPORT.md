# Rikaz ↔ Wafeq — Phase 2 report (test environment, Dec 14 2026)

General financial posting: **disabled**. Nothing published. All acceptance runs were rolled back or read-only.

## Delivered
| Area | Server | Screen | Evidence |
|---|---|---|---|
| Extra fees (dynamic types, targeting, frozen snapshot) | sf_extra_* | تهيئة الرسوم الإضافية | SQL 10/10 rolled back |
| Collection methods/outlets + authorization + enforce switch | sf_method_save, sf_outlet_save, _sf_collection_channel | تهيئة وصلاحيات وسائل ومنافذ القبض | SQL 12/12 rolled back |
| Customer model + matching (strong identifiers only) | wf_customer_* | مطابقة وربط العملاء | rolled back |
| POS commissions + daily settlement | sf_pos_settle | الصناديق وأجهزة نقاط البيع | 10,000 → 80 + 12 → 9,908 |
| Cash box cycle (open/close/hand-over/approve/reject/recount/deposit) | sf_box_* | same | rolled back |
| Bank matching of POS net and box deposits | sf_deposit_* | same | exact amount ±3 days, one-to-one |
| Outlet posting readiness | sf_outlet_readiness / _core | جاهزية المنافذ | read-only: «تحول الراحجي» lacks commission-VAT account and settlement bank |
| Prior Wafeq documents decision | wf_prior_list / wf_prior_decide | مراجعة المستندات السابقة | decide ok, second decision refused, empty reason refused (rolled back) |
| Finance permission status | sf_perm_status | حالة صلاحيات المالية | read-only, 2 users |
| Channels report | sf_channel_report | تقرير منافذ القبض | read-only |
| Posting gate | sf_post_gate (service-only) | — | returns outlet issues; refuses missing/inactive outlet |

## Not done / blocked
- Posting through the Rikaz worker: not performed because general posting must stay disabled. The worker must call sf_post_gate and skip documents in wf_prior_reviews when posting is approved.
- Extra-fee Wafeq revenue/tax mapping and extra-fee discounts.
- Signed-in visual review of all new screens (agent cannot sign in on this backend).
- Account 1112 is not an operational payment account; an approved payment account is still required.
