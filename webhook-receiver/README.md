# Sickening Events webhook pilot

Sickening support offered a custom outbound webhook, so the preferred design is push rather than polling their API. No Sickening API key is required for the push route. Authenticating the sender is still essential. The previous read-only API bridge proposal remains a separate fallback.

## Safety and current scope

This Cloudflare Worker is a **synthetic-only** inbox. It cannot update Notion, send Gmail, change ticket/payment state, or publish an event. The deployment defaults to locked; even a properly authenticated order is rejected unless its event and order IDs are explicitly allowlisted. Do not ask the provider to send real orders yet. Do not put sample order IDs, payloads, customer data, or secrets in this public repo. No payload logging. Private KV expires receipts after 72 hours; payloads can only be retrieved using a separate operator secret. KV is eventually consistent, so concurrent identical deliveries may overwrite the same key; do not treat this as a transactional enrollment ledger.

## Provider handshake (not yet confirmed)

Ask Sickening to supply a synthetic example of the full order webhook, including event ID/title, order ID/status, created/updated time, purchaser contact, all ticket line items (type ID/name, quantity, unit amount, currency, discounts, fees, total paid/balance if supported), and every attendee/question response (question ID/label, answer, attendee or line-item association). Couple tickets must preserve both participant associations; do not infer people from ticket count. Include delivery ID, notification kind, changed/cancelled/refunded order states, retry policy and ordering semantics if available. Only use the four existing synthetic orders for initial tests. Do not send card details.

Proposed HTTPS contract (not claimed as Sickening's actual schema):
- POST /webhook/sickening, Content-Type application/json; one synthetic order per payload.
- Prefer provider-specified timestamped HMAC SHA-256; the implemented candidate uses X-Sickening-Timestamp (Unix seconds), X-Sickening-Signature (sha256=<lowercase hex>), signing the exact timestamp + "." + UTF-8 request body; five-minute clock window. Or an Authorization: Bearer <random secret> header. Confirm actual signing scheme first; adapt code if needed. Exchange secrets securely, never via public documentation or URLs.
- IDs read at explicitly configured JSON paths; e.g. ["event_id"] and ["order_id"] are illustrative only. In production, scope and schema must be validated against actual samples.
- 202 means captured in private pilot KV (not enrolled); 401 invalid auth, 403 outside pilot, 422 missing ID fields, 503 locked/unavailable. Define which response codes provider retries. 400/405/413/415 malformed/unsupported delivery.
- Each semantically identical JSON payload gets a deterministic digest; repeat payloads converge on one receipt key. Changed payloads produce separate receipts. Use delivery ID and version ordering in later production design.

## Deploy locked (free-tier subject to account limits)

1. Run `node --test webhook-receiver/test/*.test.mjs`. Local tests use fake data and mock KV.
2. In Cloudflare Workers, create a dedicated Worker named `ropeburn-sickening-webhook-pilot`, deploy `src/worker.mjs`, or use Wrangler from this folder (`npx wrangler deploy`). Keep observability/request-body logging off; no production service binding. Confirm the actual workers.dev HTTPS URL and test GET /health; expect ingestion=locked and POST 503. Do not reuse the Telegram reminder Worker.
3. Create a private dedicated KV namespace; bind as `PILOT_RECEIPTS`. Configure private vars `PILOT_EVENT_ID`, `PILOT_ORDER_IDS` (JSON array of the four synthetic order IDs), `EVENT_ID_PATH_JSON`, `ORDER_ID_PATH_JSON` (JSON array of path keys). Set encrypted independent secrets `WEBHOOK_SECRET`, `OPERATOR_SECRET` (at least 32 random characters), only after coordinating authentication with Sickening. No tokens in URLs.
4. Only after the provider confirms the actual authentication scheme and field paths, update code if needed, set `AUTH_MODE` to bearer or hmac, then `CAPTURE_ENABLED=true`. Verify synthetic mode and authenticated rejection/receipt behavior.
5. Operator can list receipt digests at GET /pilot/receipts?order_id=<synthetic ID> and inspect one at GET /pilot/receipt/<digest>?order_id=<synthetic ID>, using separate operator bearer auth. Never paste raw answers in GitHub or shared Notion.
6. Once all four synthetic examples have arrived, compare the actual field names, counts (single, couple, multiple and mixed standard/reduced tickets), price/payment status, and every survey answer against the current signup questionnaire. Test failed auth, malformed delivery, duplicate, retries, changed/cancelled/refunded events if supplied, and absence of real orders. Disable capture again. Remove pilot records after inspection (or allow TTL).
7. Only after signoff, design a production ingestion layer that minimizes sensitive information, uses reliable durable idempotency/reconciliation and protected Notion credentials, maps attendees and payment obligations separately, and stages a private Notion test before enabling welcome/reminder automation. Do not activate production on a successful webhook receipt alone.

## Enrollment workflow target

Sickening order + answers -> authenticated receiver -> validated, idempotent normalization -> private Notion enrollment records -> enrollment agent handles welcome, reduced-rate/payment-plan review and payment follow-ups. Payment plans have until start of class four. Never send reminders when settled, refunded, cancelled, disputed, or awaiting assistance review; require accurate authoritative payment reconciliation. Preserve NOTAFLOF. Standard couple and individual ticket options precede discounted options. Agent and email automation remain disabled until full end-to-end approval.

## Deployment record — 2027-01-01
- Dedicated Worker deployed manually in the existing Rope Burn Cloudflare account; no new paid plan and no change to existing Workers.
- HTTPS health check verified `{"status":"ok","mode":"synthetic-pilot","ingestion":"locked"}` after binding empty isolated KV. The actual callback URL and synthetic test allowlist are recorded in the private Notion Enrollment Desk (not the public repository).
- Runtime capture explicitly false and auth disabled; test event and all four synthetic order IDs configured privately. Logs/traces/issues disabled; no export destinations. Actual field paths and independent secrets intentionally unset until Sickening confirms its webhook contract. No provider data has arrived, and no production transfers, database writes or messages are enabled.
- Dashboard compatibility date is 2027-01-01. Manual deployment matches source with the explicit TextDecoder ignoreBOM option required by the Workers editor. Keep manual settings when updating; never overwrite private settings with repo defaults except to deliberately re-lock.
- Before opening capture, confirm vendor auth/field paths and secure secret exchange, run live negative and synthetic positive tests, then validate all four provider deliveries. CI tests mock KV; real delivery and Notion ingestion are not yet proven.
