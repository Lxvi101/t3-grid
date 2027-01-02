#!/bin/sh
# One-shot job. Watch both installation and launch because an updater can replace
# the whole app bundle, invalidating a watch on a file inside it.
set -eu
umask 077
cd "$(dirname "$0")"
home=${T3_HOME:-"$HOME/.t3"}
# A fork gets its own job, so it can run next to T3 Code.
label=local.t3code.fleet-rebuild
[ "$home" = "$HOME/.t3" ] || label="local.$(basename "$home" | tr -cd 'A-Za-z0-9-').fleet-rebuild"
domain="gui/$(id -u)"
agents="$HOME/Library/LaunchAgents"
plist="$agents/$label.plist"
log="$HOME/Library/Logs/$label.log"
app=${T3_APP:-"/Applications/T3 Code (Beta).app"}
case "$app" in
  /*) ;;
  *) echo "Use an absolute .app path for T3_APP." >&2; exit 1 ;;
esac
if [ ! -f "$app/Contents/Resources/app.asar" ]; then
  echo "T3 Code not found at $app. Set T3_APP to your installation path." >&2
  exit 1
fi
mkdir -p "$agents" "$HOME/Library/Logs"
temp=$(mktemp "$agents/.$label.XXXXXX")
trap 'rm -f "$temp"' EXIT
/usr/bin/plutil -create xml1 "$temp"
setkey() { /usr/bin/plutil -insert "$@" "$temp"; }
setkey Label -string "$label"
setkey EnvironmentVariables -dictionary
setkey EnvironmentVariables.T3_APP -string "$app"
setkey EnvironmentVariables.T3_HOME -string "$home"
[ -z "${T3_SIGNATURE:-}" ] || setkey EnvironmentVariables.T3_SIGNATURE -string "$T3_SIGNATURE"
setkey ProgramArguments -array
setkey ProgramArguments.0 -string "$PWD/build.sh"
setkey ProgramArguments.1 -string "--if-needed"
setkey RunAtLoad -bool true
setkey WatchPaths -array
setkey WatchPaths.0 -string "$app"
setkey WatchPaths.1 -string "$app/Contents/Info.plist"
setkey WatchPaths.2 -string "$app/Contents/Resources/app.asar"
setkey WatchPaths.3 -string "$home/userdata/desktop-last-started-version"
setkey StartInterval -integer 900
setkey ThrottleInterval -integer 10
setkey ProcessType -string Background
setkey StandardOutPath -string "$log"
setkey StandardErrorPath -string "$log"
/usr/bin/plutil -lint "$temp"
if launchctl print "$domain/$label" >/dev/null 2>&1; then
  launchctl bootout "$domain/$label"
fi
mv -f "$temp" "$plist"
launchctl bootstrap "$domain" "$plist"
echo "Installed $plist"
