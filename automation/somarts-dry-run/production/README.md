# SOMArts production submission worker

The production Worker, `ropeburn-somarts-submit`, uses the scoped Notion Invoices connection and the SQLite-backed `SubmissionQueue` Durable Object. The deployed Mac Studio mode receives jobs over outbound HTTPS. The project lead approves the reviewed invoice in Notion. The runner uses the approved payee name, mailing address, Bill.com email, and other reviewed fields with the original PDF.

## Deployment status

On December 31, 2026, the production Worker was deployed in `mac-studio` mode with `ENABLE_SUBMISSION=disabled`. The Mac LaunchAgent `org.ropeburnsf.somarts-runner` is configured to start at user login and restart on exit. It was running and idle on January 1 with `enableSubmission` set to `false`. The production Notion approval webhook was recorded as off. The prompted Notion Agent remains the verified live submission path. Google rejected the earlier sign-in attempt in Cloudflare Browser Run.

The [Mac sandbox test](../README.md#mac-studio-sandbox) verified a real Notion test approval, Chrome form filling, and synthetic PDF attachment. After the production deployment, `/health` reported Mac Studio mode with submission disabled. Authenticated test requests to `/mac/claim` and `/mac/attempt` returned `submission_disabled`. A claim without a relay token returned HTTP 401. The January 1 audit GETs returned Cloudflare error 1010, so the remote status above refers to the deployment checks.

## Approval webhook payload

The Worker expects a page in the webhook’s `data` field with its parent database or data source, `last_edited_by.id`, `last_edited_time`, and `Status` set to `Approved`. Mac mode also requires the properties used by [the approval snapshot](policy.mjs). Verify the test event contains the selected reviewed fields and invoice file property before turning on the production webhook.

## Validation on January 2, 2027 UTC

| Check | Result |
| --- | --- |
| Production preflight | The dedicated Mac Chrome profile authenticated to the shared account. The actual SOMArts form exposed the invoice fields, the invoice PDF upload control, and a notice that Google emails a copy of the response. The preflight entered no invoice data and sent no response. |
| Notion approval and duplicate handling | Actual approval transitions from a private test database reached a temporary Cloudflare Worker and leased jobs to the Mac. Replayed webhooks were rejected as already recorded. A new approval on an unconfirmed test ticket did not reopen its lease. |
| Missing Google session and alerts | A disposable signed-out Chrome profile reported `Submission blocked` before requesting submit authorization. The isolated email rule delivered test alerts to the shared inbox. This exercised the missing-session failure path without revoking any existing Google session. |
| Private form and runner recovery | The isolated approval arrived at 00:55:15 and received one submit authorization at 00:55:27. Google recorded exactly one response with the synthetic PDF. The relay deliberately held a confirmed result at 00:55:37. The receipt survived a runner restart in SQLite, reached the Worker at 00:55:38, and was written to Notion as `Submitted`. The outbox was empty afterward. |
| Uncertain outcome | Earlier attempts stopped at Google’s form validation or the response guard. The relay recorded `Submission unconfirmed` and allowed no automatic retry. Google’s response count and replay results confirmed those attempts did not create duplicate responses. |
| Production isolation | The live Worker reported submission disabled in Mac Studio mode. The local production runner stayed configured to idle. The production Notion database listed no approval webhook. The temporary runner used its own Chrome profile, restricted test form, Notion database, and Cloudflare queue. |

The validation fixed live question labels, explicit dropdown selection, readiness during draft restoration, the account-scoped Forms response path, and the Mac Chrome credential-store behavior. The PDF fetch refuses redirects using manual redirect handling so it works on the configured Workers compatibility date. When a restricted Notion connection cannot resolve the approver for the People property, the verified Notion user ID and approval time remain in the private audit trail. These fixes are in this PR for review. The production Worker and LaunchAgent still require a reviewed rollout.

The temporary Worker endpoint was verified absent after cleanup. The test database, private form, and upload folder were moved to Trash. Temporary local state and deployment credentials were removed. The signed-in production Chrome profile remains available for preflight.

## Mac runner

The [runner](../mac-studio/runner.mjs) uses installed Chrome through Playwright and a dedicated `chrome-production` profile. It requests one job at a time with `/mac/claim`, prepares the form and PDF, and calls `/mac/attempt` before clicking Submit. The Durable Object rechecks the approval and records a single authorized attempt. The runner sends the result to `/mac/finish` and keeps a pending result in its local SQLite outbox until delivery succeeds. Receipt delivery can retry independently of the form.

The LaunchAgent runs the script with Node and passes the private runtime directory as its first argument. On the deployed Mac this directory is `.wrangler/mac-studio` relative to the automation folder. It contains `runner.json`, the dedicated Chrome profiles, SQLite state, and local logs. Keep runtime files, browser profiles, credentials, invoice PDFs, and logs outside version control. Use a Node runtime with `node:sqlite` support.

## Production cutover

1. Merge the reviewed fixes through the normal review process. Deploy the reviewed production Worker using its protected deployment settings with `BROWSER_EXECUTION=mac-studio` and `ENABLE_SUBMISSION=disabled`. Sync the reviewed runner files and dependencies to the Mac. Keep the existing private settings, Chrome profile, outbox, and historical duplicate exclusions. Keep `enableSubmission` set to `false` while restarting the LaunchAgent and rerunning the actual-form `--preflight`.
2. Confirm that the production `GET /health` shows `mac-studio` and `formSubmissionEnabled: false`, and confirm that the local runner reports idle. Confirm the permitted human approvers, new-ticket cutover, and exact reviewed-fields payload. Create or verify a disabled production Notion webhook that runs only when Status changes to `Approved` and sends the required properties to the production Worker with the existing private authentication header. Keep the historical exclusions and durable duplicate claims.
3. Obtain explicit operator approval. Enable the Worker first, then set the Mac’s `enableSubmission` to `true` and restart `org.ropeburnsf.somarts-runner` so it reads the new setting. Verify the worker’s health and the Mac’s polling state before enabling the Notion approval webhook. Process only newly approved tickets in the agreed cutover window.
4. Reconcile the first authorized live invoice against exactly one SOMArts receipt, the corresponding shared-inbox response copy, and the matching Notion record. For an uncertain result, check the shared inbox or SOMArts before any retry. To stop intake, turn off the approval webhook, disable the Worker and the local switch, restart the LaunchAgent, and check health and the local idle log. Preserve any `Submitting` or `Submission unconfirmed` records for reconciliation.

## Local checks

From the automation folder, run `npm test` and `npx wrangler deploy --dry-run --config wrangler.production.jsonc`. On a Mac with Chrome installed, `PLAYWRIGHT_CHANNEL=chrome npm test` uses installed Chrome for the offline fixture.
