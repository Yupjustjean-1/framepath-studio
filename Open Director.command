#!/bin/zsh
set -eu
cd "${0:A:h}"
exec scripts/node scripts/launch-director.mjs
