#!/usr/bin/env bash
# One-time setup of Stridewise on an Oracle Cloud Ubuntu VM (works on the 1 GB E2.1.Micro).
# Run from the unpacked project folder:   bash deploy/oracle/setup.sh
# Optional: ADMIN_EMAIL=you@club.org DOMAIN=stridewise.example.org bash deploy/oracle/setup.sh
set -euo pipefail
cd "$(dirname "$0")"
HERE="$(pwd)"

say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

say "1/6 Swap file (2 GB) so the 1 GB VM can build the app"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
free -h | sed -n 1,3p

say "2/6 Docker"
if ! command -v docker >/dev/null; then
  sudo apt-get update -y
  sudo apt-get install -y docker.io docker-compose-v2
  sudo systemctl enable --now docker
fi
sudo docker --version

say "3/6 Firewall: open ports 80 and 443 on the VM (Oracle's Ubuntu image blocks them by default)"
for p in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || sudo iptables -I INPUT -p tcp --dport "$p" -j ACCEPT
done
if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save >/dev/null; fi
echo "Also add ingress rules for TCP 80 and 443 in the VCN security list (see README.md)."

say "4/6 Settings (.env)"
PUBLIC_IP="$(curl -fsS --max-time 10 https://api.ipify.org || true)"
DOMAIN="${DOMAIN:-${PUBLIC_IP:+$PUBLIC_IP.sslip.io}}"
if [ -z "$DOMAIN" ]; then echo "Could not find the public IP. Run again with DOMAIN=<your-ip>.sslip.io"; exit 1; fi
if [ ! -f .env ]; then
  ADMIN_PW="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)"
  cat > .env <<EOF
DOMAIN=$DOMAIN
NODE_ENV=production
PORT=8787
WEB_ORIGIN=https://$DOMAIN
TRUST_PROXY=1
SETTINGS_SECRET=$(openssl rand -hex 32)
ADMIN_EMAIL=${ADMIN_EMAIL:-admin@stridewise.local}
ADMIN_NAME=${ADMIN_NAME:-Site admin}
ADMIN_INITIAL_PASSWORD=$ADMIN_PW
LLM_PROVIDER=anthropic
LLM_MODEL=
OPENROUTER_API_KEY=
GEMINI_API_KEY=
ANTHROPIC_API_KEY=
EOF
  chmod 600 .env
  echo "Created deploy/oracle/.env"
  echo "First admin:    ${ADMIN_EMAIL:-admin@stridewise.local}"
  echo "First password: $ADMIN_PW   (you must change it at first login)"
else
  echo "Keeping existing .env (DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2))"
fi
export DOMAIN="$(grep '^DOMAIN=' .env | cut -d= -f2)"

say "5/6 Build and start (first build takes about 10-20 minutes on this VM)"
sudo DOMAIN="$DOMAIN" docker compose up -d --build

say "6/6 Nightly backup at 03:15 (keeps 14 days in ~/stridewise-backups)"
chmod +x "$HERE/backup.sh"
( crontab -l 2>/dev/null | grep -v stridewise-backup ; echo "15 3 * * * $HERE/backup.sh >/dev/null 2>&1 # stridewise-backup" ) | crontab -

echo
echo "Waiting for the app to answer..."
for i in $(seq 1 60); do
  if sudo docker compose exec -T app node -e "fetch('http://localhost:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then break; fi
  sleep 5
done
echo
echo "Done. Open https://$DOMAIN"
echo "(The HTTPS certificate is issued on the first visit; if the page fails, wait a minute and reload.)"
