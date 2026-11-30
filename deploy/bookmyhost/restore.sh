#!/bin/bash
# Restores Stridewise data from a backup made by backup.sh. Run as root:
#   sudo bash <install folder>/app/deploy/restore.sh <install folder>/backups/stridewise-nightly-20261201-033000.tar.gz
# From the off-site copy, first fetch the files with restic (see README.md, "Restore"), then run this
# with --dir <folder> instead of a tarball.
# The current data is moved aside to <install folder>/data.before-restore-<time>, never deleted.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root: sudo bash $0 <backup.tar.gz>" >&2; exit 1; }
BASE="$(dirname "$(grep '^STRIDEWISE_ROOT=' /etc/stridewise/stridewise.env | cut -d= -f2)")"
DATA=$BASE/data
WORK="$(mktemp -d)"
ASIDE=""
trap 'rm -rf "$WORK"' EXIT

if [ "${1:-}" = "--dir" ]; then
  SRC="${2:?folder}"
  # restic restores the absolute paths it backed up
  [ -f "$SRC$DATA/.backup/app.db" ] || { echo "No $DATA/.backup/app.db under $SRC" >&2; exit 1; }
  mkdir -p "$WORK/data/.backup"
  cp -a "$SRC$DATA/.backup/app.db" "$WORK/data/.backup/app.db"
  [ -d "$SRC$DATA/files" ] && cp -a "$SRC$DATA/files" "$WORK/data/files"
  [ -f "$SRC$DATA/secret.key" ] && cp -a "$SRC$DATA/secret.key" "$WORK/data/secret.key"
  [ -d "$SRC/etc/stridewise" ] && mkdir -p "$WORK/etc" && cp -a "$SRC/etc/stridewise" "$WORK/etc/stridewise"
else
  TARBALL="${1:?usage: restore.sh <backup.tar.gz> | --dir <folder>}"
  [ -f "$TARBALL" ] || { echo "Not found: $TARBALL" >&2; exit 1; }
  mkdir -p "$WORK/data"
  tar -xzf "$TARBALL" -C "$WORK/data" --exclude='etc/*'
  tar -xzf "$TARBALL" -C "$WORK" --wildcards 'etc/*' 2>/dev/null || true
fi
[ -f "$WORK/data/.backup/app.db" ] || { echo "The backup has no database." >&2; exit 1; }

echo "== stop"
systemctl stop stridewise
ASIDE="$DATA.before-restore-$(date +%Y%m%d-%H%M%S)"
[ -d "$DATA" ] && mv "$DATA" "$ASIDE" && echo "Current data moved to $ASIDE"

echo "== restore"
install -d -m 700 -o stridewise -g stridewise "$DATA"
mv "$WORK/data/.backup/app.db" "$DATA/app.db"
[ -d "$WORK/data/files" ] && mv "$WORK/data/files" "$DATA/files"
[ -f "$WORK/data/secret.key" ] && mv "$WORK/data/secret.key" "$DATA/secret.key"
chown -R stridewise:stridewise "$DATA"
if [ -f "$WORK/etc/stridewise/stridewise.env" ]; then
  # the saved AI keys can only be read with the SETTINGS_SECRET they were saved with
  OLD="$(grep '^SETTINGS_SECRET=' "$WORK/etc/stridewise/stridewise.env" || true)"
  NOW="$(grep '^SETTINGS_SECRET=' /etc/stridewise/stridewise.env || true)"
  if [ -n "$OLD" ] && [ "$OLD" != "$NOW" ]; then
    cp -a /etc/stridewise/stridewise.env "/etc/stridewise/stridewise.env.before-restore"
    sed -i "s#^SETTINGS_SECRET=.*#$OLD#" /etc/stridewise/stridewise.env
    echo "SETTINGS_SECRET taken from the backup (old settings saved as stridewise.env.before-restore)."
  fi
fi

echo "== start"
systemctl start stridewise
PORT="$(grep '^PORT=' /etc/stridewise/stridewise.env | cut -d= -f2)"
for _ in $(seq 1 30); do
  curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null && { echo "OK: restored and running."; exit 0; }
  sleep 1
done
echo "!! It did not answer. The previous data is in $ASIDE." >&2
journalctl -u stridewise -n 30 --no-pager
exit 1
