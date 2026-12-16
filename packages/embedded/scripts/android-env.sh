# Sourced by the Android build scripts: ABI → clang triple, Node and Go arch.
# Needs ANDROID_NDK_HOME and ABI; API defaults to 24, the lowest the apps run on.
set -euo pipefail
: "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME to the NDK}"
: "${ABI:?set ABI to arm64-v8a, armeabi-v7a or x86_64}"
API="${API:-24}"
case "$ABI" in
  arm64-v8a) TRIPLE=aarch64-linux-android; NODE_ARCH=arm64; GOARCH=arm64; GOARM= ;;
  armeabi-v7a) TRIPLE=armv7a-linux-androideabi; NODE_ARCH=arm; GOARCH=arm; GOARM=7 ;;
  x86_64) TRIPLE=x86_64-linux-android; NODE_ARCH=x86_64; GOARCH=amd64; GOARM= ;;
  *) echo "unsupported ABI $ABI" >&2; exit 1 ;;
esac
TOOLCHAIN="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64"
export PATH="$TOOLCHAIN/bin:$PATH"
CLANG="$TOOLCHAIN/bin/$TRIPLE$API-clang"
STRIP="$TOOLCHAIN/bin/llvm-strip"
READELF="$TOOLCHAIN/bin/llvm-readelf"

# The executable must load with the platform's libraries alone: the APK ships no others.
check_needed() {
  local allowed='^(libc|libm|libdl|liblog|libz|libandroid)\.so$'
  local bad
  bad=$("$READELF" -d "$1" | sed -n 's/.*Shared library: \[\(.*\)\]/\1/p' | grep -Ev "$allowed" || true)
  if [ -n "$bad" ]; then
    echo "$1 needs libraries Android does not provide: $bad" >&2
    exit 1
  fi
}
