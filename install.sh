#!/bin/sh
# Install my Claude Code setup on this Mac. The logic is in install.mjs; this only checks for Node.
#   ./install.sh [--test-root <dir>] [--allow-unmerged] [--overwrite-local-edits]
if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js 20 or newer is needed (brew install node). Open a new terminal after installing it.' >&2
  exit 1
fi
exec node "$(dirname "$0")/install.mjs" "$@"
