#!/usr/bin/env bash
# Builds AIOStreams' engine (usenet and torrent streaming) for one Android ABI
# into $OUT/libaiostreams_engine.so. Needs rustup's Android target and cargo-ndk.
# Usage: ABI=arm64-v8a ENGINE_VERSION=v1.2.7 OUT=dir build-engine-android.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
source "$here/android-env.sh"
: "${ENGINE_VERSION:?set ENGINE_VERSION, the engine's tag}"
OUT="${OUT:-$PWD/out/$ABI}"
WORK="${WORK:-$PWD/work/engine-$ENGINE_VERSION}"
mkdir -p "$OUT"

if [ ! -d "$WORK/.git" ]; then
  git clone --depth 1 --branch "$ENGINE_VERSION" https://github.com/AIOStreams/engine "$WORK"
fi
cd "$WORK"
CARGO_PROFILE_RELEASE_DEBUG=0 CARGO_PROFILE_RELEASE_STRIP=true \
  cargo ndk --target "$ABI" --platform "$API" build --release --locked -p engine
bin=$(find target -path "*/release/aiostreams-engine" -type f -newer Cargo.toml | head -n 1)
[ -n "$bin" ] || bin=$(find target -path "*/release/aiostreams-engine" -type f | head -n 1)
"$STRIP" --strip-unneeded -o "$OUT/libaiostreams_engine.so" "$bin"
check_needed "$OUT/libaiostreams_engine.so"
ls -l "$OUT/libaiostreams_engine.so"
