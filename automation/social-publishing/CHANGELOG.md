# Changelog

## Mac Studio Facebook delivery

- Added a dedicated, restartable LaunchAgent with a 90-second Social Posts check and production publishing disabled by default.
- Reused the Pacific timing implementation for the Notion Worker and Mac. Replaced the esbuild-dependent timing test command with Node 24’s test runner.
- Added original artwork handling, destination-specific browser preparation, verified publish and native scheduling paths, and a Mac-timed fallback.
- Added durable attempts, Notion write-back retries, deduplicated local notifications, and recovery for unresolved outcomes.
- Added production authorization checks, a non-publishing preview, and a separate setting for Rope Burn featuring.
