#!/usr/bin/env bash
# Nightly backup: a consistent copy of the SQLite database (VACUUM INTO) plus the stored files
# (keyframes, keypoints, opt-in videos) and the encryption key file if one exists.
# Keeps 14 days in ~/stridewise-backups. Copy that folder off the VM now and then (scp) for real safety.
set -euo pipefail
cd "$(dirname "$0")"
DEST="$HOME/stridewise-backups"
STAMP="$(date +%Y%m%d-%H%M)"
mkdir -p "$DEST"
sudo docker compose exec -T app node -e "
  const { DatabaseSync } = require('node:sqlite');
  const fs = require('node:fs');
  fs.mkdirSync('data/backups', { recursive: true });
  fs.rmSync('data/backups/app.db', { force: true });
  new DatabaseSync('data/app.db').exec(\"VACUUM INTO 'data/backups/app.db'\");
"
sudo docker compose exec -T app sh -c 'cd data && tar -czf - backups/app.db $( [ -d files ] && echo files ) $( [ -f secret.key ] && echo secret.key )'   > "$DEST/stridewise-$STAMP.tar.gz"
find "$DEST" -name 'stridewise-*.tar.gz' -mtime +14 -delete
echo "Backup written: $DEST/stridewise-$STAMP.tar.gz"
