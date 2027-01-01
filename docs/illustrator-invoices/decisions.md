# Decisions and open questions

## Confirmed inputs

| Decision | Basis |
| --- | --- |
| Use Notion for invoice operations and keep the workflow documentation in GitHub | Project request. This repository is public, so operational configuration belongs in the private finance workspace. |
| Use Notion’s Gmail trigger with an exact sender filter for illustrator intake | The illustrator usually invoices at calendar quarter end and emails infrequently. Delivery catches early and late invoices without a scheduled inbox scan. Each matching message uses a run, including unrelated mail. Keep both addresses in private Finance. |
| Use the shared Rope Burn Google account for submissions and responses, and use the current project lead's name | Project lead confirmation. Use the incumbent's name now. Update the name and authorized access when the role changes. |
| Request direct vendor payment through SOMArts and include the original invoice | Project request and the sample form's selected `Pay an Invoice` option. The form calls for a single request per payment. |
| An authorized `Approved` update in Notion authorizes automatic form submission | Project lead confirmation. The runner fills the form, uploads the original invoice, submits the reviewed version once, and captures the receipt. |
| Assign a numeric suffix when distinct invoices share a number | Project lead confirmation. Keep the original number and PDF, record the original-to-SOMArts reference in Notion, and reuse that mapping on retries. Check whether a repeat is the same underlying payment before assigning a new reference. |
| Enter the full payee mailing address printed on each invoice | Project lead decision after the first submission. Use the address from the original PDF for returning payees too. Route missing or unclear addresses to finance review. |
| Use the verified Bill.com email for all payees and leave bank fields blank | Project request. The form supports inviting the payee by email. |
| Seed the illustrator as a returning payee and mark the current W-9 and contract on file | Project lead confirmation. Use the same verified email for invoice intake and Bill.com. The first pilot used the previously confirmed address-on-file convention. Use the invoice address for future submissions. Store the concrete payee name and email in private finance settings. The current fiscal-year request needs the original invoice. The existing W-9 copy is on the project lead's computer. |
| Place People and Finance in the shared Rope Burn workspace | Project lead confirmation. Limit the Finance page to the current project lead and finance chair using their individual accounts. Set General access to `Only people invited` and check inherited access before seeding the payee. |
| Track W-9 uploads by vendor and a July 1–June 30 fiscal year | The sample says one W-9 upload per payee per year. The fiscal dates come from the project request. |
| Email failures to the shared Rope Burn inbox | Project request. Include the private invoice link, failed stage, and a concrete next action so the project lead or finance chair can resolve it. |

The supplied PDF is a filled example of the Model C form. It provides form labels, defaults, and instructions for a future submitter.

## Proposed choices to validate in the pilot

| Choice | Reason and test |
| --- | --- |
| Use an authenticated runner for the approved form | Test its Google authorization, file upload, duplicate handling, and confirmation capture before enabling the status trigger. Preserve the existing review approval on a one-invoice pilot. |
| Link payees to the People directory | A person can teach, make art, or hold other roles across programs. Finance can link to the People record from the Payees database and limit access to invoices and payment details. During setup, look for an existing directory to extend. |
| Keep tax documents with SOMArts or in restricted finance storage | The W-9 contains taxpayer information. Confirm ownership, access, secure intake, and retention before moving the existing file. |
| Send errors through a monitor independent of the agent | An agent may be unable to report its own outage. Start with a daily health check, a two-hour grace window, and escalation after one business day without acknowledgement. Verify both delivery and acknowledgement in the pilot. |
| Require confirmation before recording submission or payment | Retries after an uncertain response can create duplicate payment requests. Verify how to locate the SOMArts response copy and Bill.com payment status. |

## Inputs needed to configure the pilot

| Owner | Questions |
| --- | --- |
| Project lead and finance chair | Who can approve tickets or own the shared failure inbox when the project lead is away? |
| Project lead and finance chair | Confirm any grant or restricted funding before coding the request. |
| Project lead and finance chair | Choose organization-owned document storage if Rope Burn needs to retain a W-9. Confirm named finance access and retention before moving the local copy. |
| SOMArts | For future fiscal years, confirm which date controls near the cutoff, whether an unchanged prior W-9 can be reuploaded, and whether direct secure upload is available. |
| Workspace owner | Verify the first matching delivery in Run history. Validate the authenticated submission runner and failure notifier before enabling unattended submission. |

Use a synthetic invoice first. If the illustrator's actual invoices use an unusual format, finance can provide a redacted sample through the restricted intake path.

## Pilot findings

- The manual pilot read the original invoice attachment and saved a review draft in Notion. The published `New email received` trigger is now enabled with `From → Is` set to the verified sender. The next matching delivery will test the automatic path end to end. Manual runs remain available for missed or older invoices.
- The submission agent found an earlier receipt with the same invoice identifier for a different charge. The project lead confirmed the requests were distinct and chose a numeric suffix. The invoice ticket preserves the original identifier and records the assigned reference and reason.
- The personal Notion Agent needed a separate Google sign-in for the form. Its browser could not present the native passkey dialog in the pilot. The project lead signed in through its secure password prompt and completed Google's device verification. The agent uploaded the original invoice, submitted once, and recorded the submission date and receipt. The form emailed the response copy automatically, and the agent matched it in the shared inbox. The prompted run remains the verified live path.
- On December 31, the Mac Studio passed the Notion-triggered offline fixture with a synthetic PDF. The production Worker was deployed in Mac mode with submission disabled. The dedicated Google profile preflight and end-to-end production relay verification are pending. See the [production rollout](../../automation/somarts-dry-run/production/README.md).
- The one-time failure alert reached the shared inbox. The Invoices email automation is enabled for tickets entering `Submission blocked` or `Submission unconfirmed`. The new rule's end-to-end delivery still needs a test. A separate monitor for failures that never reach the queue remains proposed.
