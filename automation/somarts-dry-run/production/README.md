# SOMArts production submission worker

The production worker is separate from the sandbox and starts with submission disabled. It accepts status events from Invoices, uses a Notion connection scoped to that database, and submits in a signed-in Cloudflare Browser Run session. The finance reviewer uses the structured Payee name, Payee mailing address, and Bill.com email properties with the original PDF and the other reviewed invoice fields.

## Rollout status

Google rejected sign-in in the hosted Browser Run session with “This browser or app may not be secure.” The session was closed and production submission is disabled. The saved approval stays in Notion, and the prompted Notion Agent browser is the verified submission path. To continue testing the hosted path, first verify sign-in in a supported browser environment or use a submission interface approved by SOMArts. [Google supported-browser guidance](https://support.google.com/accounts/answer/7675428?co=GENIE.Platform%3DDesktop&hl=en).

### Validate a hosted desktop

Use a persistent desktop approved by Rope Burn and sign in manually to the shared Google account in ordinary Chrome. Open the SOMArts form there and verify that Google accepts the account and offers the PDF upload. Test the replacement browser runner with a dummy invoice and an offline or private test form before connecting the production trigger. Keep the signed-in browser profile on the desktop. Keep the existing Notion approval checks and Cloudflare submission ledger as the authority for each attempt, including the historical invoice exclusion.

## Rollout and replay protection

- Set the new-ticket cutover and permitted human approver IDs in the private deployment configuration. Explicitly exclude the historical submitted ticket, its original source message, and the references from prior receipts. Existing submission or payment evidence blocks a reapproved ticket. Use the assigned SOMArts reference when present.
- Verify the real hosted Google session with a read-only preflight. Keep the approved workspace, form URL, Google account, API tokens, and integration details in protected deployment settings. The project lead signs into a fresh hosted browser and the worker saves the verified session in its private Durable Object storage.
- The production Notion automation sends the `Status` property when Status becomes Approved. The worker rereads the ticket and checks the approving actor, version, invoice details, and prior receipts in Notion. The durable queue claims the ticket and reference, source email identifier, and original PDF digest. Duplicate events and historical tickets cannot reach the Submit step.
- Recheck the unchanged ticket before allowing one Forms POST. Record the submit attempt before the click, then save the confirmation and date on the ticket. If the confirmation is uncertain, reconcile the response copy before retrying. The worker can retry recording the outcome without attempting the form again.
- Verify the live trigger and signed-in account before enabling submission for new tickets. Keep the sandbox separate. An actual approved invoice is the first production submission. The unattended failure email from an integration-written status change still needs verification.

## Deployment checks

From the parent folder, `npm test` checks historical exclusions, stale approvals, copied references and source emails, approved field extraction, and the separate no-submit sandbox. `npx wrangler deploy --dry-run --config wrangler.production.jsonc` builds the production worker. A production deployment takes a separate, private secrets file. Keep `ENABLE_SUBMISSION` disabled during setup. The `/health` endpoint reports whether submission is enabled.
