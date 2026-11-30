#!/bin/bash
# One-time: send Stridewise backups off the server too, into its own restic repository in the same
# BookMyHost bucket the CRMS already uses. Run as root after the CRMS off-site backup is working:
#   sudo bash /stridewise/app/deploy/offsite-setup.sh
# It reuses the bucket keys in /root/.crms-offsite.env (so a key change there applies here as well), puts
# Stridewise in its own folder of the bucket ("stridewise" beside "crms"), and makes its own encryption
# password in /root/.stridewise-restic-pass. Nothing secret is printed.
# Another bucket: STRIDEWISE_RESTIC_REPOSITORY=s3:https://host/bucket/folder sudo -E bash offsite-setup.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root." >&2; exit 1; }
command -v restic >/dev/null || { echo "restic is not installed (the CRMS backup guide installs it)." >&2; exit 1; }
CRMS_ENV=/root/.crms-offsite.env
[ -f "$CRMS_ENV" ] || { echo "$CRMS_ENV not found. Set up the CRMS off-site backup first, or write /root/.stridewise-offsite.env by hand." >&2; exit 1; }

REPO="${STRIDEWISE_RESTIC_REPOSITORY:-}"
if [ -z "$REPO" ]; then
  CRMS_REPO="$(set -a; . "$CRMS_ENV"; echo "${RESTIC_REPOSITORY:-}")"
  [ -n "$CRMS_REPO" ] || { echo "RESTIC_REPOSITORY is not in $CRMS_ENV. Run again with STRIDEWISE_RESTIC_REPOSITORY=... set." >&2; exit 1; }
  REPO="${CRMS_REPO%/*}/stridewise"
fi

PASS=/root/.stridewise-restic-pass
if [ ! -f "$PASS" ]; then
  umask 077
  openssl rand -base64 32 > "$PASS"
  echo "Made $PASS. Copy it into your password manager now: without it the off-site backup cannot be read."
fi
chmod 600 "$PASS"

umask 077
cat > /root/.stridewise-offsite.env <<EOF
# bucket keys come from the CRMS file; repository and password are Stridewise's own
. $CRMS_ENV
RESTIC_REPOSITORY=$REPO
RESTIC_PASSWORD_FILE=$PASS
EOF
chmod 600 /root/.stridewise-offsite.env

set -a; . /root/.stridewise-offsite.env; set +a
if restic cat config >/dev/null 2>&1; then
  echo "Repository already exists: $REPO"
else
  restic init
  echo "Repository created: $REPO"
fi
BASE="$(dirname "$(grep '^STRIDEWISE_ROOT=' /etc/stridewise/stridewise.env | cut -d= -f2)")"
STRIDEWISE_BACKUP_TAG=manual bash "$BASE/app/deploy/backup.sh"
restic snapshots --host stridewise
echo "Done. The nightly backup now also goes off-site."
