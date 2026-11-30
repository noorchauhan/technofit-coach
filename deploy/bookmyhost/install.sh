#!/bin/bash
# Installs or updates Stridewise on a server that already runs other apps behind Caddy (the BookMyHost VPS
# with the CRMS). Run as root from the unpacked release folder:
#
#   first time:  sudo bash stridewise/deploy/install.sh                  (address <server-ip>.sslip.io)
#                sudo DOMAIN=run.example.in bash stridewise/deploy/install.sh
#   update:      sudo bash stridewise/deploy/install.sh
#   new address: sudo DOMAIN=run.example.in bash stridewise/deploy/install.sh   (on any later run)
# Install folder: /stridewise (or STRIDEWISE_BASE=/other/folder on the first install).
#
# What it touches, and nothing else:
#   /stridewise                releases, data, local backups (user "stridewise")
#   /etc/stridewise/           settings, root only
#   /etc/systemd/system/stridewise.service
#   /etc/cron.d/stridewise-backup
#   /etc/caddy/Caddyfile       one marked block appended once; checked with "caddy validate" before reload
# Other apps, their ports, users and data are not touched. The app listens on 127.0.0.1 only.
set -euo pipefail

say() { printf '\n== %s\n' "$*"; }
die() { printf '\n!! %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "Run as root: sudo bash $0"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
[ -f "$SRC/server.mjs" ] && [ -f "$SRC/VERSION" ] || die "Run this from an unpacked release (stridewise/deploy/install.sh)."

CONF_DIR=/etc/stridewise
ENVF=$CONF_DIR/stridewise.env
UNIT=/etc/systemd/system/stridewise.service
CADDYFILE=/etc/caddy/Caddyfile
VERSION="$(cut -d' ' -f1 "$SRC/VERSION")"
FIRST=0
[ -f "$ENVF" ] || FIRST=1
if [ "$FIRST" = 1 ]; then BASE="${STRIDEWISE_BASE:-/stridewise}"; else BASE="$(dirname "$(grep '^STRIDEWISE_ROOT=' /etc/stridewise/stridewise.env | cut -d= -f2)")"; fi
case "$BASE" in /*) ;; *) die "STRIDEWISE_BASE must be an absolute path." ;; esac
DATA=$BASE/data

# "<server-ip>.sslip.io": a free name that always points at that IP, so HTTPS works before any DNS is set up
sslip_name() {
  local ip
  ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit }}')"
  case "$ip" in
    "" | 10.* | 192.168.* | 172.1[6-9].* | 172.2[0-9].* | 172.3[01].* | 100.6[4-9].* | 100.[7-9][0-9].* | 100.1[01][0-9].* | 100.12[0-7].*)
      ip="$(curl -fs4 --max-time 8 https://api.ipify.org || true)" ;;
  esac
  [ -n "$ip" ] || die "Could not find this server's public IP. Give the address instead: sudo DOMAIN=run.example.in bash $0"
  echo "${ip//./-}.sslip.io"
}

say "1/9 Checks"
command -v node >/dev/null || die "Node is not installed. Install Node 22 (the CRMS guide, step 8)."
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=16)?0:1)' \
  || die "Node $(node -v) is too old; Stridewise needs 22.16 or later (node:sqlite statement.setReturnArrays). On Ubuntu: apt update && apt install nodejs (stays on 22, which the CRMS also supports)."
command -v npm >/dev/null || die "npm is missing (it comes with Node)."
command -v caddy >/dev/null || die "Caddy is not installed."
command -v systemctl >/dev/null || die "systemd is required."
NODE_BIN="$(command -v node)"
echo "Node $(node -v), Caddy $(caddy version | cut -d' ' -f1), release $VERSION"

OLD_DOMAIN=""
if [ "$FIRST" = 1 ]; then
  [ -n "${DOMAIN:-}" ] && [ "${DOMAIN:-}" != sslip ] || DOMAIN="$(sslip_name)"
  PORT="${PORT:-8790}"
  if ss -ltnH "( sport = :$PORT )" | grep -q .; then
    die "Port $PORT is already in use on this server. Choose another: sudo PORT=8791 bash $0"
  fi
else
  OLD_DOMAIN="$(grep '^WEB_ORIGIN=' "$ENVF" | sed 's#^WEB_ORIGIN=https\?://##')"
  if [ "${DOMAIN:-}" = sslip ]; then DOMAIN="$(sslip_name)"; fi
  DOMAIN="${DOMAIN:-$OLD_DOMAIN}"
  PORT="$(grep '^PORT=' "$ENVF" | cut -d= -f2)"
fi
DOMAIN="$(echo "$DOMAIN" | tr 'A-Z' 'a-z' | sed 's#^https\?://##; s#/.*##')"
echo "$DOMAIN" | grep -qE '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' || die "\"$DOMAIN\" is not a valid address."
if [ "$DOMAIN" != "$OLD_DOMAIN" ] && sed '/^# >>> stridewise/,/^# <<< stridewise/d' "$CADDYFILE" 2>/dev/null | grep -qE "^[[:space:]]*$DOMAIN[[:space:],{]"; then
  die "$DOMAIN already has a site block in $CADDYFILE (another app). Use a different address for Stridewise."
fi
echo "Folder $BASE, address https://$DOMAIN, port $PORT (localhost only)"
mkdir -p "$BASE"
FREE_MB=$(df -Pm "$BASE" | awk 'NR==2 {print $4}')
[ "$FREE_MB" -gt 1024 ] || die "Less than 1 GB free for $BASE."

say "2/9 User and folders"
id stridewise >/dev/null 2>&1 || useradd --system --home-dir "$BASE" --no-create-home --shell /usr/sbin/nologin stridewise
install -d -m 755 -o root -g root "$BASE" "$BASE/releases"
install -d -m 700 -o stridewise -g stridewise "$DATA"
install -d -m 700 -o root -g root "$BASE/backups" "$CONF_DIR"

if [ "$FIRST" = 1 ]; then
  say "3/9 Settings ($ENVF)"
  umask 077
  cat > "$ENVF" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=$PORT
WEB_ORIGIN=https://$DOMAIN
TRUST_PROXY=1
STRIDEWISE_ROOT=$BASE/app
WEB_DIST=web
DATABASE_URL=file:$DATA/app.db
FILES_DIR=$DATA/files
SETTINGS_SECRET=$(openssl rand -hex 32)
SESSION_DAYS=14
LLM_PROVIDER=openrouter
LLM_MODEL=
OPENROUTER_API_KEY=
GEMINI_API_KEY=
ANTHROPIC_API_KEY=
EOF
  chmod 600 "$ENVF"
  umask 022
  echo "Written. SETTINGS_SECRET encrypts the AI keys you save in the app; it is also in every backup."
else
  say "3/9 Settings kept ($ENVF)"
  say "    Backup before the update"
  STRIDEWISE_BACKUP_TAG=predeploy bash "$BASE/app/deploy/backup.sh" || die "The backup failed, so nothing was changed."
  if [ "$DOMAIN" != "$OLD_DOMAIN" ]; then
    sed -i "s#^WEB_ORIGIN=.*#WEB_ORIGIN=https://$DOMAIN#" "$ENVF"
    echo "Address changes: https://$OLD_DOMAIN -> https://$DOMAIN"
  fi
fi

say "4/9 Release $VERSION"
REL="$BASE/releases/$VERSION-$(date +%Y%m%d-%H%M%S)"
cp -a "$SRC" "$REL"
(cd "$REL" && npm install --omit=dev --no-audit --no-fund --no-package-lock --loglevel=error)
chown -R root:stridewise "$REL"
chmod -R u+rwX,g+rX,g-w,o-rwx "$REL"

say "5/9 Database and defaults"
ADMIN_PW=""
run_as_app() { (set -a; . "$ENVF"; set +a; export STRIDEWISE_ROOT="$REL"; cd "$REL"; runuser -u stridewise -m -- "$NODE_BIN" --disable-warning=ExperimentalWarning "$@"); }
if [ "$FIRST" = 1 ] && [ ! -f "$DATA/app.db" ]; then
  ADMIN_PW="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)"
  ADMIN_USERNAME="${ADMIN_USERNAME:-admin}" ADMIN_NAME="${ADMIN_NAME:-Site admin}" ADMIN_INITIAL_PASSWORD="$ADMIN_PW" \
    run_as_app seed.mjs
else
  run_as_app seed.mjs
fi

say "6/9 Service"
sed -e "s#@NODE@#$NODE_BIN#g" -e "s#@BASE@#$BASE#g" "$REL/deploy/stridewise.service" > "$UNIT"
systemctl daemon-reload
systemctl enable stridewise >/dev/null 2>&1

say "7/9 Switch to the new release and check it"
PREV="$(readlink -f "$BASE/app" 2>/dev/null || true)"
ln -sfn "$REL" "$BASE/app.next" && mv -Tf "$BASE/app.next" "$BASE/app"
systemctl restart stridewise
ok=0
for _ in $(seq 1 30); do
  if curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null; then ok=1; break; fi
  sleep 1
done
if [ "$ok" != 1 ]; then
  journalctl -u stridewise -n 30 --no-pager || true
  if [ -n "$PREV" ] && [ -d "$PREV" ]; then
    ln -sfn "$PREV" "$BASE/app.next" && mv -Tf "$BASE/app.next" "$BASE/app"
    systemctl restart stridewise || true
    die "The new release did not answer, so the previous one ($(basename "$PREV")) is running again."
  fi
  die "Stridewise did not start. The log is above."
fi
echo "Running $VERSION on 127.0.0.1:$PORT"

say "8/9 Caddy (HTTPS for $DOMAIN)"
BLOCK="$(sed -e "s#@DOMAIN@#$DOMAIN#g" -e "s#@PORT@#$PORT#g" -e "s#@BASE@#$BASE#g" "$REL/deploy/Caddyfile.stridewise")"
CURRENT="$(sed -n '/^# >>> stridewise/,/^# <<< stridewise/p' "$CADDYFILE")"
if [ "$CURRENT" = "$BLOCK" ]; then
  echo "Site block unchanged."
else
  BEFORE="$CADDYFILE.before-stridewise-$(date +%Y%m%d-%H%M%S)"
  cp -a "$CADDYFILE" "$BEFORE"
  # only the block between the stridewise markers is ever removed; the lines of other sites stay as they are
  [ -n "$CURRENT" ] && sed -i '/^# >>> stridewise/,/^# <<< stridewise/d' "$CADDYFILE"
  printf '\n%s\n' "$BLOCK" >> "$CADDYFILE"
  # the log file belongs to Caddy's user, even if a check below runs as root first
  install -d -m 755 -o caddy -g caddy /var/log/caddy
  [ -f /var/log/caddy/stridewise.log ] || install -m 640 -o caddy -g caddy /dev/null /var/log/caddy/stridewise.log
  if ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/tmp/stridewise-caddy.log 2>&1; then
    cat /tmp/stridewise-caddy.log
    cp -a "$BEFORE" "$CADDYFILE"
    die "Caddy rejected the Stridewise block, so the Caddyfile was put back unchanged. Other sites were not affected."
  fi
  if ! systemctl reload caddy; then
    # a failed reload leaves Caddy on its old config; put the file back so the next run tries again
    cp -a "$BEFORE" "$CADDYFILE"
    systemctl reload caddy || true
    die "Caddy did not reload, so the Caddyfile was put back. Other sites kept running. See: journalctl -u caddy -n 30"
  fi
  echo "Caddy updated and reloaded. The HTTPS certificate is fetched on the first visit."
fi

say "9/9 Nightly backup and tidy-up"
sed -e "s#@BASE@#$BASE#g" "$REL/deploy/stridewise-backup.cron" > /etc/cron.d/stridewise-backup
chmod 644 /etc/cron.d/stridewise-backup
# keep the three newest releases (the running one is always among them)
ls -1dt "$BASE"/releases/*/ | tail -n +4 | while read -r old; do
  [ "$(readlink -f "$BASE/app")/" = "$old" ] || rm -rf "$old"
done

echo
echo "Stridewise $VERSION is live: https://$DOMAIN"
if [ -n "$ADMIN_PW" ]; then
  echo
  echo "First sign-in (shown once; it is not stored anywhere):"
  echo "  username:  ${ADMIN_USERNAME:-admin}"
  echo "  password:  $ADMIN_PW"
  echo "You will be asked to set your own password straight away."
fi
