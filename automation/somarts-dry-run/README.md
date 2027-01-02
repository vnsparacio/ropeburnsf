# SOMArts approval dry run

This Worker accepts an `Approved` webhook for one designated dummy Notion page. It fills an offline test form and attaches a synthetic invoice PDF. The browser has no network access, the fixture has a disabled Submit button, and the Worker has no production form destination, payment credentials, or submit routine.

## Test

```sh
npm ci
npx playwright install chromium
npm test
npm run build
```

GitHub Actions runs the same dummy approval through a hosted Chromium browser on changes to this folder. The test verifies invoice fields, the precise PDF attachment, the response-copy selection, and that other tickets and statuses are ignored. It does not use the live Notion connection or the SOMArts form.

The live sandbox test also passed. Changing the designated Notion dummy ticket from `Needs review` to `Approved` sent a webhook to the deployed Cloudflare Worker. Cloudflare logged that the browser dry run completed without submitting a form.

## Connect the isolated Notion test

1. Use a Rope Burn-controlled Cloudflare account with Browser Run. Deploy `ropeburn-somarts-dry-run` from this directory. Store `NOTION_WEBHOOK_TOKEN` and `TEST_TICKET_ID` as Worker secrets outside the repository. The ID must be the only row in the isolated dummy test database, in `Needs review`.
2. Confirm the deployed `/health` returns `formSubmissionEnabled: false`.
3. In the dummy database, create a database automation for `Status` set to `Approved`. Send a webhook to the Worker's `/notion/approved` endpoint. Include the `Status` property and add the `X-Rope-Burn-Webhook-Token` header. Keep the automation in the dummy database.
4. Change the dummy ticket to `Approved`. Confirm the Worker logs a successful dry run. The endpoint returns `dry_run_verified`, `invoicePdfAttached: true`, and `submitted: false`.

## Mac Studio sandbox

On December 31, 2026, changing the isolated Notion test ticket to `Approved` sent a real webhook through a temporary Cloudflare tunnel to the [Mac sandbox runner](mac-studio/sandbox.mjs). Installed Chrome checked 12 fields, verified the synthetic PDF byte-for-byte, and selected the response-copy option. The fixture was offline with Submit disabled. The saved result recorded `dry_run_verified`, `invoicePdfAttached: true`, and `submitted: false`. The hosted sandbox destination was restored and the tunnel was closed.

The [production Mac runner](production/README.md) is deployed with submission disabled. The sandbox test verifies local form filling and PDF attachment. Dedicated Google sign-in, the production approval trigger, and automatic receipt writeback are separate cutover checks.
