#!/bin/zsh
set -eu
set -o pipefail
cd "$(dirname "$0")/.."
mkdir -p .local
app="$PWD/.local"
work=$(mktemp -d -t framepath-codecs)
trap 'rm -rf "$work"' EXIT
cd "$work"
export PATH="$work/local/bin:$PATH"
export PKG_CONFIG_PATH="$work/local/lib/pkgconfig"
mkdir -p pkg x264 ff
function framepath_source() {
 curl -fsSL --retry 2 "$1" -o "$2.tar"
 case "$2" in
  pkg) checksum=cd05c9589b9f86ecf044c10a2269822bc9eb001eced2582cfffd658b0a50c243;;
  x264) checksum=d053c9d86988d6bc78237ca5205865c5ddf99c98ef4cd9927eec8f6d388f6dd9;;
  ff) checksum=1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433;;
 esac
 echo "$checksum  $2.tar" | shasum -a 256 -c -
 tar xf "$2.tar" --strip-components=1 -C "$2"
}
framepath_source https://distfiles.ariadne.space/pkgconf/pkgconf-2.5.1.tar.xz pkg
framepath_source https://code.videolan.org/videolan/x264/-/archive/31e19f92f00c7003fa115047ce50978bc98c3a0d/x264-31e19f92f00c7003fa115047ce50978bc98c3a0d.tar.gz x264
framepath_source https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz ff
cd pkg
./configure --prefix="$work/local" --disable-shared --enable-static
make -j4
make install
ln -sf "$work/local/bin/pkgconf" "$work/local/bin/pkg-config"
cd ../x264
./configure --prefix="$work/local" --enable-static --disable-cli --disable-opencl --bit-depth=8
make -j4
make install
cd ../ff
which pkg-config
pkg-config --cflags --libs --static x264 || true
./configure --prefix="$work/local" --disable-doc --disable-debug --disable-network --disable-ffplay --disable-autodetect --disable-avdevice --disable-indevs --disable-outdevs --disable-protocols --enable-protocol=file,pipe --enable-videotoolbox --enable-audiotoolbox --enable-zlib --enable-bzlib --enable-gpl --enable-libx264 --pkg-config-flags=--static --enable-optimizations --extra-cflags="-I$work/local/include -mcpu=apple-m1 -O3" --extra-ldflags="-L$work/local/lib" --disable-encoders --enable-encoder=h264_videotoolbox,hevc_videotoolbox,prores_videotoolbox,libx264,aac,aac_at,pcm_s16le,pcm_f32le,pcm_s24le,png,mjpeg,rawvideo,wrapped_avframe,gif,flac --disable-muxers --enable-muxer=mp4,mov,matroska,webm,wav,pcm_s16le,pcm_f32le,rawvideo,framemd5,framehash,null,image2,image2pipe,gif,flac,adts || { cp ffbuild/config.log "$app/codec-config.log"; exit 1; }
make -j4 ffmpeg ffprobe
cp ffmpeg ffprobe "$app/"
"$app/ffmpeg" -version | head -2
