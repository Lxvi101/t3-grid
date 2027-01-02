#!/bin/sh
# Exercise install.sh end to end against the real signed app, with an isolated
# home and a local copy of the repository. Uses --no-updater, so no launchd job,
# clipboard or live T3 Code file is touched.
set -eu
cd "$(dirname "$0")/.."
src=$PWD
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
export HOME="$temp/home"
mkdir -p "$HOME/.t3/userdata"
git clone --quiet --bare "$src" "$temp/remote.git"
# The tag the installer defaults to, so a version bump needs no test edit.
tag=$(sed -n 's/^version=${FLEET_VERSION:-\(.*\)}$/\1/p' install.sh)
test -n "$tag"
git -C "$temp/remote.git" tag -f "$tag" HEAD >/dev/null
export FLEET_REPO="$temp/remote.git"
target="$HOME/.t3/frontends/t3-fleet"
settings="$HOME/.t3/userdata/desktop-settings.json"
run() { sh "$src/install.sh" "$@" > "$temp/out" 2>&1 || { cat "$temp/out"; return 1; }; }
# For steps that must fail: keep their (expected) error out of the log.
refused() { if sh "$src/install.sh" "$@" > "$temp/out" 2>&1; then cat "$temp/out"; return 1; fi; }

run --no-updater
test -s "$target/index.html"
grep -q "View → Use Custom Frontend" "$temp/out"
test "$(git -C "$HOME/.t3/frontend-src/fleet" rev-parse HEAD)" = "$(git -C "$temp/remote.git" rev-parse "$tag^{commit}")"
echo "Fresh install builds the tagged release and explains activation"

printf '{"customFrontend":{"directory":"%s"}}\n' "$target" > "$settings"
run --no-updater
grep -q "reloads it on its own" "$temp/out"
echo "Re-running updates in place and notices Fleet is already active"

echo local >> "$HOME/.t3/frontend-src/fleet/README.md"
refused --no-updater
grep -q "has local changes" "$temp/out"
git -C "$HOME/.t3/frontend-src/fleet" checkout --quiet README.md
echo "Local changes are never overwritten"

refused --uninstall
grep -q "Restore Bundled Frontend" "$temp/out"
test -s "$target/index.html"
printf '{}\n' > "$settings"
run --uninstall
test ! -e "$target"
test -d "$HOME/.t3/frontend-src/fleet"
echo "Uninstall waits for the bundled frontend, then removes only Fleet's build"

rm -rf "$HOME/.t3/frontend-src/fleet"
git clone --quiet --branch main "$temp/remote.git" "$HOME/.t3/frontend-src/fleet"
run --no-updater
grep -q "on branch main" "$temp/out"
test -s "$target/index.html"
echo "A checkout that follows a branch stays on it"

rm -rf "$HOME/.t3/frontend-src/fleet"
FLEET_VERSION=v9.9.9 refused --no-updater
grep -q "Couldn't download Fleet v9.9.9" "$temp/out"
test ! -e "$HOME/.t3/frontend-src/fleet"
echo "A failed download leaves nothing behind"

mkdir -p "$temp/other"
FLEET_DIR="$temp/other" refused --no-updater
grep -q "isn't a Fleet checkout" "$temp/out"
echo "Refuses to install into an unrelated folder"

# A fork of T3 Code: everything goes into its own folder, T3 Code's stays as it was.
# sh keeps what the calls above set for their function.
unset FLEET_DIR FLEET_VERSION
before=$(find "$HOME/.t3" -type f | sort | xargs shasum | shasum)
T3_HOME="$HOME/.fork" run --no-updater
test -s "$HOME/.fork/frontends/t3-fleet/index.html"
test -d "$HOME/.fork/frontend-src/fleet/.git"
grep -q "T3_HOME='$HOME/.fork' " "$HOME/.fork/frontends/t3-fleet"/update-*.js
test "$before" = "$(find "$HOME/.t3" -type f | sort | xargs shasum | shasum)"
T3_HOME="$HOME/.fork" T3_SIGNATURE='identifier "com.example.other"' refused --no-updater
grep -q "The build failed" "$temp/out"
echo "A fork installs into its own folder, and only from an app with its signature"
