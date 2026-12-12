# SNB ISD 7269 — test completion and bank handover

## Reference and scope

Accepted production remains `5962fe062c77c14334e3fe64ff90279a2d845525`. This change is test-only and is not permission to deploy the Rikaz production application, alter its database, contact a bank or Wafeq, or consume historical queues.

The supplied PDF has 252 pages and SHA-256 `404514b42801f4668508301384a73c523b9eb23ee82e50247feed3a4fac4053d`, matching `docs/banking-phase9-evidence/isd-v2/specification.json`. All page text and service headings were reviewed, with page overview render checks. Its revision history ends at 21.9.7 (2021-07-05); the file metadata dates to 2022. It establishes an interface, not current customer enrollment.

| PDF pages | Contract / implementation |
| --- | --- |
| 1–21 | Revision history, terminology, communication/service catalog; no enrollment values copied from examples. |
| 22–27 | XML `Message.Header` and `CreditConfirmationResponse.Transaction.TransactionData2`; independent delivery sequence/code, exact transaction identity, account and CR/DR/RCR/RDR, ACK after atomic ingest only. |
| 28–58 | Payment, balance and account inquiry catalog reviewed; outgoing payments remain inaccessible to the delivered relay. |
| 59–62 | MT942/MT940 requests and responses; explicit response-schema selector, MT940 generation dates and Identifier, unchanged leading zeros. |
| 63–157 | Transfers, SADAD, payroll and other catalog services reviewed for common security; no money-transfer adapter is inferred or activated. |
| 158–160 | Transaction-detail enrichment codec exists; not a replacement for transaction identity, matching or accountant approval. Maker/checker table/sample inconsistency requires a bank response contract before using this optional enrichment. |
| 161–226 | Recall, SWIFT tracking, POS, commerce and proxy catalogs reviewed; outside incoming-transfer collection, never available through the transport relay. |
| 227–240 | Certificates, primary/DR IPs, error and HTTP contracts; overloaded 522/115 is not automatically retried. |
| 241–250 | RSA/SHA-256 signing, sample data and SWIFT framing; signed-part/padding and cross-channel identity remain explicit bank-confirmed selections. |
| 251–252 | IBM client-ID/secret headers, POST and TLS 1.2+, certificate exchange. No OAuth token endpoint is invented. |

## Delivered behavior

- SNB selection presets API + `snb_rsa_mtls` + required mTLS, while keeping bank enrollment values empty. RJHI stays closed pending its own official contract.
- A strict 24-field public profile selects MT940/MT942, documented response schema, generation window, signing bytes/padding, sender/receiver/ACK and distinct transaction/original-reversal references. Unknown properties and credentials are rejected from this JSON.
- Connection credentials, TLS/signing private keys and internal per-connection relay keys stay in Vault. CSR private keys are generated on the authenticated server and never returned. Pending CSRs do not replace active pairs. Matching returned certificates are installed atomically, invalidating the old connection test before reactivation.
- Callback origin belongs to the server; the owner receives the generated connection URL. Notifications require trusted TLS peer context and the connection IP/account/identity contract, never client-supplied HTTP assertions.
- UI test, sync and notification decoding share one configured adapter. An unconfigured SNB adapter remains closed. Production remains closed in both code and database policy.
- Hosted Cloudflare code uses the fixed HTTPS test gateway relay, because Workers `node:https` does not implement `cert`, `key`, `ca` and `rejectUnauthorized`. The gateway verifies HMAC + nonce/revision, exact canonical RSA-signed MT940/MT942 request bytes, linked accounts, dates and certificate validity. Bank credentials and TLS keys do not cross the relay request. There is no arbitrary proxy or payment service.
- Direct TLS connects to the previously validated IP while retaining original SNI, Host and certificate hostname validation. Redirects and untrusted certificates are rejected. Only an explicit later operational UAT approval permits an external bank request.
- Local pages of 500 transactions are batches over a documented complete statement, not invented bank pagination. Changed source snapshots restart batching and immutable transaction identities deduplicate prior pages. Daily MT940 generation checkpoints do not advance before the statement exists.
- Automatic test workers exclude legacy/simulator connections and jobs preceding the current successful test. Old queues are neither claimed nor rescheduled. Existing explicit owner-authorized per-job workflows remain independent.
- Scheduler windows respect the bank-confirmed maximum and advance catch-up even at a one-day limit; signing and TLS expiry are monitored. No retention guarantee is inferred from the PDF.
- Existing matching, private proof storage, accountant approval and sf_* collection/receipt authority are reused. A bank movement is never itself a payment.

## New migration and compatibility

`20261211210843_snb_connection_profiles_and_certificate_lifecycle.sql` is the only new migration. Existing applied migrations are unchanged. It adds protocol configuration, certificate metadata and the RPC-only pending CSR table, and replaces the specific connection/ingress/sync functions required for the new test contract. It creates no role, no worker membership, no direct financial grant, no real account and no activation setting.

Dropping/recreating the two CHECK constraints validates the extended enum against existing rows; defaults preserve existing rows. These operations require short table locks and must abort on contention. Internal helpers deny PUBLIC/anon/authenticated execution. Owner-facing capabilities retain the existing guard.

The migration was applied to a fresh restored test copy and rolled back transactionally: function definitions returned exactly, and all existing row hashes in 588 public/Auth/Storage/Cron tables remained equal after application (excluding only the newly added default columns). No original cloud or production database was modified by this compatibility rehearsal.

## Acceptance evidence

- Real headless UI with isolated Auth/PostgREST/Storage and no network/public ports: 19 checks passed. Both CSRs, matching certificate installation, actual relay/mTLS test, activation, two syncs with one stored movement, guardian upload and private readback, other-family denial, accountant verification/matching/approval and guardian receipt/PDF succeeded. Exactly one collection and one receipt, synthetic SAR 25, nine synthetic users, zero original data imported.
- Fresh encrypted consistent test backup: schema/Auth, 70 independently re-encrypted Vault values, 395 Storage objects (44,010,567 bytes) restored and read back through real services. Full database restoration is never performed over the live project.
- Isolated SQL boundary tests include strict profile validation, no direct certificate-table access, guardian refusal, revision invalidation and unchanged legacy queues/schedules under the limited worker.
- Full unit regression, TypeScript, standalone gateway package, VPS build and Lovable build are checked. Final GitHub run and cloud application receipts are recorded in the external delivery report; this document alone is not evidence of a later deployment.

## Test rollout / rollback

1. Freeze the final review SHA and require complete Release Checks. Verify no automatic VPS deployment is triggered by merge.
2. Verify a current encrypted test backup and full restore proof. Verify the exact project, TLS identity, current ledger and short lock timeout.
3. Apply this new migration only to `czoaudsfbinpkwqsmhrd`, with the reviewed transaction/ledger guard. Do not reset, repair historical versions or apply production migrations.
4. Update the dedicated test gateway package and test vhost only after syntax and offline validation. Keep real-UAT approval at zero, automatic worker stopped, old queues excluded and production services untouched.
5. Make review code available to the test frontend without deploying VPS production. The local simulator evidence is not evidence of a real bank endpoint or a user-visible Lovable preview.
6. If a check fails, stop. Code may return to the compatible accepted package with new nullable/defaulted schema retained. No automatic database down-migration, old snapshot restore over new data, key revocation or financial/audit deletion. The isolated transactional rollback test is diagnostic only.

## Bank-side enrollment required

- Confirm the supplied ISD edition and subscribed incoming notification + MT940/MT942 services, account/currency list, Corporate ID and MT940 Identifier.
- Provide exact UAT service URL(s), IBM client ID/secret, primary and DR source IPs, approved Rikaz outbound IP, rate limits, maximum date windows, retention and statement-generation timezone/availability.
- Provide TLS/signing CSR subject/size requirements, issued client/signing certificates and chains, bank server trust chain, bank notification client certificate/chain, renewal/overlap/revocation procedure and any additional approved trust profile.
- Provide a working signing test vector identifying the exact compact bytes, RSA padding and PSS salt if relevant; choose the documented MT942 response variant.
- Confirm exact transaction identity equivalence across notifications/statements, original-reference fields for reversals, duplicate/corrected-delivery behavior, ACK fields/time format and replay/retry contract.
- Complete bank-side allowlisting and registration of the generated HTTPS callback, and supervised UAT acceptance before the separate approval for real connectivity. No actual UAT/bank acceptance has been claimed from simulator tests.

Operational trust-store/IP allowlist installation must be checked against the supplied bank CA/IP material before first real UAT. Certificate renewal under an unchanged trust profile is staged from the UI; a bank CA/trust-profile change requires the corresponding operational trust review. This is configuration, not an invented bank specification.

Primary runtime references: https://developers.cloudflare.com/workers/runtime-apis/nodejs/https/ and https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/ .
