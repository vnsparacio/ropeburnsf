#!/bin/bash
set -euo pipefail
umask 077

root="$(cd "$(dirname "$0")/.." && pwd)"
state="$HOME/Library/Application Support/Rope Burn Social Publishing"
label="org.ropeburnsf.facebook-runner"
agents="$HOME/Library/LaunchAgents"
node="${1:-$(command -v node)}"
plist="$agents/$label.plist"
uid="$(id -u)"

"$node" -e 'if (+process.versions.node.split(".")[0] < 24) process.exit(1)'
test -f "$root/node_modules/playwright-core/package.json"
mkdir -p "$state" "$state/logs" "$state/release" "$agents"
chmod 700 "$state" "$state/logs" "$state/release"

if [[ -e "$state/settings.json" ]]; then
  "$node" -e 'const c = JSON.parse(require("fs").readFileSync(process.argv[1])); if (c.publishEnabled !== false) throw Error("Pause Facebook delivery before updating the runner.")' "$state/settings.json"
else
  cp "$root/mac/settings.example.json" "$state/settings.json"
  chmod 600 "$state/settings.json"
fi

launchctl bootout "gui/$uid/$label" >/dev/null 2>&1 || true
mkdir -p "$state/release/mac" "$state/release/src" "$state/release/node_modules/playwright-core"
cp "$root"/mac/*.mjs "$state/release/mac/"
cp "$root/src/timing.js" "$state/release/src/"
cp "$root/package.json" "$state/release/"
cp -R "$root/node_modules/playwright-core/." "$state/release/node_modules/playwright-core/"

"$node" --input-type=module - "$plist" "$node" "$state" <<'JS'
import { writeFileSync } from 'node:fs';
const [plist, node, state] = process.argv.slice(2);
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>org.ropeburnsf.facebook-runner</string>
<key>ProgramArguments</key><array><string>${escape(node)}</string>
<string>${escape(state)}/release/mac/run.mjs</string><string>${escape(state)}</string><string>run</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>15</integer>
<key>StandardOutPath</key><string>${escape(state)}/logs/runner.log</string>
<key>StandardErrorPath</key><string>${escape(state)}/logs/runner-error.log</string>
</dict></plist>
`, { mode: 0o600 });
JS

plutil -lint "$plist"
launchctl bootstrap "gui/$uid" "$plist"
launchctl print "gui/$uid/$label"
