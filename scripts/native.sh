#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .local
swiftc -swift-version 5 -O -parse-as-library native/Rush.swift -o .local/rush
clang -O3 -c native/Pixels.c -o .local/pixels.o
swiftc -swift-version 5 -O -parse-as-library -import-objc-header native/Pixels.h native/Patch.swift .local/pixels.o -o .local/patch
