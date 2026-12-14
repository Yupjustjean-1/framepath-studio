#!/bin/zsh
set -eu
cd "$(dirname "$0")"
if curl -fsS --max-time 2 -H 'x-framepath: 1' http://127.0.0.1:4318/status 2>/dev/null | grep -q '"connected"'; then
 echo "The Google relay is already running."
 exit 0
fi
exec scripts/node google/relay.mjs
