# SOMArts production submission worker

The production Worker, `ropeburn-somarts-submit`, uses the scoped Notion Invoices connection and the SQLite-backed `SubmissionQueue` Durable Object. The deployed Mac Studio mode receives jobs over outbound HTTPS. The project lead approves the reviewed invoice in Notion. The runner uses the approved payee name, mailing address, Bill.com email, and other reviewed fields with the original PDF.

## Deployment status

On December 31, 2026, the production Worker was deployed in `mac-studio` mode with `ENABLE_SUBMISSION=disabled`. The Mac LaunchAgent `org.ropeburnsf.somarts-runner` is configured to start at user login and restart on exit. It was running and idle on January 1 with `enableSubmission` set to `false`. The production Notion approval webhook was recorded as off. The prompted Notion Agent remains the verified live submission path. Google rejected the earlier sign-in attempt in Cloudflare Browser Run.

The [Mac sandbox test](../README.md#mac-studio-sandbox) verified a real Notion test approval, Chrome form filling, and synthetic PDF attachment. After the production deployment, `/health` reported Mac Studio mode with submission disabled. Authenticated test requests to `/mac/claim` and `/mac/attempt` returned `submission_disabled`. A claim without a relay token returned HTTP 401. The January 1 audit GETs returned Cloudflare error 1010, so the remote status above refers to the deployment checks.

## Approval webhook payload

The Worker expects a page in the webhook’s `data` field with its parent database or data source, `last_edited_by.id`, `last_edited_time`, and `Status` set to `Approved`. Mac mode also requires the properties used by [the approval snapshot](policy.mjs). Verify the test event contains the selected reviewed fields and invoice file property before turning on the production webhook.

## Mac runner

The [runner](../mac-studio/runner.mjs) uses installed Chrome through Playwright and a dedicated `chrome-production` profile. It requests one job at a time with `/mac/claim`, prepares the form and PDF, and calls `/mac/attempt` before clicking Submit. The Durable Object rechecks the approval and records a single authorized attempt. The runner sends the result to `/mac/finish` and keeps a pending result in its local SQLite outbox until delivery succeeds. Receipt delivery can retry independently of the form.

The LaunchAgent runs the script with Node and passes the private runtime directory as its first argument. On the deployed Mac this directory is `.wrangler/mac-studio` relative to the automation folder. It contains `runner.json`, the dedicated Chrome profiles, SQLite state, and local logs. Keep runtime files, browser profiles, credentials, invoice PDFs, and logs outside version control. Use a Node runtime with `node:sqlite` support.

## Production cutover

1. With both submission switches off, have an operator sign in directly to the dedicated production profile in Chrome. Close the manual Chrome instance using that profile, then run `node mac-studio/runner.mjs .wrangler/mac-studio --preflight` from the automation folder. Verify the shared account and required form controls, including the upload question. The preflight is read-only with respect to the form.
2. Verify the full Worker-to-Mac-to-Notion path with an isolated Notion ticket, a private test form, and a synthetic PDF. Check receipt writeback and the failure-email rule. Exercise duplicate events, loss of Google sign-in, a restart, and an uncertain result after Submit.
3. Confirm the human approvers, new-ticket cutover, approved-fields payload, and historical exclusions. Keep prior receipts and excluded sources, references, matching charges, and PDF fingerprints in the duplicate guard. Require explicit operator approval before enabling the live webhook and both submission switches.
4. Reconcile the first authorized live invoice against one SOMArts receipt, the matching response copy, and one Notion record. For an uncertain outcome, reconcile the response copy or check with SOMArts before any retry.

## Local checks

From the automation folder, run `npm test` and `npx wrangler deploy --dry-run --config wrangler.production.jsonc`. On a Mac with Chrome installed, `PLAYWRIGHT_CHANNEL=chrome npm test` uses installed Chrome for the offline fixture.
