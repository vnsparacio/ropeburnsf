# Decisions and open questions

## Confirmed inputs

| Decision | Basis |
| --- | --- |
| Use Notion for invoice operations and keep the workflow documentation in GitHub | Project request. This repository is public, so operational configuration belongs in the private finance workspace. |
| Start with the illustrator's invoices received in the Rope Burn inbox | Project request. The configured sender and mailbox addresses are private workflow settings. |
| Use the shared Rope Burn Google account for submissions and responses, and use the current project lead's name | Project lead confirmation. Use the incumbent's name now. Update the name and authorized access when the role changes. |
| Request direct vendor payment through SOMArts and include the original invoice | Project request and the sample form's selected `Pay an Invoice` option. The form calls for a single request per payment. |
| Use the verified Bill.com email for all payees and leave bank fields blank | Project request. The form supports inviting the payee by email. |
| Seed the illustrator as a returning payee and mark the current W-9 and contract on file | Project lead confirmation. Use the same verified email for invoice intake and Bill.com. The mailing address is unchanged and on file with SOMArts. Store the concrete payee name and email in private finance settings. The current fiscal-year request needs the original invoice. The existing W-9 copy is on the project lead's computer. |
| Place People and Finance in the shared Rope Burn workspace | Project lead confirmation. Limit the Finance page to the current project lead and finance chair using their individual accounts. Set General access to `Only people invited` and check inherited access before seeding the payee. |
| Track W-9 uploads by vendor and a July 1–June 30 fiscal year | The sample says one W-9 upload per payee per year. The fiscal dates come from the project request. |
| Email failures to the shared Rope Burn inbox | Project request. The project lead and finance chair are the intended operators. |

The supplied PDF is a filled example of the Model C form. It provides form labels, defaults, and instructions for a future submitter.

## Proposed choices to validate in the pilot

| Choice | Reason and test |
| --- | --- |
| Finance reviews the draft and the project lead or a designated backup submits it in a signed-in browser | The request starts a vendor payment and requires an authenticated file upload. Test form mapping and confirmation capture before the first payment. |
| Link payees to the People directory | A person can teach, make art, or hold other roles across programs. Finance can link to the People record from the Payees database and limit access to invoices and payment details. During setup, look for an existing directory to extend. |
| Start with manual intake if Custom Agents are unavailable | The workspace connection did not have access to the agent tool during design. Keep the queue and submission workflow available while testing agent eligibility and scoped attachment intake. |
| Keep tax documents with SOMArts or in restricted finance storage | The W-9 contains taxpayer information. Confirm ownership, access, secure intake, and retention before moving the existing file. |
| Send errors through a monitor independent of the agent | An agent may be unable to report its own outage. Start with a daily health check, a two-hour grace window, and escalation after one business day without acknowledgement. Verify both delivery and acknowledgement in the pilot. |
| Require confirmation before recording submission or payment | Retries after an uncertain response can create duplicate payment requests. Verify how to locate the SOMArts response copy and Bill.com payment status. |

## Inputs needed to configure the pilot

| Owner | Questions |
| --- | --- |
| Project lead and finance chair | Who handles review, submission, or the shared inbox when the project lead is away? |
| Project lead and finance chair | Confirm any grant or restricted funding before coding the request. |
| Project lead and finance chair | Choose organization-owned document storage if Rope Burn needs to retain a W-9. Confirm named finance access and retention before moving the local copy. |
| SOMArts | For future fiscal years, confirm which date controls near the cutoff, whether an unchanged prior W-9 can be reuploaded, and whether direct secure upload is available. |
| Workspace owner | The shared Notion workspace reached its free block limit before database creation. Notion requires a plan that permits new blocks to create the directory and Finance page. Confirm an eligible plan and a scoped invoice source when enabling Custom Agent intake. |

Use a synthetic invoice first. If the illustrator's actual invoices use an unusual format, finance can provide a redacted sample through the restricted intake path.
