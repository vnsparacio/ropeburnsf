# Volunteer intake and staffing operations

Use the [Rope Burn SF volunteer page](https://www.ropeburnsf.com/volunteer) to express general interest. Organizers start in Notion HQ under **Volunteers and staffing** for event signups, runbooks, the instructor roster, and the restricted Volunteer Desk.

## How the pieces fit

```mermaid
flowchart LR
    Wix[Public Wix volunteer page] --> Form[Public Notion interest form]
    Form --> Leads[Restricted volunteer responses]
    Leads --> Welcome[Notion welcome automation]
    Welcome --> Mail[Welcome email with volunteer Telegram invite]
    Roster[Notion event staffing views] --> Agent[Staffing Agent]
    Agent --> Bridge[Scoped Telegram actions]
    Agent --> Queue[Restricted Dore email queue]
    Queue --> Gmail[Notion Gmail automation]
    People[People database] --> Instructors[Fundamentals instructor view]
```

| Area | Source of truth | Design decision |
| --- | --- | --- |
| General volunteering | The Notion form and its restricted Volunteers database | Wix provides the branded entry point. The native Notion form writes directly to its database and accepts respondents without a Notion account. The retired Google Form and its response sheet serve as migration references. Imported rows are excluded from welcome emails. |
| Site presentation | The Wix Volunteer page | Wix owns the responsive banner above the embed. This keeps the banner and its desktop/mobile sizing under site-editor control. The form uses Notion's embed URL; the standalone public form is a direct fallback. |
| Event signups | The annual staffing database | One row per event, with role columns and filtered views. Jam, Knotty Bird, Fundamentals, and fair staffing use the same database. A general volunteer interest form submission does not claim a dated shift. |
| Scheduled recruitment | The existing Staffing Agent | Reuse the existing agent for the same staffing source. Route Jam and Knotty Bird reporting, Fundamentals, and Dore by trigger. The recruiting connection exposes separate actions with fixed audiences and a delivery ledger. |
| Instructor contacts | People | Keep one record per person. The Fundamentals rotation checkbox supplies a filtered instructor view. That view hides work email. Access to the underlying People database controls access to the contact records. |
| Enrollment | The restricted Fundamentals enrollment workflow | The staffing sheet needs the verified count of couples and the assigned instructors. Student registration and payment records stay in the enrollment workflow. |

## Operating calendar

All schedules use Pacific time.

| When | What happens |
| --- | --- |
| Thursdays at 10 a.m. | Run the existing Jam and Knotty Bird reporting. During the Dore campaign window, also check remaining Dore coverage and delivery status. |
| First of the month at 9 a.m. | Check the following month's Fundamentals signup. Track Lead Instructor and On-Call Instructor separately. Send the vacancy or availability ask to leadership and the volunteers teaching topic when a role is blank. |
| June 15 at 9 a.m. | Start Dore recruiting once the Notion signup is open and date, slot capacity, and vacancies are confirmed. The same Dore signup view is the call to action in Telegram, recruitment emails, and the June and July newsletter copy. |
| After a Dore staffing property changes | Reconcile named shift, setup, or teardown claims for eligible future events. Match a claimant to a verified volunteer email and ask for a shirt size once per person per event year. Record the reply in the restricted follow-up table. |

### Fundamentals

One Lead Instructor teaches by default. The On-Call Instructor joins at eight or more verified couples. With an unknown count, ask about optional availability and confirm the actual count with the cohort administrator. Use confirmed dates when available and label planning rows as tentative. The operating playbook contains the leadership nomination message for future instructors.

### Dore

The June 2026 newsletter used a general volunteer ask. July used a direct booth callout both in the quick summary and in the issue body. The June and July 2027 callouts are prepared in the newsletter scaffold. Editors still need to add or verify them in the actual issues and check that readers can access the signup.

Recruitment email drafts are prepared before requesting the Telegram post. Confirmed Telegram delivery releases the matching individual emails in the same run. An unknown or blocked Telegram outcome leaves the emails in Draft for reconciliation. Telegram and recruitment email form one campaign per fair year. Subsequent checks track remaining vacancies. Exclude opted-out, duplicate, and synthetic responses. Genuine historical volunteers remain eligible for Dore recruitment.

## Checks and troubleshooting

- **Blank form or refused connection.** Check the live Wix page signed out. Use the Notion embed URL in the Wix frame and keep the direct public form available as a fallback. Use Wix preview on desktop and mobile before publishing layout changes.
- **Missing welcome.** Confirm the new row has a valid email, is eligible for the welcome view, and has the expected status. Check actual delivery in the mailbox. Use the received message to confirm delivery. Check Sent mail before manually retrying.
- **Missing or uncertain outreach.** Compare the agent run history, delivery reference, destination, and private email queue. Keep unknown deliveries pending until the destination is reconciled. Avoid resetting Ready or Sent messages to trigger a resend.
- **Maintenance after changes.** Run a preview for each recruiting branch. For intake changes, submit one clearly labeled synthetic response from the live Wix page to a controlled inbox, verify the row and received invite, and move the test row to Notion Trash.

## Verification

| Check | Evidence |
| --- | --- |
| Public intake and welcome | On January 1, 2027, a test submitted through the published Wix embed landed in Notion and received the welcome with the volunteer Telegram invite roughly two minutes later. The test row was moved to Trash and verified absent from the active database. The published desktop and mobile layouts were also reviewed. |
| Recruiting actions | Read-only Fundamentals and Dore previews returned no-send results. The local bridge test suite checks routing, preview behavior, duplicate suppression, readiness, and connection separation. |
| Dore email automation | A synthetic test to the organization mailbox verified the private email queue's send transition. The actual campaign is conditional on the fair signup opening and will be verified during the first eligible run. |

The detailed handoff lives in **Volunteer staffing | Annual signup guide**, **Volunteer Desk**, **Fundamentals | Operating playbook**, and **Website | Launch and decision history** in Notion. The Notion schedules, Wix settings, and deployed bridge are managed in their respective systems. This repository page is a versioned operating reference.
