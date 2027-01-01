# Grant Desk

Rope Burn SF uses a Notion-based grant-management workflow: discover opportunities, decide which to pursue, draft applications, submit after human review, and track awards and reporting.

This is the public-safe operating and maintenance reference. The live Grant Desk, complete instructions, database identifiers, grant records, application drafts, and restricted administrative materials remain in the authorized Notion workspace. This repository does not currently contain the deployed custom-block source code or a CI/CD deployment of it.

## Architecture

```mermaid
flowchart LR
    A[Weekly grant scout] --> B[Funders and Organizations]
    A --> C[Grant Opportunities]
    B <-->|Funder relation| C
    C --> D[Grant Desk Swipe]
    D --> E[Human grant review]
    E -->|Explicit draft request| F[Application drafting agent]
    G[Grant Narrative and Evidence Bank] --> F
    F --> H[Draft saved in Notion grant page]
    H --> I[Human review, submission, reporting]
```

Notion is the source of truth for grants and funding organizations. The custom block is an additional interface over the same two databases, not a separate store. Native Notion board/table views remain available as a fallback. Grant pages hold individual application workspaces.

## Weekly workflow

1. Open Grant Desk and review new Inbox opportunities one at a time in **Queue**. Read the amount, fit, eligibility, deadline and caveats.
2. Swipe right or select **Keep** to move to Considering; swipe left or select **Pass** to move to Passed; select **Later** to move to Watch later. Keyboard controls are also supported.
3. Open **Kept** for a shortlist. Verify the official program details, discuss fit and identify an owner and next action.
4. If the team expressly decides to draft an application, select **Request first draft** and confirm. This sets Stage to Draft requested. Merely keeping an opportunity does not draft an application.
5. Check the resulting draft in the grant page. Resolve flagged questions, evidence, budget and eligibility requirements. Only a human approves and submits.
6. Manage submission, award, follow-up and reporting in Pipeline. Keep older application cycles for history.

### Interface

| Tab | Purpose |
| --- | --- |
| Queue | Review unassessed Inbox opportunities; left/right/Later actions |
| Kept | Shortlist of Considering opportunities; explicitly request draft |
| Pipeline | All opportunities with lifecycle Stage filtering |
| Funders | Read-only organization directory and programs |
| Review decisions | Open reviewed grant pages to manually change Stage |

The custom interface changes only Stage during triage and explicit draft requests. It verifies a successful write before advancing, checks the current stage before writing, and leaves other properties intact. Program URLs can be copied or accessed via the underlying grant page. There is no automatic submission or automatic undo.

## Grant search brief

The weekly scout monitors existing funding organizations and searches for relevant new organizations and programs. Prioritize San Francisco and Bay Area opportunities, then California and applicable national funders.

| Priority | Relevant funding |
| --- | --- |
| Kink, BDSM, leather, rope arts and sex-positive community | Direct community support, consent education, adult education, and appropriate community spaces |
| Arts and culture | Rope as artistic practice, performance, theater, dance, photography, exhibitions, multidisciplinary work, queer cultural preservation |
| Community education | Adult sex education, consent and communication, health and safety education, harm reduction, peer learning, workshops, skill-sharing and accessible education |
| Sexual health and wellness | Sexual health literacy, safer-sex and HIV/STI prevention education, community health and health equity where actual programming fits |
| LGBTQ+ inclusion and community | Queer and trans wellbeing, access, belonging, community-building and leadership development |
| General operating and capacity | Eligible program infrastructure, supplies, venue access, instructor and artist compensation, volunteer training |

Search beyond explicitly kink-oriented grantmakers: community foundations, arts councils, LGBTQ+ foundations, local and state grant programs, public-health and education funders. Identify credible organizations even when no program is currently open or their next application cycle has not been announced.

### Screening and data quality

- Prefer current official guidelines and application pages. Record the source URL, verified date, exact eligibility, relevant restrictions, award range, application window and concrete next step.
- Distinguish confirmed deadlines from estimates and leave the actual date blank when unknown. Avoid inventing dates.
- Assess fiscal sponsorship eligibility, geographic restrictions, public access requirements, budgets, discipline, leadership and restrictions on adult-oriented programming. Rope Burn is a fiscally sponsored project, not an independent 501(c)(3).
- Explain actual program fit. If eligibility is unclear, mark Conditional or Unassessed and specify what needs confirmation. Do not misrepresent programming or claim nonexistent performances, services, clinical care, statistics or partnerships.
- Deduplicate by organization, program and cycle. Create a separate record for new cycles and preserve past decisions, outcomes and drafts.
- New opportunity records enter Inbox; the human team decides what to pursue. Add promising organizations to the watchlist even when they do not yet have an open opportunity. Update official research details and verification/check dates without overwriting human decisions.
- If research cannot be performed or verified, report that limitation rather than fabricate.

## Lifecycle

| Stage | Meaning |
| --- | --- |
| Inbox | New opportunity awaiting review |
| Considering | Shortlisted for discussion |
| Watch later | Revisit when the program or eligibility changes |
| Draft requested | Explicit human request; automation trigger |
| Drafting | Draft work in progress |
| Team review | Review the draft, evidence and unanswered questions |
| Ready to submit | Human review and required approvals complete |
| Submitted | Application actually submitted by a human |
| Awarded | Award confirmed |
| Reporting | Award deliverables and reporting underway |
| Completed | Obligations fulfilled |
| Declined | Funder did not award |
| Passed | Team chose not to pursue |
| Withdrawn | Active application withdrawn |

Stage tracks internal progress; Availability tracks external funder status independently (Open now, Expected, Watch, Closed — later, Closed, Unknown). Fit (Strong, Moderate, Conditional, Unlikely, Unassessed) is a screening judgment, not a certification.

## Data model

### Grant Opportunities

One record per program and cycle. Link it to the organization through the Funder relation.

- Research: Grant (title), Cycle, Funder, Program URL, Amount, Focus, Eligibility, Watch-outs, Fit, Availability, Deadline, Deadline certainty, Deadline notes, Source, Last verified.
- Workflow: Stage (default Inbox), Owner, Next step, Next action date, Draft state, Decision notes, Decision date, Submitted on, Requested amount, Award amount, Reporting due.
- Grant page: Application workspace, dated drafts, notes and decision history.

Deadline certainty values: Source date, Tentative, Verified, Unknown. Source date means initially imported research, not necessarily currently verified. Draft state values: Not requested, Needs questions, Draft ready, Needs evidence, Reviewed.

### Funders & Organizations

One durable record per grantmaking organization. Keep monitoring prospective funders even when opportunities are closed.

- Organization (title), Website, Focus, Watch status (Priority, Monitor, Conditional, Inactive), Contact, Monitoring notes, Last checked, Next check.
- Grant opportunities: reverse relation to Funder in the Grant Opportunities database.

Do not publish live records, personal details, grant application materials, financial figures, sponsor paperwork or other restricted information here.

## Notion agent

The agent performs scheduled weekly research (Monday mornings Pacific) and responds to an explicit Stage change to Draft requested.

### Weekly research

1. Read the two authorized databases and check the active funder watchlist.
2. Research and screen official funder information using the search brief above.
3. Review matching programs/cycles before updating or adding research details.
4. Create new funders as needed, link grants to them, and preserve prior human decisions.
5. Summarize new opportunities, changes, errors and urgent deadlines. Update check dates only after actually checking.

### First-pass application

1. Only draft records explicitly marked Draft requested.
2. Read official current application questions, word limits, instructions, required materials and eligibility.
3. Use the internal Grant Narrative & Evidence Bank and verified information in the individual grant page.
4. If real questions are unavailable, record Needs questions and ask for them. If facts, budgets, evidence or sponsor details are missing, mark them for confirmation rather than inventing.
5. Save a dated question-by-question draft without overwriting previous versions or organizer edits. Record Draft state and move to Team review once a draft is written.
6. A human confirms eligibility, obtains approvals, reviews every answer and submits. The agent must not send external correspondence, sign, certify, upload external attachments or submit applications.

## Maintenance and recovery

The custom block is deployed through Notion's custom-block tooling. The authorized team should consult the private Notion explainer for the deployed instance, data-source links and configuration. Do not replace live databases, rename bound properties/stages without coordinated edits, or clear data during testing.

| Symptom | Action |
| --- | --- |
| Queue is empty | Check for Inbox records in the native Grant Opportunities view |
| Block cannot load | Check workspace access and the scoped data-source permission prompt; use native views |
| Decision not saved or card stale | Refresh, inspect the current Stage, and resolve manually |
| Incorrect decision | Open Review decisions and change the Stage in the grant page |
| External URL doesn't open in block | Open the grant page or copy the displayed program URL |
| Draft missing | Check Stage, Draft state, run history, official questions and access |
| Deadline uncertain | Check official guidelines, update source and date certainty |
| New application cycle | Create a new grant record under the existing funder |

The block needs read/edit permissions to Grant Opportunities and read-only access to Funders & Organizations. It has no external network origins or secrets; the agent's web research is separate. Grant documents and restricted finance/sponsor information must stay in their authorized environment. Stage checks and writes are not atomic: two simultaneous edits could conflict. Automatic undo is omitted to avoid overwriting other reviewers' decisions.

### Verification checklist

Use synthetic records for mutation tests and read-only inspection of the actual database:

- [ ] Queue loads and reflects Inbox count; all fields render.
- [ ] Left/right gestures, decision buttons, keyboard actions and Later behave as expected.
- [ ] Failed writes do not advance the queue; stale stages surface a conflict.
- [ ] Confirmation is required for a draft request; cancel does not change Stage.
- [ ] Pipeline filtering, Kept, Funders and Review decisions render and link correctly.
- [ ] Empty states and mobile layouts are usable.
- [ ] Native boards and the funder watchlist still load.
- [ ] No live records, human decisions, prior drafts or data-source bindings are erased or altered during testing.

### Release history

| Date | Change |
| --- | --- |
| 2026-12-31 | Initial Grant Desk deployed in Notion: live custom swipe interface, native fallback views, two linked databases, weekly search and application-drafting agent. Synthetic decision and confirmation tests completed; live views verified without changing actual grant decisions. |
| 2026-12-31 | Expanded published search criteria to include kink/BDSM, arts, community education including sex ed/health/safety, sexual health, LGBTQ+ inclusion and capacity support. Weekly and draft-request triggers remained enabled. |

At the time of documentation, an actual draft automation run has not yet been verified on a live record; mobile native-app behavior has not been independently verified. The official internal Notion instructions and run history are the authoritative references for deployment and current operational status.
