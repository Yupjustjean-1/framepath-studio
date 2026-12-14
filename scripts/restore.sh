#!/bin/zsh
# Rebuild a source archive on an Apple silicon Mac.
set -eu
set -o pipefail
cd "$(dirname "$0")/.."
mkdir -p .local test-output
if [[ -n "${1:-}" ]]; then
 [[ -d "$1" && "$1" = /* ]] || { echo "Pass the absolute path to an existing studio folder."; exit 1; }
 if [[ -f .local/storage && "$(cat .local/storage)" != "$1" ]]; then
  echo "This copy is already linked to a different folder. Extract the source into a fresh directory."
  exit 1
 fi
 printf '%s\n' "$1" > .local/storage
fi
[[ -s .local/storage ]] || { echo 'Pass the absolute path to your Framepath Studio folder.'; exit 1; }
scripts/node -e 'if(Number(process.versions.node.split(".")[0]) < 24) throw Error("Install Node 24 or later.")'
npm ci
scripts/native.sh
scripts/codecs.sh
scripts/build.sh
scripts/launcher.sh
scripts/node --test test/*.test.mjs
echo "Ready. Start Framepath with npm start and open http://127.0.0.1:4317/ in Chrome."
echo "Optional transcription can be installed with zsh scripts/whisper.sh."
