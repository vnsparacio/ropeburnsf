# Illustrator invoice workflow

Draft for review. Use Notion as the queue and audit trail for illustrator invoices. SOMArts receives the original invoice through its Model C Funds Request Form and pays the illustrator through Bill.com. Each request covers one payment.

## Current operation

The published Notion intake agent runs when the shared Gmail account receives a message from the verified illustrator address. It checks that message and any likely invoice attachment, skips unrelated mail, and checks for duplicates before preparing a `Needs review` draft. The first automatic run still needs verification. See [Check intake and recover a missed invoice](#check-intake-and-recover-a-missed-invoice).

The project lead reviews the draft and sets the ticket to `Approved` to record authorization. Start the submission run manually until the approval-triggered runner is configured and verified. See [Run a prompted submission](#run-a-prompted-submission).

## Target workflow

1. **Intake.** From the Rope Burn inbox, identify mail from the configured illustrator address. Treat the sender filter as a routing rule and verify the payee and Bill.com email against the finance-approved vendor record. Start with new mail. Finance can explicitly queue an older unpaid invoice after checking prior submissions. Accept a single identifiable invoice for the payment. Route a missing, unreadable, ambiguous, or revised invoice to review. Use the original attachment and capture its source message and filename in restricted Notion.
2. **Prepare.** Create or update a Notion invoice record. Extract the payee, invoice number, date, amount due, currency, and the full payee mailing address printed on the invoice. Record where the address appears in the source PDF. Combine these with the approved vendor record and the private form defaults. Use a review task for missing data, invoice and vendor conflicts, unexpected currencies, ambiguous totals, or potential duplicates.
3. **Review and approve.** The project lead checks the source invoice, amount, payee, Bill.com email, address, coding, and W-9 or contract needs. Changing the ticket to `Approved` in Notion authorizes the exact reviewed request. Record the approver, timestamp, and reviewed version. Reopen approval if any payment field, attachment, coding, or required documentation changes.
4. **Fill and submit automatically.** An authenticated submission runner handles the `Approved` status event, claims that approved version, opens the SOMArts form in the shared Rope Burn Google account, enters the reviewed fields, uploads the original invoice, and submits once. The approval recorded in Notion is sufficient for the runner to submit that version. Use the shared inbox for the response copy and the current project lead's name as requester. Enable a response copy if the form offers a choice, and verify the matching copy or receipt in the shared inbox. Persist receipt evidence and the submission timestamp before marking the request `Submitted`. Keep each past request's approver, requester, and submission evidence on handoff.
5. **Reconcile.** Keep the record submitted until SOMArts or Bill.com confirms payment. Record the payment date and a restricted reference. The sample gives a turnaround of up to 14 days. Start a follow-up at that point if payment is unconfirmed and adjust the threshold if SOMArts clarifies its timing.

Use `Received → Needs review / Awaiting W-9 → Approved → Submitting → Submitted → Paid` as the working states. Use `Submission blocked` when a failure stops work before submission and `Submission unconfirmed` for uncertain form outcomes after an attempt. Record the failure stage, concrete next action, and owner on the ticket. `Submitted` requires evidence of form receipt and `Paid` requires evidence of payment.

### Notion records and access

| Record | Fields |
| --- | --- |
| People | One record per person with a name, work contact details, active status, known working relationship such as employee or contractor, and roles such as teacher or artist. A person can have multiple roles. |
| Invoices | Internal ID, payee, source message and invoice reference, original invoice number or date fallback, separately assigned SOMArts invoice number when needed, invoice date, amount and currency, form draft, status, owner, approval version and time, requester name, submitter, submitted time and confirmation reference, payment confirmation, and current exception code |
| Payees | One record per person or business receiving payment. Link to the corresponding People record from the finance side where applicable. Include the approved invoice sender and Bill.com email, payee name, verified mailing address if available, and current contract status. |
| W-9 tracking | Vendor ID, fiscal year, status, received date if applicable, upload date if applicable, recorded-by field, and a restricted reference to the submission record |
| Workflow events | Opaque incident or record ID, run ID, stage, outcome, timestamps, attempt, error category, and acknowledgement and resolution state |

The invoice queue is the Invoices database with views for requests that need review and requests awaiting payment confirmation. Put People under Rope Burn HQ. Create Finance as a private page in the same Rope Burn workspace and put Invoices, Payees, and W-9 tracking under it. Use the Share menu to set General access to `Only people invited` and grant access to the project lead and finance chair at their individual accounts. Before adding real records, check the Share menu on Finance and its databases for inherited access or other grants. Keep the People directory available to the team members who need it and use a one-way relation from Payees to People so the directory can hold ordinary contacts and roles. A staffing signup can refer to a person without serving as their directory record. [Notion sharing and permissions](https://www.notion.com/help/sharing-and-permissions).

Give the intake automation only the access its job needs. Keep tax files, taxpayer IDs, bank details, and secure upload links out of Notion and the agent's configured sources. Store structured invoice fields and a source reference in Notion. Keep the raw mail in its original system. Use the source message and attachment identifier to make ingestion repeatable and a second check on payee ID and invoice number to catch copies by email. If the invoice has no number, flag same-payee and same-date candidates for manual comparison against the amount, currency, and source. Flag revisions and conflicting totals as review items. Use one submitter per record at a time and keep uncertain submissions on hold.

### Form mapping

Based on the supplied filled example. Store the form link, concrete defaults, and vendor details in the private finance workspace. Verify the live form and the submitter's account before the first live request.

| Form field | Source or rule |
| --- | --- |
| Email, Your name, Name of Fiscally Sponsored Project | Shared Rope Burn inbox, current project lead's name, and project name from private settings. Verify the Google account signed in for the upload. |
| To whom should this payment be directed? | Invoice payee, matched to the approved vendor record. |
| Payee's Mailing Address | Enter the full payee mailing address printed on the invoice and verified during review, including for returning payees. If it is missing, incomplete, ambiguous, or conflicts with the verified payee record, flag it for finance review before submission. Never enter `on file` as the default. |
| Email address of the person or entity getting paid | Verified Bill.com email. Confirm it if the invoice supplies a different address. |
| Routing Number, Account Number, Name on Account | Leave blank for the Bill.com email workflow. |
| Invoice #, Invoice date | Use the assigned SOMArts invoice number if present, otherwise use the original invoice number or the invoice date when the original is numberless. Keep the actual invoice date in the Invoice date field. |
| Expense Amount | Verified amount due and currency. Flag conflicting subtotals, credits, prior payments, or ambiguous currency. |
| Expense Account, Expense description | Private form defaults from the example. Use a finance-approved breakdown in the description if the expense is split. |
| Choose what kind of payment this is | `Pay an Invoice` for direct payment to the illustrator. Route a request someone has already paid to separate reimbursement review. |
| Grant or restricted funds, Accounts Payable notes | Fill when applicable from finance-approved coding or notes. |
| Upload invoice or receipts | Upload the original invoice. The sample shows a 10 MB per-file limit and up to 10 supported files. |
| Upload W-9 | Leave blank when the payee's W-9 is already on file for the request's fiscal year. Upload the signed W-9 when due under the sponsor policy. The sample shows one file, up to 10 MB, and one upload per payee per year. |
| Upload contract if applicable | Leave blank when the current agreement is on file. Upload the contract on first use or when an updated agreement is executed. The sample shows one file, up to 10 MB. |

Google requires signed-in respondents for file-upload questions, and the Google Forms REST API does not submit responses. The submission runner needs an authenticated browser or a submission interface that SOMArts authorizes and that supports the required attachment. Keep invoice details and tax data out of prefilled URLs. [Google Forms file uploads](https://support.google.com/docs/answer/7322334), [Google Forms API comparison](https://developers.google.com/workspace/forms/api/guides/compare-rest-apps-script).

### Approval event and submission recovery

- Start a submission only when an authorized approver sets Status to `Approved`. Use the authenticated actor or equivalent trusted approval evidence as well as the reviewed version. A name typed in a field alone is insufficient. Record an approval ID tied to the invoice and reviewed version.
- Use an atomic, durable claim for each approval and reject repeated or stale events. Confirm the approved data and original attachment before filling the form, and recheck the claim and approval immediately before submitting. Keep credentials in the approved browser or connected service. If the form requires a tax document that is not on file, route that request to finance for secure handling.
- If a distinct invoice shares an identifier, use a separate SOMArts invoice number. First check the same payee's existing Notion drafts and SOMArts receipts. Compare the source message, actual invoice and billing period, description, and amount to identify resends or revisions. A replay of the same payment reuses its existing record and reference. If two invoices are distinct, assign the lowest available numeric suffix starting at `-2`, reserve it for this invoice, and record the original-to-SOMArts mapping and reason in Review notes. Keep the original ID and PDF unchanged. If the comparison or availability is uncertain, route the ticket to finance review.
- If receipt is uncertain after a submit attempt, record `Submission unconfirmed` and alert the shared inbox. Check the response copy or confirm with SOMArts before retrying. If the process stops before submit, record `Submission blocked` and preserve the approval history. Return the ticket for a new approval if the reviewed payment details or documents change. A documented suffix for a distinctly verified invoice preserves the approval for the same charge.
- The published intake agent can read the shared inbox and write review drafts. Notion documents database status triggers for Custom Agents and interactive form filling in the personal Notion Agent browser. Prove the approval-triggered runner can authenticate, upload a PDF, submit once, and save the receipt before enabling unattended submission. [Notion Custom Agent triggers](https://www.notion.com/help/custom-agents#configure-triggers-schedules), [Notion Agent browser](https://www.notion.com/help/turn-on-web-browser-for-notion-agent).

### Run a prompted submission

1. Open the reviewed invoice in private Finance. Use the personal Notion Agent with Web Browser enabled and the approved ticket as context. Confirm that the approval and attachment match the current request and check for an existing receipt before continuing.
2. If prompted, sign in to the shared Google account in the browser's secure sign-in prompt and complete Google verification. The Gmail connection for intake and alerts has separate authorization. If the browser cannot complete the required sign-in method, record the blocker on the ticket and preserve the approval.
3. Use the [submission prompt](prompts.md#approval-triggered-submission-agent) to submit the reviewed invoice once. Capture the SOMArts confirmation and verify the matching response copy in the shared inbox. The pilot form sent the copy automatically. Save the receipt link and submission date in Notion. Reconcile any uncertain result before retrying.

### Proposed approval trigger

Set an Invoices database automation to send a webhook when Status becomes `Approved`. Send the ticket identity to an authenticated submission service. The service reads the private ticket through its scoped Notion connection, verifies the recorded approval and original invoice, and claims that approved version once. A private worker without an inbound URL can periodically check the approved queue. [Notion webhook actions](https://www.notion.com/help/webhook-actions), [Notion data source queries](https://developers.notion.com/reference/query-a-data-source).

Run the form steps in a dedicated browser profile on a Rope Burn-approved host. A finance operator signs in to the shared Google account in that browser. Use the reviewed address and other approved fields, upload the original invoice, and save the confirmed receipt on the ticket. A lost login stops the run before submission and records `Submission blocked` for the existing email rule. An uncertain result after Submit requires receipt reconciliation. Validate the complete path on a private test form with a dummy PDF before connecting the production approval trigger. [Playwright persistent browser contexts](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context).

The [hosted dry-run implementation](../../automation/somarts-dry-run/README.md) accepts approval for a designated dummy ticket and fills an offline form fixture. A live Notion sandbox approval triggered it successfully on Cloudflare. It has no live form destination or submission capability. Production approval remains a separate rollout.

The [production worker](../../automation/somarts-dry-run/production/README.md) has a separate deployment and a Notion connection limited to Invoices. It checks the approver, cutover date, current approval, structured payee and address details, original attachment, and prior requests. Submitted tickets and specifically excluded historical references fail before any form open. The worker records the submission attempt durably before clicking Submit, so a reboot or repeated webhook cannot repeat the click. Google rejected sign-in in the hosted browser, so live submission stays disabled pending a supported sign-in path.

## Annual W-9

- For the pilot payee, seed the current fiscal-year W-9 record and current contract status as on file, based on project lead confirmation. Leave unknown upload dates blank. For requests in that fiscal year under the current agreement, upload the invoice and leave the W-9 and contract fields blank. Future-year policy questions apply when a new fiscal year begins.
- Track a separate record per payee for each July 1–June 30 fiscal year. A June review flags active payees with upcoming payments. Each intake checks for a documented upload in the applicable year. Finance verifies which year to use for requests crossing June 30 until SOMArts confirms its controlling date.
- Confirm whether SOMArts accepts a legible, signed prior-year W-9 when the payee confirms their information is current and whether SOMArts needs it uploaded again. If it permits reuse, record the confirmation date and reupload if required. Get a new signed W-9 when the sponsor requires a fresh signature, the prior copy is missing or unsuitable, or information has changed. Keep the request in review if the sponsor's requirement remains unresolved. IRS guidance allows continued reliance on a previously accepted W-9 when reliance is otherwise permitted, including after a form revision. [IRS Announcement 2026-20](https://www.irs.gov/pub/irs-drop/a-26-20.pdf).
- Prefer a SOMArts-approved direct secure upload for future forms if available and ask for confirmation that SOMArts has the form for the relevant year. If Rope Burn needs a copy, use an organization-owned encrypted document vault with named finance users, MFA, and no public links. A dedicated vault in an organization-managed password manager that supports files is one option. Use Notion to track the year, status, and evidence of receipt. Give the illustrator a sponsor-approved or finance-approved secure upload method. [FTC guide to protecting personal information](https://www.ftc.gov/business-guidance/resources/protecting-personal-information-guide-business), [1Password organizational vaults](https://support.1password.com/create-share-vaults-teams/), [1Password document storage](https://support.1password.com/files/).
- The project lead holds the existing W-9 on a computer. If Rope Burn needs to retain it, have a finance owner copy it directly to the approved vault, verify the file opens and access works for the named owners, and then handle the local copy and any duplicates under the agreed retention policy. Record the custodian and the current-year status in Notion. For new uploads, retain the confirmation reference when available. Keep any temporary copy for a form upload under finance control.

## Check intake and recover a missed invoice

In **Rope Burn Invoice Intake → Settings → Triggers**, verify that **Mail → New email received** is on for the shared account and the **From → Is** filter matches the verified address in private Finance. The filter controls when the agent starts. The Mail connection controls mailbox access. [Notion Mail triggers and permissions](https://www.notion.com/help/connect-mail-to-custom-agents).

The illustrator usually bills at calendar quarter end. Delivery starts the run, so early and late invoices follow the same path. Each matching email can consume credits, including ordinary correspondence. Other senders and quiet periods generate zero runs through this trigger. There is no scheduled inbox scan. [Notion credit usage](https://www.notion.com/help/buy-and-track-notion-credits-for-custom-agents).

1. When the next matching email arrives, check **Run history** for the mail event. For an invoice, match the source message to one ticket in **Invoices**. For unrelated mail, expect the agent to stop before opening the queue.
2. If an expected draft is missing, confirm delivery and the exact sender. Check the trigger, Mail connection, available credits and run errors. Review the original PDF if extraction failed and leave unresolved fields blank for finance.
3. For a missed or historical invoice, check the queue and prior submissions first. If still unprocessed, use the [manual fallback](prompts.md#invoice-intake-agent) with a date range covering the message. Reuse a matching draft and flag revisions for review.

## Failure alerts and reconciliation

Send operational failure alerts to the shared Rope Burn inbox using a delivery service with credentials independent of the invoice agent. The Invoices database automation is enabled to email the shared inbox whenever a ticket enters `Submission blocked` or `Submission unconfirmed`. The email links to the ticket, where Review notes records the failed step and next action. The rule’s Gmail sender is connected. Verify delivery on a test status change before relying on it. The rule covers failures the runner records. Use a separate health check to catch a failed runner that never writes a status. The project lead and finance chair share triage, with one person acknowledging each incident in Notion. Track alert delivery failures separately from invoice failures. [Notion database email automations](https://www.notion.com/help/database-automations#send-mail).

| Condition | Proposed response |
| --- | --- |
| Agent or connector error, inaccessible original attachment, or failed queue write | Record a sanitized event when possible. Retry transient read or write errors up to twice with backoff, using the same intake key. Email the shared inbox once the error is actionable. |
| Agent disabled, permissions revoked, exhausted credits, or a matching message without a run | Check connector and queue access independently. Compare confirmed matching deliveries with run history. Quiet periods are normal between invoices. |
| Form or upload error, Google authentication lapse, changed fields, or missing submission confirmation | Record the failed stage, invoice link, and next action in Notion and email the shared inbox. Alert on a stale `Approved` or `Submitting` state if the runner cannot record the outcome. Reconcile any uncertain result before a retry. |
| Awaiting human review, due W-9, or payment overdue | Keep these as queue reminders, with an owner and a due date. Surface overdue items in a digest. |
| Monitor or alert delivery fails | Use the monitor provider's independent health and delivery reporting. Record and verify receipt of a scheduled test in the shared inbox. Confirm an alternate destination separately if coverage during a shared-mailbox outage is required. |

Use a stable incident key per failure stage and invoice or health check. Notify on open, escalate if unacknowledged after one business day, and record recovery. The alert includes the stage, timestamp, work item or run ID, a short reason code, the next action, and a permission-checked Notion link when available. Keep invoice details, email bodies, attachments, taxpayer IDs, payment details, and raw errors out of alerts and logs. The queue tells the operator which work item to open.

## Pilot acceptance

- Verify that mail from another address produces no intake run. An unrelated message from the configured sender should produce one run and no ticket.
- A synthetic invoice from the configured sender generates one correctly filled record. Reprocessing the same message or receiving a resend preserves one payable request. A distinct invoice, a numberless invoice, and a revised invoice follow their expected review paths.
- An unreadable invoice, ambiguous amount, unknown vendor details, or payment-email change blocks approval. The reviewer can trace the amount to the source and see which fields were verified.
- The returning pilot payee's recorded W-9 and contract let a current-year draft proceed with the invoice attachment. A new fiscal year, a June 30 crossover, and a changed payee record exercise the W-9 review rules without tax data in the agent or logs.
- A simulated connector failure, disabled agent, missed trigger, and uncertain upload each produce actionable alerts at the shared inbox. A transient retry leaves one record. Check that the independent monitor still alerts when the agent cannot run.
- An authenticated approval event for an unchanged version invokes the runner exactly once. Verify all fields, upload behavior, and receipt capture using a test form before enabling unattended submission. Exercise repeated approvals, simultaneous events, changed attachments, an expired browser login, and a timeout after submit. For the first authorized real submission, confirm receipt before starting the next request.

See [decisions and open questions](decisions.md) and [draft configuration and prompts](prompts.md).
