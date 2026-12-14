#!/bin/zsh
set -eu
cd "$(dirname "$0")"
url='http://127.0.0.1:4317/'
if curl -fsS --max-time 1 "${url}api/health" 2>/dev/null | grep -q 'framepath-studio'; then
 open -a "Google Chrome" "$url"
 exit 0
fi
(
 for i in {1..45}; do
  if curl -fsS --max-time 1 "${url}api/health" 2>/dev/null | grep -q 'framepath-studio'; then
   open -a "Google Chrome" "$url"
   break
  fi
  sleep .35
 done
) &
exec scripts/node server/index.mjs --production
