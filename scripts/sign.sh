#!/bin/bash
# Signs the Intel build with the stable "Hamam Apps" certificate.
# No hardened runtime flag: Electron needs JIT.
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="${CERT_NAME:-Hamam Apps}"
APP="dist/Hamam-darwin-x64/Hamam.app"
[ -d "$APP" ] || { echo "No build found at $APP. Run: npm run package"; exit 1; }
xattr -cr "$APP"
codesign --force --deep --sign "$NAME" "$APP"
codesign --verify --deep --strict "$APP" && echo "Signed OK:"
codesign -dv "$APP" 2>&1 | grep -E "Identifier|Authority|Format"
