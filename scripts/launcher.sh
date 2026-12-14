#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
base="Framepath.app/Contents"
mkdir -p "$base/MacOS" "$base/Resources"
cat > "$base/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Framepath</string>
<key>CFBundleName</key><string>Framepath</string>
<key>CFBundleIdentifier</key><string>studio.framepath.local</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleIconFile</key><string>Framepath</string>
<key>LSUIElement</key><true/>
<key>NSLocalNetworkUsageDescription</key><string>Connect a phone as a live stage camera only when you choose Phone.</string>
</dict></plist>
PLIST
swiftc -swift-version 5 -O native/Launcher.swift -o "$base/MacOS/Framepath"
scripts/node scripts/icon.mjs
iconutil -c icns .local/Framepath.iconset -o "$base/Resources/Framepath.icns"
codesign --force --sign - Framepath.app
