#!/bin/sh
# Fleet Canvas for T3 Code: install, update or remove.
#
#   curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh
#
# Options (after `sh -s --` when piped):
#   --no-updater   don't rebuild Fleet automatically when T3 Code updates
#   --uninstall    remove the updater and the built frontend
#   --help         show this help
# Environment:
#   FLEET_VERSION  release tag or branch to install (default: this release)
#   T3_APP         T3 Code app bundle (default: /Applications/T3 Code (Beta).app)
#   FLEET_DIR      where the source checkout lives (default: ~/.t3/frontend-src/fleet)
# Only for forks of T3 Code:
#   T3_HOME        the fork's data folder (default: ~/.t3)
#   T3_SIGNATURE   the code signature its app must have (default: T3 Code's)
set -eu

version=${FLEET_VERSION:-v1.6.1}
repo=${FLEET_REPO:-https://github.com/Lxvi101/t3-grid.git}
home=${T3_HOME:-"$HOME/.t3"}
dir=${FLEET_DIR:-"$home/frontend-src/fleet"}
app=${T3_APP:-"/Applications/T3 Code (Beta).app"}
target="$home/frontends/t3-fleet"
settings="$home/userdata/desktop-settings.json"
# A fork gets its own job, so it can run next to T3 Code.
label=local.t3code.fleet-rebuild
[ "$home" = "$HOME/.t3" ] || label="local.$(basename "$home" | tr -cd 'A-Za-z0-9-').fleet-rebuild"
plist="$HOME/Library/LaunchAgents/$label.plist"
updater=1
action=install

say() { printf '%s\n' "$*"; }
if [ -t 1 ]; then bold='\033[1m' red='\033[31m' off='\033[0m'; else bold='' red='' off=''; fi
step() { printf "${bold}==>${off} %s\n" "$*"; }
fail() { printf "${red}Error:${off} %s\n" "$*" >&2; exit 1; }
# Run quietly, but show the whole log if a step fails.
quiet() {
  log=$(mktemp)
  if "$@" >"$log" 2>&1; then rm -f "$log"; else
    cat "$log" >&2
    rm -f "$log"
    return 1
  fi
}

for arg in "$@"; do
  case "$arg" in
    --no-updater) updater=0 ;;
    --uninstall) action=uninstall ;;
    -h | --help)
      say "Fleet Canvas installer $version for T3 Code on macOS."
      say "Install:   curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh"
      say "Options:   --no-updater, --uninstall (pass after 'sh -s --' when piping)"
      say "Settings:  FLEET_VERSION, T3_APP, FLEET_DIR, and for forks T3_HOME, T3_SIGNATURE"
      say "The old standalone dashboard lives on https://github.com/Lxvi101/t3-grid/tree/legacy"
      exit 0
      ;;
    *) fail "Unknown option $arg. Try --help." ;;
  esac
done

[ "$(uname -s)" = Darwin ] || fail "Fleet Canvas needs T3 Code on macOS."
case "$app" in /*) ;; *) fail "T3_APP must be an absolute path to the .app bundle." ;; esac
case "$home" in /*) ;; *) fail "T3_HOME must be an absolute path." ;; esac
export T3_APP="$app" T3_HOME="$home"

active() {
  [ "$(/usr/bin/plutil -extract customFrontend.directory raw -o - "$settings" 2>/dev/null || :)" = "$target" ]
}

if [ "$action" = uninstall ]; then
  if active; then
    fail "Fleet is still T3 Code's frontend. Choose View → Restore Bundled Frontend in T3 Code first, then run this again."
  fi
  if [ -f "$plist" ]; then
    step "Removing the automatic updater"
    launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || :
    rm -f "$plist"
  fi
  # Only a folder Fleet built carries this marker. Never remove anything else.
  if [ -f "$target/.t3-fleet-build" ]; then
    step "Removing the built frontend"
    rm -rf "$target"
    rm -f "$home/frontends/.fleet-installed"
  fi
  say "Fleet Canvas is removed. Your canvas layout stays in T3 Code's local storage."
  [ -d "$dir" ] && say "The source checkout is still at $dir. Delete it if you no longer need it."
  exit 0
fi

step "Checking requirements"
[ -f "$app/Contents/Resources/app.asar" ] ||
  fail "T3 Code not found at $app. Install it, or set T3_APP to its .app path."
git --version >/dev/null 2>&1 ||
  fail "Git is required. Install Apple's Command Line Tools with: xcode-select --install"

# Fetch one release (or branch) and check it out. Plain fetches avoid the
# noisy warnings `git clone --branch` prints for annotated tags.
checkout_version() {
  git -C "$dir" fetch --quiet --depth 1 origin "$version" &&
    git -C "$dir" -c advice.detachedHead=false checkout --quiet FETCH_HEAD
}

if [ -d "$dir/.git" ]; then
  [ -z "$(git -C "$dir" status --porcelain)" ] ||
    fail "$dir has local changes. Commit or stash them, then run the installer again."
  if branch=$(git -C "$dir" symbolic-ref --quiet --short HEAD 2>/dev/null); then
    # A checkout on a branch (yours, or one following main) stays on it.
    step "Updating $dir on branch $branch"
    git -C "$dir" pull --quiet --ff-only
  else
    step "Updating Fleet to $version"
    checkout_version || fail "Couldn't download Fleet $version."
  fi
elif [ -e "$dir" ]; then
  fail "$dir exists but isn't a Fleet checkout. Move it away or set FLEET_DIR."
else
  step "Downloading Fleet $version"
  mkdir -p "$dir"
  git -C "$dir" init --quiet
  git -C "$dir" remote add origin "$repo"
  # A failed first download leaves nothing behind for the next attempt.
  checkout_version || { rm -rf "$dir"; fail "Couldn't download Fleet $version from $repo."; }
fi

step "Building Fleet into T3 Code's frontend folder"
# Verifies the signed app, runs the tests and stages the build. The installed
# app is only read, never modified.
quiet "$dir/build.sh" ||
  fail "The build failed (see above). Your current T3 Code frontend is unchanged."

if [ "$updater" = 1 ]; then
  step "Installing the updater, which rebuilds Fleet when T3 Code updates"
  quiet "$dir/install-updater.sh" ||
    fail "Fleet is built, but the updater couldn't be installed (see above)."
fi

say ""
if active; then
  say "Fleet Canvas $version is installed. T3 Code reloads it on its own."
  say "If you still see the old version, press ⌘⇧R in T3 Code."
else
  [ -t 1 ] && printf '%s' "$target" | /usr/bin/pbcopy 2>/dev/null || :
  say "Fleet Canvas $version is built. One step is left, in T3 Code:"
  say ""
  say "  1. Save any drafts, then choose View → Use Custom Frontend…"
  say "  2. Press ⌘⇧G, paste this folder path and choose the folder:"
  say "       $target"
  say "  3. Review the prompt and choose Trust and Use. T3 Code reloads with Fleet."
  say "     Only approve code you trust: the frontend gets T3 Code's desktop permissions."
  say ""
  say "Then open Fleet at the bottom of the sidebar."
fi
say ""
say "Update: run the same command again."
say "Remove: curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh -s -- --uninstall"
