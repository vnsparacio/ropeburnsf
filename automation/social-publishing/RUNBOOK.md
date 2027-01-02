# Facebook delivery runbook

## Installation

Use the Mac Studio login session that owns the dedicated browser profile. Install Node 24 and Google Chrome. Choose a stable Node executable path, then run:

```sh
cd automation/social-publishing
npm ci --ignore-scripts
bash mac/install.sh "$(command -v node)"
```

The installer creates `org.ropeburnsf.facebook-runner` in the signed-in user's LaunchAgents. The initial switch is off. The installer requires the same setting on upgrades. The agent uses RunAtLoad and KeepAlive. It stages a release under a private user directory and resumes the same SQLite journal after restarts. The user session must be logged in and the Mac awake to meet a scheduled delivery time.

Set these shell variables for the commands below:

```sh
fb_runner_dir="$HOME/Library/Application Support/Rope Burn Social Publishing"
fb_runner_node="$(command -v node)"
fb_runner_cli="$fb_runner_dir/release/mac/run.mjs"
```

Provision a Notion integration dedicated to Social Posts. Connect it only to that database with read, update and insert content capabilities. In the login Keychain, store its token as an application password under service `org.ropeburnsf.facebook-runner.notion` and account `ropeburn-social-posts`. The runner reads that item directly. Use Chrome’s ordinary sign-in and MFA in the dedicated profile. Its files live under the runner’s private `chrome` directory.

```sh
"$fb_runner_node" "$fb_runner_cli" "$fb_runner_dir" sign-in
"$fb_runner_node" "$fb_runner_cli" "$fb_runner_dir" check-notion
"$fb_runner_node" "$fb_runner_cli" "$fb_runner_dir" preview
```

Close the sign-in window to let Chrome store the session. Preview fetches the existing **TEST ONLY** row, opens each verified group, enters the caption, attaches the original PNG, checks readiness, then closes the tabs. It does not call the composer’s Post, Schedule, Save draft, or Feature controls. While the Notion integration is being provisioned, the preview can also consume a private fixture containing that exact test row and original PNG from an authorized Notion read. Keep it outside Git and delete it after testing.

## Approval and activation

Record Vince’s approval reference and timestamp, a cutover at or after approval, the authorized Notion creator ID verified from a submission through the authenticated form, the canonical Facebook profile URL, the five fixed destinations, and the optional Rope Burn featuring permission. Keep the authorization and credentials private. Confirm that the selected form and integration expose a stable **Created by** identity. If the form masks the submitter, the runner holds the row. Resolve the intake identity before approving unattended delivery.

Approval replaces the per-announcement organizer request only for post-cutover rows from approved creators, in the **Submitted** or **Approved** review state, with a matching **Publish at**, a final supported caption and one valid Notion-hosted graphic. Test records, drafts marked for edits, historical rows and unapproved creators are excluded. Only the five destinations below are supported. Organizers use the manual skill for explicit exceptions and coordinate those exceptions through the existing Notion status fields.

| Key | Facebook group |
| --- | --- |
| `rope-burn` | [Rope Burn](https://www.facebook.com/groups/2100224983639778) |
| `races-bar` | [Race’s Bar](https://www.facebook.com/groups/kinkgatherings) |
| `sfldg` | [SFLDG](https://www.facebook.com/groups/sfldg) |
| `ldg-mentoring` | [LDG Mentoring](https://www.facebook.com/groups/186692994794195) |
| `gearup-weekend` | [GearUp Weekend](https://www.facebook.com/groups/gearupweekend) |

A before-1:00 p.m. Pacific submission is due as soon as processing starts. A submission at or after 1:00 p.m. Pacific is due at 9:30 a.m. Pacific the following calendar day, including weekends. The shared calculation uses the target day’s daylight saving offset. The runner holds a deferred row more than 15 minutes past target. Immediate work older than 24 hours also needs organizer review. Specify the next allowed time through the manual workflow for an expired row.

After approval and all acceptance checks, edit the private `settings.json` atomically and set `publishEnabled` to `true`. Review the first live row against Facebook and Notion for every destination. The proposed default leaves automatic featuring off. Activate that option only if the approval explicitly includes it.

## Status and troubleshooting

| Status | Meaning |
| --- | --- |
| Draft or empty | Delivery has no verified Facebook outcome. |
| Scheduled | Facebook confirmed its native schedule. An organizer supplies the eventual permalink if the runner cannot resolve it. |
| Pending approval | Facebook confirmed the moderation queue. Delivery waits for the group’s normal approval process. |
| Published | The live Facebook post was verified and its permalink recorded. |
| Needs attention | A prerequisite failed, the target expired, or an attempt could not be reconciled. The row’s Facebook delivery note and the private journal describe the blocker. |
| Skipped | An organizer closed the destination after reconciliation. |
| Pinned | The approved Rope Burn post was verified in Featured. |

```sh
launchctl print "gui/$(id -u)/org.ropeburnsf.facebook-runner"
tail -n 100 "$fb_runner_dir/logs/runner.log" "$fb_runner_dir/logs/runner-error.log"
"$fb_runner_node" "$fb_runner_cli" "$fb_runner_dir" status
```

The journal de-duplicates local macOS notifications for expired authentication, outages and delivery blockers. Check the logs if notifications are suppressed. When Facebook signs out, pause production, open the dedicated sign-in window, complete sign-in and any challenge, close the window, and run a preview before resuming approved delivery. Pre-submit blockers retry after ten minutes. Missing or overdue **Publish at** may indicate the existing Notion agent is paused, out of credits, or needs attention.

If Notion is unavailable or rejects an update, the journal retains the result and retries the write-back. Check its integration permissions and the row’s current status. When Notion and the local journal disagree about a delivery already recorded, reconcile both before editing either.

For an ambiguous browser attempt, inspect Facebook’s published, scheduled and moderator queues under the authorized account. Verify the group and post before using the reconciliation command. It records the independently verified result for Notion and cannot initiate another Facebook post.

```sh
"$fb_runner_node" "$fb_runner_cli" "$fb_runner_dir" reconcile \
  NOTION_PAGE_ID rope-burn published 'https://www.facebook.com/groups/2100224983639778/posts/POST_ID/'
```

Use the verified numeric post ID. Supported outcomes are `published`, `scheduled`, `pending`, `pinned` for `rope-burn-feature`, and `skipped`. If absence is confirmed and delivery is still needed, use the explicit organizer skill and write back the outcome. A restarted runner never resets an ambiguous attempt for an automatic retry.

## Pause, resume and rollback

```sh
"$fb_runner_node" "$fb_runner_cli" "$fb_runner_dir" pause
launchctl bootout "gui/$(id -u)/org.ropeburnsf.facebook-runner"
```

The pause command atomically sets the publishing switch off. The runner rechecks the switch before each Facebook action and each Notion update. A Facebook request already in progress may finish, so inspect the journal and the group before any manual action. Existing native Facebook schedules remain in Facebook until an authorized organizer changes them.

To return to an idle installed service, bootstrap the plist while the switch is off. To resume previously approved work, confirm the scope and outstanding journal entries, then re-enable using the approved settings. To roll back code, pause the service, reinstall the previous reviewed release, and preserve `delivery.sqlite` and its SQLite sidecar files. Keep the journal even when removing the plist so older Facebook attempts remain unavailable for duplicate dispatch.
