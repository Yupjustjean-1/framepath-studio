#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
[[ "$(uname -sm)" == "Darwin arm64" ]] || { echo "This build is for Apple silicon Macs."; exit 1; }
xcode-select -p >/dev/null || { echo "Install the Apple developer tools with xcode-select --install first."; exit 1; }
command -v npm >/dev/null && command -v node >/dev/null || { echo "Install Node.js 24 with npm first."; exit 1; }
node -e 'if(+process.versions.node.split(".")[0]<24)throw Error("Install Node.js 24 or newer")'
folder="${1:-$HOME/Movies/Framepath Studio}"
if [[ -z "${1:-}" && -s .local/storage ]];then folder="$(cat .local/storage)";fi
mkdir -p "$folder"
echo "Installing Framepath Studio. Your studio folder is $folder"
zsh scripts/restore.sh "$folder"

