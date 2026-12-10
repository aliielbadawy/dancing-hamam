#!/bin/bash
# One-shot setup for an Intel Mac: checks, build, certificate, sign, install.
# Run from the project folder:  bash scripts/setup-intel-mac.sh
set -euo pipefail
cd "$(dirname "$0")/.."

ARCH="$(uname -m)"
OS="$(sw_vers -productVersion)"
echo "Mac: $ARCH, macOS $OS"
if [ "$ARCH" != "x86_64" ]; then
  echo "Note: this is not an Intel Mac. The x64 build will still run through Rosetta."
fi
MAJOR="${OS%%.*}"; REST="${OS#*.}"; MINOR="${REST%%.*}"
if [ "$MAJOR" -lt 14 ] || { [ "$MAJOR" -eq 14 ] && [ "${MINOR:-0}" -lt 2 ]; }; then
  echo "Warning: macOS 14.2 or newer is needed to hear your music. The rooftop and Demo flight still work."
fi
command -v node >/dev/null || { echo "Node.js is missing. Install the LTS from https://nodejs.org (macOS Installer, x64) and run this again."; exit 1; }
echo "Node $(node -v)"

npm install --no-audit --no-fund
npm run package
bash scripts/make-cert.sh
bash scripts/sign.sh
bash scripts/install.sh
