#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .local docs
folder=$(mktemp -d -t framepath-voice)
trap 'rm -rf "$folder"' EXIT
python="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3"
[[ -x "$python" ]] || python="$(command -v python3)"
"$python" -m pip install --disable-pip-version-check --target "$folder/cmake" 'cmake==3.31.6' --quiet
curl -fsSL --retry 2 'https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.8.2' | tar xz -C "$folder"
src="$folder/whisper.cpp-1.8.2"
cmake="$folder/cmake/cmake/data/bin/cmake"
"$cmake" -S "$src" -B "$folder/build" -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF -DBUILD_SHARED_LIBS=OFF -DGGML_METAL=OFF -DWHISPER_COREML=OFF -DGGML_BLAS=ON
"$cmake" --build "$folder/build" --target whisper-cli -j 4
cp "$folder/build/bin/whisper-cli" .local/
cp "$src/LICENSE" docs/Whisper-LICENSE
