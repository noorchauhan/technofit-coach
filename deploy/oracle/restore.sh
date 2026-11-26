#!/usr/bin/env bash
# Restore a nightly backup made by backup.sh (database, stored files and the encryption key).
#
#   bash deploy/oracle/restore.sh ~/stridewise-backups/stridewise-YYYYMMDD-HHMM.tar.gz
#
# The app stops, the current data is copied aside inside the data volume (before-restore-<time>/, not
# deleted), the backup is unpacked in its place and the app starts again. Test this once after going live,
# so you know it works before you need it.
set -euo pipefail
cd "$(dirname "$0")"
ARCHIVE=${1:?Give the backup file, e.g. ~/stridewise-backups/stridewise-YYYYMMDD-HHMM.tar.gz}
[ -f "$ARCHIVE" ] || { echo "No such file: $ARCHIVE"; exit 1; }
ARCHIVE=$(cd "$(dirname "$ARCHIVE")" && pwd)/$(basename "$ARCHIVE")
STAMP="$(date +%Y%m%d-%H%M)"
tar -tzf "$ARCHIVE" | grep -q '^backups/app.db$' || { echo "This archive has no database (backups/app.db)."; exit 1; }

echo "Stopping the app..."
sudo docker compose stop app
echo "Restoring inside the data volume..."
# a one-off container with the same data volume (/app/apps/api/data) and the archive mounted read-only
sudo docker compose run --rm --no-deps -v "$ARCHIVE:/restore.tar.gz:ro" --entrypoint sh app -c "
  set -e
  cd /app/apps/api/data
  mkdir -p before-restore-$STAMP
  for f in app.db app.db-wal app.db-shm secret.key files; do [ -e \"\$f\" ] && mv \"\$f\" before-restore-$STAMP/ || true; done
  mkdir -p /tmp/r && tar -xzf /restore.tar.gz -C /tmp/r
  cp /tmp/r/backups/app.db app.db
  [ -d /tmp/r/files ] && cp -a /tmp/r/files files || true
  [ -f /tmp/r/secret.key ] && cp /tmp/r/secret.key secret.key || true
"
echo "Starting the app..."
sudo docker compose start app
echo "Restored from $ARCHIVE. The previous data is kept in the data volume under before-restore-$STAMP/."
