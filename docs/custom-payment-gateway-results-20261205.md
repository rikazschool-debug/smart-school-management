# Custom payment gateway — Rikaz test environment

## Verified results
| Item | Role / school / device | Result |
|---|---|---|
| Configure A: header authentication, SAR amounts, query verification | System manager / school A / desktop | Passed from screens |
| Configure B: Bearer, nested fields, halalas, HMAC-SHA256 | System manager / school B / desktop | Passed from screens |
| Select school and one default gateway | System manager / A and B / desktop | Passed |
| Unsupported verification activation | System manager / A / desktop + server | Refused |
| Pay 400 against a 1000 obligation | Guardian / A / desktop | 600 remaining, one internal 400 receipt |
| Opening/returning from hosted page | Guardian / A / desktop | No collection before verified status |
| Repeat confirmation / five concurrent confirmations | Guardian + server / A | Same collection and one receipt |
| Cancel / fail payment | Guardian / A / desktop | No additional collection |
| Wrong amount/currency/reference/transaction | Verified server confirmation | Refused |
| Unsigned webhook / another gateway's transaction | Public HTTP webhook | Refused |
| B signed webhook / five concurrent replays | Server / synthetic second child | One 100 receipt; acceptance child remains at 600 |
| Unlinked child / unauthorized staff / injected school-B gateway | Independent guardian/staff accounts | Refused |
| Guardian payment controls | Guardian / A / 390px phone | Visible, no horizontal page overflow |

Browser: **21/21**; server: **33/33**; targeted units: **73/73**; existing RLS regression: **96/96**.

## Limits
- These are **simulated providers**, not real provider sandbox transactions; no outbound provider payment was made.
- External-provider activation is **not complete**: it needs approved HTTPS host/documentation/credentials, DNS-resolution safety and a verified external sandbox test-payment flow. Non-simulated gateways cannot currently pass the required payment-test activation gate.
- Production configuration/activation is hard-disabled. Bank-transfer review and Wafeq accounting authority remain unchanged; the receipt is internal, not an official accounting confirmation.
- Test fixtures are removed or retired through the existing protected-history cleanup; no production changes, publishing or external messages.

## Evidence
Screenshots are in `custom-payment-gateway-2026-12-05/`: provider A/B configuration, school defaults, unsupported verification, guardian pay button, confirmation, 600 balance/400 receipt, cancellation/failure, phone and staff refusal.