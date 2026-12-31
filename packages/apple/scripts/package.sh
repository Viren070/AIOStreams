#!/bin/bash
# package.sh <ios|tvos> <version> <build number> : out/aiostreams-<system>.ipa for sideloading tools to sign, and the
# symbols of its crashes, from what prepare.mjs left in build/.
set -euo pipefail

system=$1 version=$2 number=$3
cd "$(dirname "$0")/.."
case $system in
  ios) scheme=AIOStreams-iOS platform=iOS ;;
  tvos) scheme=AIOStreams-tvOS platform=tvOS ;;
  *) echo "no such system: $system" >&2 && exit 1 ;;
esac
archive=build/$system.xcarchive
app=$archive/Products/Applications/AIOStreams.app

plist() { /usr/libexec/PlistBuddy -c "$2" "$1/Info.plist"; }

sign() {
  local entitlements=build/$2/App.entitlements
  if [ -f "$entitlements" ]; then
    codesign --force --sign - --timestamp=none --entitlements "$entitlements" "$1"
  else
    codesign --force --sign - --timestamp=none "$1"
  fi
}

xcodegen generate --quiet
rm -rf "$archive"
# Swift's random hash seed reorders a package's traits, and the cache misses on every new order.
SWIFT_DETERMINISTIC_HASHING=1 xcodebuild archive -project AIOStreams.xcodeproj -scheme "$scheme" \
  -destination "generic/platform=$platform" -archivePath "$archive" -derivedDataPath build/derived \
  -skipPackagePluginValidation -onlyUsePackageVersionsFromResolvedFile COMPILATION_CACHE_ENABLE_CACHING=YES \
  MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$number" CODE_SIGNING_ALLOWED=NO
node scripts/licences.mjs build/derived/SourcePackages "$app/app-licenses.json"

# Some signing tools rewrite each binary in place.
chmod -R u+w "$app"
minimum=$(plist "$app" 'Print :MinimumOSVersion')
for framework in "$app"/Frameworks/*.framework; do
  # FFmpeg's name a newer system than they are built for, and the app would only install there.
  plist "$framework" "Set :MinimumOSVersion $minimum"
  sign "$framework" none
done
for extension in "$app"/PlugIns/*.appex; do
  [ -d "$extension" ] && sign "$extension" "AIOStreams-$(basename "$extension" .appex)"
done
sign "$app" "$scheme"
codesign --verify --deep --strict "$app"

mkdir -p out
rm -rf "build/Payload" "out/aiostreams-$system.ipa" "out/aiostreams-$system-symbols.zip"
mkdir build/Payload
cp -R "$app" build/Payload/
(cd build && zip -qry "../out/aiostreams-$system.ipa" Payload)
(cd "$archive" && zip -qry "$OLDPWD/out/aiostreams-$system-symbols.zip" dSYMs)
ls -lh out/aiostreams-"$system"*
