# Rope Burn social publishing

The existing [Notion publishing workflow](https://app.notion.com/p/448f09345b6f8165b219c073237fcec4) uses one Social Posts row per announcement. The Notion agent and Buffer own Instagram and Bluesky. The Mac Studio runner owns Facebook delivery for any row that meets the approved scope. The SOMArts workflow has a separate service and release.

## Workflow

1. Max submits the final artwork and caption through the existing Notion form. The Notion agent runs when a non-test page is added and writes **Publish at**. After approval and activation, submitting from an authorized identity is enough to queue eligible Facebook work.
2. The Mac LaunchAgent checks Social Posts every 90 seconds through a dedicated Notion integration. It reads the exact caption and a fresh link to the original Notion-hosted graphic. It verifies **Publish at** with the same Pacific timing function used by the deployed Notion image reader. A missing or inconsistent publication time holds Facebook delivery.
3. The runner uses the dedicated signed-in Chrome profile. It checks each approved group individually. A native schedule requires exact date, time, and Pacific time-zone read-back. If the scheduling controls cannot provide that confirmation, the runner attempts the ordinary composer at the target time if the account has posting access.
4. SQLite records a separate attempt for each destination before a Facebook action. The runner verifies the visible result and queues it for Notion. A delayed Notion write retries without submitting Facebook again. A crash after the intent is written leaves a destination needing reconciliation.
5. The runner follows known permalinks and checks the group feed for a uniquely matched post from the approved profile with a verifiable timestamp. An organizer reconciles outcomes that Facebook’s visible controls do not identify. Rope Burn featuring is a separate optional permission and uses the verified published post.

## Package

- `src/index.ts` keeps the existing Notion Worker interface.
- `src/timing.js` holds the shared Pacific cutoff and next-day calculation.
- `mac/run.mjs` is the Mac runner and maintenance CLI.
- `mac/facebook.mjs` contains the browser interaction and outcome checks.
- `mac/journal.mjs` stores per-destination attempts, write-backs and alerts.
- `mac/install.sh` installs the local service with publishing disabled by default.

Run `npm ci --ignore-scripts`, `npm run check`, and `npm test` from this directory using Node 24. The tests use Node’s native runner and SQLite and do not need the esbuild binary. The Notion Worker build is `npm run build`. Its existing deployment and agent connection are independent of installing the Mac runner.

[Installation and operating runbook](RUNBOOK.md) · [Changelog](CHANGELOG.md)
