#!/bin/sh
# Exercise the real signed client with an isolated home and a disposable copy
# of the integration. No launchd job or live client files are touched.
set -eu
cd "$(dirname "$0")/.."
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
export HOME="$temp/home"
root="$HOME/.t3/frontends"
target="$root/t3-fleet"
settings="$HOME/.t3/userdata/desktop-settings.json"
mkdir -p "$HOME/.t3/userdata" "$temp/src/test"
cp build.sh rebuild.sh install-updater.sh ./*.js ./*.cjs ./*.css "$temp/src/"
cp test/*.test.mjs "$temp/src/test/"
cp -R fonts "$temp/src/"
cd "$temp/src"
printf '{"customFrontend":{"directory":"%s"}}\n' "$target" > "$settings"
./build.sh --if-needed
test -s "$target/index.html"
test -s "$target"/drawing-*.js
test -s "$target"/ink-*.js
test -s "$target/fonts/shantell-sans.woff2"
test ! -e "$target"/whiteboard-*/sdk.js
grep -q 'composerDrafts:' "$target"/assets/main-*.js
# Logos are optional to the build, so a T3 change drops them without an error.
for driver in codex claudeAgent; do
  grep -q "\"$driver\":{\"svg\":" "$target"/assets/main-*.js
done
cp "$target/index.html" "$temp/first"
./build.sh --if-needed
cmp "$temp/first" "$target/index.html"
echo "Unchanged build skipped"
echo previous > "$root/.fleet-installed"
printf '{}\n' > "$settings"
./build.sh --if-needed
cmp "$temp/first" "$target/index.html"
echo "Other frontend selection respected"
printf '{"customFrontend":{"directory":"%s"}}\n' "$target" > "$settings"
mv bridge.cjs bridge.good
echo 'module.exports = () => { throw Error("mock incompatible client"); }; module.exports.findSharedChunk = require("./bridge.good").findSharedChunk;' > bridge.cjs
if ./build.sh --if-needed > "$temp/log" 2>&1; then exit 1; fi
grep -q 'mock incompatible client' "$temp/log"
cmp "$temp/first" "$target/index.html"
test "$(cat "$root/.fleet-installed")" = previous
echo "Rejected incompatible build without replacing frontend"
mv bridge.good bridge.cjs
./build.sh --if-needed
if cmp -s "$temp/first" "$target/index.html"; then exit 1; fi
test "$(cat "$root/.fleet-installed")" != previous
echo "Changed installation rebuilt on retry"

# Verify the launchd settings without registering or stopping a real job.
mkdir "$temp/bin"
cat > "$temp/bin/launchctl" <<'STUB'
#!/bin/sh
case "$1" in
  print) exit 1 ;;
  bootstrap) test -f "$3" ;;
  *) exit 2 ;;
esac
STUB
chmod +x "$temp/bin/launchctl"
ln -s "${T3_APP:-/Applications/T3 Code (Beta).app}" "$temp/Example App.app"
T3_APP="$temp/Example App.app" PATH="$temp/bin:$PATH" ./install-updater.sh
plist="$HOME/Library/LaunchAgents/local.t3code.fleet-rebuild.plist"
test "$(/usr/bin/plutil -extract EnvironmentVariables.T3_APP raw -o - "$plist")" = "$temp/Example App.app"
test "$(/usr/bin/plutil -extract ProgramArguments.0 raw -o - "$plist")" = "$PWD/build.sh"
test "$(/usr/bin/plutil -extract ProgramArguments.1 raw -o - "$plist")" = "--if-needed"
echo "Verified the updater uses the selected app and source directory"
test "$(/usr/bin/plutil -extract EnvironmentVariables.T3_HOME raw -o - "$plist")" = "$HOME/.t3"

fork='identifier "com.example.fork"'
T3_HOME="$HOME/.fork" T3_SIGNATURE="$fork" T3_APP="$temp/Example App.app" PATH="$temp/bin:$PATH" ./install-updater.sh
plist="$HOME/Library/LaunchAgents/local.fork.fleet-rebuild.plist"
test "$(/usr/bin/plutil -extract EnvironmentVariables.T3_HOME raw -o - "$plist")" = "$HOME/.fork"
test "$(/usr/bin/plutil -extract EnvironmentVariables.T3_SIGNATURE raw -o - "$plist")" = "$fork"
test "$(/usr/bin/plutil -extract WatchPaths.3 raw -o - "$plist")" = "$HOME/.fork/userdata/desktop-last-started-version"
echo "A fork gets its own updater next to T3 Code's"
