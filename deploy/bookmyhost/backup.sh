#!/bin/bash
# Backs up Stridewise: a consistent copy of the database, the stored files (keyframes, keypoints, kept videos),
# the key file and the settings (SETTINGS_SECRET is needed to read saved AI keys). Run as root.
#   nightly by /etc/cron.d/stridewise-backup, and before every update by install.sh (tag "predeploy")
# Local copies: <install folder>/backups (14 days of nightly, the last 5 predeploy).
# Off-site: also sent to the restic repository in /root/.stridewise-offsite.env when that file exists
# (set it up once with offsite-setup.sh).
set -euo pipefail
BASE="$(dirname "$(grep '^STRIDEWISE_ROOT=' /etc/stridewise/stridewise.env | cut -d= -f2)")"
DATA=$BASE/data
DEST=$BASE/backups
TAG="${STRIDEWISE_BACKUP_TAG:-nightly}"
STAMP="$(date +%Y%m%d-%H%M%S)"
NODE_BIN="$(command -v node)"

install -d -m 700 "$DEST"
if [ ! -f "$DATA/app.db" ]; then echo "No database yet; nothing to back up."; exit 0; fi

# the copy is made by the app's own user, so SQLite never leaves root-owned files beside the live database
SNAP="$DATA/.backup"
runuser -u stridewise -- mkdir -p "$SNAP"
runuser -u stridewise -- "$NODE_BIN" --disable-warning=ExperimentalWarning -e "
  const { DatabaseSync } = require('node:sqlite');
  const fs = require('node:fs');
  fs.rmSync('$SNAP/app.db', { force: true });
  new DatabaseSync('$DATA/app.db').exec(\"VACUUM INTO '$SNAP/app.db'\");
"

ITEMS=(".backup/app.db")
[ -d "$DATA/files" ] && ITEMS+=("files")
[ -f "$DATA/secret.key" ] && ITEMS+=("secret.key")
OUT="$DEST/stridewise-$TAG-$STAMP.tar.gz"
tar -czf "$OUT" -C "$DATA" "${ITEMS[@]}" -C / etc/stridewise
chmod 600 "$OUT"
echo "Backup written: $OUT ($(du -h "$OUT" | cut -f1))"

find "$DEST" -name 'stridewise-nightly-*.tar.gz' -mtime +14 -delete
ls -1t "$DEST"/stridewise-predeploy-*.tar.gz 2>/dev/null | tail -n +6 | xargs -r rm -f

if [ -f /root/.stridewise-offsite.env ] && [ "${STRIDEWISE_SKIP_OFFSITE:-0}" != 1 ]; then
  # shellcheck disable=SC1091
  set -a; . /root/.stridewise-offsite.env; set +a
  restic backup --quiet --tag "$TAG" --host stridewise "$SNAP/app.db" "$DATA/files" /etc/stridewise $( [ -f "$DATA/secret.key" ] && echo "$DATA/secret.key" )
  if [ "$TAG" = nightly ]; then
    restic forget --quiet --host stridewise --keep-last 20 --keep-daily 14 --keep-weekly 8 --keep-monthly 12 --prune
    [ "$(date +%u)" = 7 ] && restic check --quiet
  fi
  echo "Off-site copy sent."
fi
rm -f "$SNAP/app.db"
