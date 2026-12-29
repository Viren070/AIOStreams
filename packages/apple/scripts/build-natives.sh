#!/bin/bash
# build-natives.sh [target...] : build/Natives.xcframework from natives/, for the devices and the arm64 simulators, or the
# Rust targets named. Targets without a standard library of their own to download are built with nightly's sources.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
targets=("$@")
[ $# -gt 0 ] || targets=(aarch64-apple-ios aarch64-apple-ios-sim aarch64-apple-tvos aarch64-apple-tvos-sim)
export IPHONEOS_DEPLOYMENT_TARGET=17.4 TVOS_DEPLOYMENT_TARGET=17.4
libraries=()
for target in "${targets[@]}"; do
  if rustup target add "$target" 2>/dev/null; then
    (cd "$root/natives" && cargo build --locked --release --target "$target")
  else
    (cd "$root/natives" && cargo +nightly build -Zbuild-std=std,panic_unwind --locked --release --target "$target")
  fi
  libraries+=(-library "$root/natives/target/$target/release/libnatives.a" -headers "$root/natives/include")
done
rm -rf "$root/build/Natives.xcframework" "$root/build/crates.json"
xcodebuild -create-xcframework "${libraries[@]}" -output "$root/build/Natives.xcframework"
