# Rope Burn SF newsletter

Rope Burn SF uses an organization-owned Notion custom agent to prepare monthly Wix Email Marketing campaigns. Organization Gmail handles review and approval. Wix delivers the approved campaign to current subscribers. This repository documents the design. The live settings, account links, and issue history are maintained in Notion at **Rope Burn SF | HQ → Newsletter | Operations runbook**.

## Schedule and editorial sources

The agent starts the upcoming issue four calendar days before the first of its month at 9 a.m. Pacific. Notion’s fixed monthly triggers run on the 25th, 26th, 27th, and 28th. Each checks the calendar date in `America/Los_Angeles`. Only the matching date starts an issue. Use the issue month as the key and check for an existing record or Wix draft before creating either.

| Days in the preceding month | Draft day |
| --- | --- |
| 28 | 25th |
| 29 | 26th |
| 30 | 27th |
| 31 | 28th |

The standard issue has a cleared header image when available, a TL;DR, the issue month’s Rope Burn on the second Thursday and Knotty Bird on the third Saturday, volunteer signup, and OGAWA jute until the team retires that section. It also previews confirmed special events in the following calendar month. Live listings and authorized organizer handoffs establish event readiness. The tentative planning calendar is excluded as a source for one-off classes. Conflicting facts are surfaced in review.

## Draft and approval lifecycle

1. **Draft in Wix.** Create the campaign on the existing production site. Set the issue-specific email subject at creation, record the Wix campaign ID in Notion, and use it for subsequent edits. If a separate internal title is useful, the Wix dashboard supports a manual rename. See [Wix campaign management](https://support.wix.com/en/article/email-marketing-managing-your-campaign).
2. **Review in Gmail.** Send the designated organization inbox a private, versioned review with the Wix draft and material needed to check it. The issue record connects the campaign, review version, Gmail thread, and delivery status.
3. **Revise or approve.** A revision creates a new review version and thread. An approval applies only to the latest review, must come from the designated mailbox in its thread, and must identify the issue and version explicitly. The agent checks for replayed messages, older versions, quotes and its own mail. Material changes after approval require a new review.
4. **Resolve recipients and deliver in Wix.** Confirm the saved draft matches the approved version and remains unsent. Query current opt-in status and quota, send with the verified recipient set, and read Wix back to confirm acceptance. The log records approval and Wix delivery state independently.

## Subscriber scope

Query Wix Contacts for `info.extendedFields.emailSubscriptions.subscriptionStatus` equal to `SUBSCRIBED` immediately before publishing. Read and reconcile all pages with the reported total, require a nonzero count of distinct valid contact IDs, verify quota, and supply those IDs as `emailDistributionOptions.contactIds`. The membership comes from current opt-in status. Dashboard labels, segments, and unfiltered contacts can diverge from that status. Keep the individual IDs transient and record the count and result in the restricted operations log. See [Wix Contacts sample flows](https://dev.wix.com/docs/api-reference/crm/members-contacts/contacts/sample-flows) and [Wix Publish Campaign](https://dev.wix.com/docs/api-reference/business-management/marketing/emails/email-marketing/campaign/publish).

Stop before sending when the consent query, exact recipient set, quota, latest approval, or saved draft is uncertain. If delivery returns an ambiguous response, inspect the existing campaign for queued, sending, or sent status before any retry. For an approved manual finish, confirm the same version and use **Target group → Subscribers** in the dashboard. See [Wix recipient selection](https://support.wix.com/en/article/email-marketing-adding-recipients-to-your-campaign).

## Source and access decisions

| Decision | Reason |
| --- | --- |
| Run in organization-owned Notion | The recurring schedule and approval workflow can continue during a maintainer handoff. GitHub, a local machine, and the paused Codex schedule have no runtime role. |
| Use Wix for drafts and delivery, and Gmail for review | The editor, campaign record, and subscription status stay with the email marketing system. Review happens privately in the organization inbox. |
| Use the verified public volunteer form URL | A generic page reader missed the older form embedded in Wix. Test the current form signed out so recipients reach the intended public view. |
| Use cleared photos from the organization’s Drive | Folder visibility and file retrieval can differ. Check that the agent can retrieve the specific approved file. Fall back to the existing Wix-hosted logo if no cleared photo is available. |
| Track drafts by campaign ID | The issue subject helps humans recognize the draft, and the stable ID ties revisions and delivery checks to the same campaign. |

## Operating modes and verification

- **Preflight** reads configuration and checks sources and delivery readiness. A missing mode defaults here.
- **Draft and review** allows drafting and review correspondence. A human can finish an approved subscriber send in the Wix dashboard.
- **Live** permits delivery after current approval and verified subscriber scope. To suspend the full workflow, disable the schedule and mail triggers in Notion, and check Wix separately for any previously queued campaign.

Setup checks exercised Wix draft creation and a revision, a private review email to the original test inbox, reply-trigger configuration for the operating inbox, the subscribed-contacts query and quota read, and retrieval of a directly shared cleared Drive image. That setup did not exercise live subscriber delivery or the full reply loop using the operating mailbox. The Notion runbook and issue log carry the current operational status and results. For connection and maintainer access details, see [Notion mail connections](https://www.notion.com/help/connect-mail-to-custom-agents) and [Notion agent sharing and permissions](https://www.notion.com/help/custom-agents-sharing-and-permissions).
