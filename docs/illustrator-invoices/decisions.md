# Decisions and open questions

## Confirmed inputs

| Decision | Basis |
| --- | --- |
| Use Notion for invoice operations and keep the workflow documentation in GitHub | Project request. This repository is public, so operational configuration belongs in the private finance workspace. |
| Start with the illustrator's invoices received in the Rope Burn inbox | Project request. The configured sender and mailbox addresses are private workflow settings. |
| Request direct vendor payment through SOMArts and include the original invoice | Project request and the sample form's selected `Pay an Invoice` option. The form calls for a single request per payment. |
| Use the verified Bill.com email for all payees and leave bank fields blank | Project request. The form supports inviting the payee by email. |
| Track W-9 uploads by vendor and a July 1–June 30 fiscal year | The sample says one W-9 upload per payee per year. The fiscal dates come from the project request. |
| Email failures to the shared Rope Burn inbox | Project request. The project lead and finance chair are the intended operators. |

The supplied PDF is a filled example of the Model C form. It provides form labels, defaults, and instructions for a future submitter. It does not authorize accessing old invoices, uploading tax documents, contacting payees, or creating payment requests during design.

## Proposed choices to validate in the pilot

| Choice | Reason and test |
| --- | --- |
| Finance approves and submits the reviewed draft in a signed-in browser | The request starts a vendor payment and requires an authenticated file upload. Test form mapping and confirmation capture before the first payment. |
| Start with manual intake if Custom Agents are unavailable | The workspace connection did not have access to the agent tool during design. Keep the queue and submission workflow available while testing agent eligibility and scoped attachment intake. |
| Keep tax documents with SOMArts or in restricted finance storage | The W-9 contains taxpayer information. Confirm ownership, access, secure intake, and retention before moving the existing file. |
| Send errors through a monitor independent of the agent | An agent may be unable to report its own outage. Start with a daily health check, a two-hour grace window, and escalation after one business day without acknowledgement. Verify both delivery and acknowledgement in the pilot. |
| Require confirmation before recording submission or payment | Retries after an uncertain response can create duplicate payment requests. Verify how to locate the SOMArts response copy and Bill.com payment status. |

## Inputs needed to configure the pilot

| Owner | Questions |
| --- | --- |
| Project lead and finance chair | Who approves, who submits using which Google account, and who handles the shared inbox when the primary owner is away? Where should the restricted Notion queue live? |
| Project lead and finance chair | What is the illustrator's approved payee name and Bill.com email? Has SOMArts paid the illustrator before, and is the mailing address unchanged? Is there a contract on file or a current version to upload? Does this expense ever use a grant or restricted funds? |
| Project lead and finance chair | Which organization-owned tax storage and secure upload method can finance use if SOMArts needs Rope Burn to retain a copy? Who has access, and what retention rules apply? |
| SOMArts | Does the yearly W-9 rule use July 1–June 30? Which date controls near the cutoff? May Rope Burn reupload a prior-year W-9 whose information is confirmed current, or is a newly signed form required? Can SOMArts accept it directly and confirm it is on file for the year? |
| Workspace owner | Is an eligible Notion plan available? Which inbox or approved file handoff can the agent read without opening access to existing W-9 messages? Can it read a synthetic invoice attached to a test email? |

Use a synthetic invoice first. If the illustrator's actual invoices use an unusual format, finance can provide a redacted sample through the restricted intake path.
