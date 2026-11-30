#!/bin/bash
# Goes back to the previous release (the code only; data is not touched). Run as root:
#   sudo bash <install folder>/app/deploy/rollback.sh
# If the newer release changed the database, restore the "predeploy" backup taken before it (restore.sh).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root: sudo bash $0" >&2; exit 1; }
BASE="$(dirname "$(grep '^STRIDEWISE_ROOT=' /etc/stridewise/stridewise.env | cut -d= -f2)")"
CUR="$(readlink -f "$BASE/app")"
PREV="$(ls -1dt "$BASE"/releases/*/ | sed 's#/$##' | grep -v '\.rolled-back$' | grep -vx "$CUR" | head -1 || true)"
[ -n "$PREV" ] || { echo "There is no earlier release on this server." >&2; exit 1; }
echo "Now:   $(basename "$CUR")"
echo "Going: $(basename "$PREV")"
ln -sfn "$PREV" "$BASE/app.next" && mv -Tf "$BASE/app.next" "$BASE/app"
# the newer release is set aside, so a second rollback does not bounce back to it
mv "$CUR" "$CUR.rolled-back"
systemctl restart stridewise
PORT="$(grep '^PORT=' /etc/stridewise/stridewise.env | cut -d= -f2)"
for _ in $(seq 1 30); do
  curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null && { echo "OK: running $(basename "$PREV")"; exit 0; }
  sleep 1
done
echo "!! It did not answer. Log:" >&2
journalctl -u stridewise -n 30 --no-pager
exit 1
