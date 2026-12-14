#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .local
scripts/node node_modules/typescript/bin/tsc --noEmit
scripts/node node_modules/vite/bin/vite.js build
