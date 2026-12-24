#!/bin/bash
# fetch-packages.sh : the Swift packages Package.resolved pins, without the history Xcode would fetch.
set -euo pipefail

cd "$(dirname "$0")/.."
clones=$PWD/build/packages
rm -rf "$clones"
count=0
while IFS=$'\t' read -r name url revision version; do
  git init -q --bare "$clones/$name"
  git -C "$clones/$name" fetch -q --depth 1 "$url" "$revision:refs/heads/main"
  [ "$version" = - ] || git -C "$clones/$name" update-ref "refs/tags/$version" "$revision"
  export "GIT_CONFIG_KEY_$count=url.file://$clones/$name.insteadOf" "GIT_CONFIG_VALUE_$count=$url"
  count=$((count + 1))
done < <(jq -r '.pins[] | [.identity, .location, .state.revision, .state.version // "-"] | @tsv' Package.resolved)
export GIT_CONFIG_COUNT=$count

xcodegen generate --quiet
# Only the system's git reads the addresses replaced above.
xcodebuild -resolvePackageDependencies -project AIOStreams.xcodeproj -scheme AIOStreams-iOS -derivedDataPath build/derived \
  -onlyUsePackageVersionsFromResolvedFile -disablePackageRepositoryCache -scmProvider system
