#!/bin/bash
# Updates the server to the newest commit on the GitHub repository's main branch. Run as root:
#
#   sudo bash /srv/stridewise/app/deploy/update-from-github.sh          newest main
#   sudo REF=abc1234 bash /srv/stridewise/app/deploy/update-from-github.sh   a given commit or tag
#   sudo FORCE=1 bash ...                                                rebuild even if already running it
#
# It keeps a copy of the repository in <install folder>/src, pulls, builds the release there
# (scripts/build-release.mjs: web app, pose models, bundled server), then runs that release's install.sh,
# which backs up first, switches over, checks the app answers and goes back by itself if it does not.
#
# A private repository needs a read-only deploy key: see README.md, "Updates from GitHub".
set -euo pipefail

say() { printf '\n== %s\n' "$*"; }
die() { printf '\n!! %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Run as root: sudo bash $0"

REPO_URL="${REPO_URL:-https://github.com/noorchauhan/technofit-coach.git}"
BRANCH="${BRANCH:-main}"
ENVF=/etc/stridewise/stridewise.env
[ -f "$ENVF" ] || die "Stridewise is not installed yet. Do the first install from a release (README.md), then use this for updates."
BASE="$(dirname "$(grep '^STRIDEWISE_ROOT=' "$ENVF" | cut -d= -f2)")"
SRC="$BASE/src"
LOCK=/run/stridewise-update.lock

exec 9>"$LOCK"
flock -n 9 || die "Another update is already running."

command -v git >/dev/null || die "git is not installed: apt install -y git"
command -v node >/dev/null || die "Node is not installed."

say "1/4 Get the code ($REPO_URL, $BRANCH)"
if [ ! -d "$SRC/.git" ]; then
  git clone --branch "$BRANCH" "$REPO_URL" "$SRC"
else
  git -C "$SRC" remote set-url origin "$REPO_URL"
  git -C "$SRC" fetch --prune origin
fi
# a build folder only: local edits here are never kept (untracked files such as the pose models stay)
if [ -n "${REF:-}" ]; then
  git -C "$SRC" fetch origin "$REF" 2>/dev/null || true
  git -C "$SRC" checkout -q --detach "$REF"
else
  git -C "$SRC" checkout -q --detach "origin/$BRANCH"
fi
COMMIT="$(git -C "$SRC" rev-parse --short HEAD)"
echo "Commit: $(git -C "$SRC" log -1 --format='%h %s (%cr)')"

RUNNING="$(cut -d' ' -f1 "$BASE/app/VERSION" 2>/dev/null || true)"
if [ "$RUNNING" = "$COMMIT" ] && [ "${FORCE:-0}" != 1 ]; then
  echo "Already running $COMMIT. Nothing to do (FORCE=1 rebuilds anyway)."
  exit 0
fi
echo "Running now: ${RUNNING:-unknown}"

say "2/4 Build tools"
# pnpm comes from Node's corepack, at the version pinned in package.json
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
command -v pnpm >/dev/null || corepack enable 2>/dev/null || true
command -v pnpm >/dev/null || npm install -g --silent "pnpm@$(node -p "require('$SRC/package.json').packageManager.split('@')[1]")"
(cd "$SRC" && pnpm --version)

say "3/4 Build the release (a few minutes)"
cd "$SRC"
pnpm install --frozen-lockfile --reporter=silent
node scripts/build-release.mjs
TARBALL="$(ls -t "$SRC"/release/stridewise-*.tar.gz | head -1)"
[ -f "$SRC/release/stridewise/server.mjs" ] || die "The build did not produce a release."
echo "Built: $(basename "$TARBALL")"

say "4/4 Install (backup, switch, check, automatic switch back on failure)"
bash "$SRC/release/stridewise/deploy/install.sh"
