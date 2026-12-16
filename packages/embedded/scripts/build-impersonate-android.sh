#!/usr/bin/env bash
# Builds the `impersonate` helper, which sends preset requests with a client's
# TLS fingerprint, for one Android ABI into $OUT/libaiostreams_impersonate.so.
# Usage: ABI=arm64-v8a IMPERSONATE_VERSION=v0.1.2 OUT=dir build-impersonate-android.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
source "$here/android-env.sh"
: "${IMPERSONATE_VERSION:?set IMPERSONATE_VERSION}"
OUT="${OUT:-$PWD/out/$ABI}"
mkdir -p "$OUT"
gopath="$(mktemp -d)"
# With cgo and the NDK, so Go uses Android's resolver rather than /etc/resolv.conf.
# A cross-compiled install lands in bin/<os>_<arch>.
GOPATH="$gopath" GOFLAGS=-modcacherw CGO_ENABLED=1 GOOS=android GOARCH="$GOARCH" GOARM="$GOARM" CC="$CLANG" \
  go install -trimpath -ldflags="-s -w" "github.com/AIOStreams/impersonate/cmd/impersonate@$IMPERSONATE_VERSION"
bin=$(find "$gopath/bin" -name impersonate -type f | head -n 1)
cp "$bin" "$OUT/libaiostreams_impersonate.so"
check_needed "$OUT/libaiostreams_impersonate.so"
ls -l "$OUT/libaiostreams_impersonate.so"
