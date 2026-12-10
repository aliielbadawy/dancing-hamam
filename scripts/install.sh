#!/bin/bash
# Copies the signed app into /Applications (keeping symlinks) and starts it.
set -euo pipefail
cd "$(dirname "$0")/.."
APP="dist/Hamam-darwin-x64/Hamam.app"
[ -d "$APP" ] || { echo "No build found at $APP"; exit 1; }
osascript -e 'tell application "Hamam" to quit' >/dev/null 2>&1 || true
pkill -x Hamam >/dev/null 2>&1 || true
sleep 1
rm -rf /Applications/Hamam.app
ditto "$APP" /Applications/Hamam.app
xattr -dr com.apple.quarantine /Applications/Hamam.app 2>/dev/null || true
open /Applications/Hamam.app
echo "Hamam is installed in /Applications and running. Look for the pigeon in the menu bar."
