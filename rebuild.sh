#!/bin/sh
# Invoked under build.sh's lock. The unchanged path never starts Electron.
set -eu
app=${T3_APP:-"/Applications/T3 Code (Beta).app"}
home=${T3_HOME:-"$HOME/.t3"}
# Only build from an app its maker signed. Forks sign with their own identity.
t3code='identifier "com.t3tools.t3code" and anchor apple generic and certificate leaf[subject.OU] = "ARK85ZXQ4Z"'
signature=${T3_SIGNATURE:-"$t3code"}
info="$app/Contents/Info.plist"
archive="$app/Contents/Resources/app.asar"
root="$home/frontends"
target="$root/t3-fleet"
stamp="$root/.fleet-installed"
settings="$home/userdata/desktop-settings.json"
case "${1:-}" in
  --if-needed)
    # Respect Restore Bundled Frontend and switches to other custom frontends.
    selected=$(/usr/bin/plutil -extract customFrontend.directory raw -o - "$settings" 2>/dev/null || :)
    [ "$selected" = "$target" ] || exit 0
    [ -f "$info" ] && [ -f "$archive" ] || exit 0
    ;;
  "") ;;
  *) echo "Usage: ./build.sh [--if-needed]" >&2; exit 2 ;;
esac

if [ "$(uname -s)" != Darwin ] || [ ! -f "$info" ] || [ ! -f "$archive" ]; then
  echo "Fleet requires the signed T3 Code macOS app at $app." >&2
  echo "For another location, set T3_APP to the full path of the .app bundle." >&2
  exit 1
fi

version=$(/usr/bin/plutil -extract CFBundleShortVersionString raw -o - "$info")
build=$(/usr/bin/plutil -extract CFBundleVersion raw -o - "$info")
# Detect a replacement even if T3 ships two builds with the same version.
identity="$version/$build/$(/usr/bin/stat -f '%d:%i:%z:%m' "$archive")"
if [ "${1:-}" = --if-needed ] && [ -f "$target/index.html" ] &&
   [ "$(cat "$stamp" 2>/dev/null || :)" = "$identity" ] &&
   [ "$(cat "$target/.t3-fleet-build" 2>/dev/null || :)" = "$version" ]; then
  exit 0
fi

echo "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ') Checking T3 Code $version ($build)"
/usr/bin/codesign --verify --strict -R="$signature" "$app"
bin="$app/Contents/MacOS/$(/usr/bin/plutil -extract CFBundleExecutable raw -o - "$info")"
export ELECTRON_RUN_AS_NODE=1
"$bin" --test test/*.test.mjs
"$bin" build.cjs "$archive" "$identity"
printf '%s\n' "$identity" > "$stamp.tmp"
mv -f "$stamp.tmp" "$stamp"
if [ -z "${1:-}" ]; then
  echo "In T3 Code, choose View → Use Custom Frontend… and select $target."
  echo "Review the source and save drafts before choosing Trust and Use."
fi
