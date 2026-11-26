# Deploy Stridewise on Oracle Cloud (Always Free)

Works on the free **VM.Standard.E2.1.Micro** (1 GB) and on the free Arm A1 shape. The pose model runs in each coach's browser, so the server stays light.

## Quickest: one command from Oracle Cloud Shell

Cloud Shell is the `>_` icon at the top right of the Oracle console. The `oci` tool is already installed and signed in there. The script creates its own network with a public subnet, so the old instance with no public IP doesn't matter. Terminate that instance afterwards to free your Always Free allowance.

1. On your PC (Git Bash, project folder): `git archive --format=tar.gz -o stridewise.tar.gz HEAD`
2. In Cloud Shell: gear menu → **Upload** → choose `stridewise.tar.gz`
3. In Cloud Shell:

```bash
tar -xzf stridewise.tar.gz deploy/oracle/provision.sh
ADMIN_EMAIL=you@yourclub.org bash deploy/oracle/provision.sh
```

The script creates (or reuses) the network, subnet, gateway and firewall rules for ports 22, 80 and 443. It launches an Ubuntu 24.04 `VM.Standard.E2.1.Micro`, trying each availability domain in turn, then copies the app over and runs `setup.sh`. At the end it prints the address and the one-time admin password. Running it again is safe. For the Arm shape, run `SHAPE=VM.Standard.A1.Flex bash deploy/oracle/provision.sh`.

To manage the VM later from your PC, download `~/.ssh/stridewise` from Cloud Shell (gear menu → Download).

The manual route below does the same steps by hand.

## 1. Oracle console (once)

1. Create an instance with image **Canonical Ubuntu 24.04** and shape **VM.Standard.E2.1.Micro** (or A1.Flex if available). Keep **Assign a public IPv4 address** on, and download the SSH private key.
2. If the instance shows no public IP: instance → Networking → primary VNIC → IPv4 Addresses → ⋮ → Edit → **Ephemeral public IP**.
3. Open the web ports: Networking → Virtual Cloud Networks → your VCN → Security Lists → Default Security List → **Add Ingress Rules**: source `0.0.0.0/0`, TCP, destination port `80`; and again for `443`.

## 2. From your PC (Git Bash), in the project folder

```bash
git archive --format=tar.gz -o stridewise.tar.gz HEAD
scp -i /path/to/ssh-key.key stridewise.tar.gz ubuntu@<PUBLIC_IP>:~
ssh -i /path/to/ssh-key.key ubuntu@<PUBLIC_IP>
```

Only committed files are packed. Your local `.env`, database and API keys stay on your PC.

## 3. On the VM

```bash
mkdir -p ~/stridewise && tar -xzf ~/stridewise.tar.gz -C ~/stridewise
cd ~/stridewise
ADMIN_EMAIL=you@yourclub.org bash deploy/oracle/setup.sh
```

The script:
- adds 2 GB of swap and installs Docker
- opens ports 80 and 443 on the VM firewall
- writes `deploy/oracle/.env` with a random encryption secret and a one-time admin password, and prints the password once
- builds and starts the app behind Caddy, with HTTPS
- schedules a nightly backup

The first build takes 10–20 minutes on the 1 GB VM.

Open **https://&lt;PUBLIC_IP&gt;.sslip.io**. sslip.io is a free name that points at your IP, so no signup is needed. To use your own domain, point an A record at the IP, then run `DOMAIN=your.domain bash deploy/oracle/setup.sh` again (edit `DOMAIN` and `WEB_ORIGIN` in `deploy/oracle/.env` first).

Log in with the admin email and the printed password, set a new password, then add an AI key in **Admin › AI settings** if you want AI-written notes.

## Updating

On your PC, after new commits:

```bash
git archive --format=tar.gz -o stridewise.tar.gz HEAD
scp -i /path/to/ssh-key.key stridewise.tar.gz ubuntu@<PUBLIC_IP>:~
```

On the VM:

```bash
cd ~/stridewise && tar -xzf ~/stridewise.tar.gz
cd deploy/oracle && sudo DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2) docker compose up -d --build
```

Data lives in a Docker volume and survives updates. `.env` is not in the archive, so your settings are kept.

## Backups

Each night `backup.sh` writes `~/stridewise-backups/stridewise-<date>.tar.gz` and keeps 14 days. Each archive holds the database, keyframes, keypoints and the key file. Copy them off the VM from time to time:

```bash
scp -i /path/to/ssh-key.key 'ubuntu@<PUBLIC_IP>:~/stridewise-backups/*' ./backups/
```

`deploy/oracle/.env` holds `SETTINGS_SECRET`, which decrypts API keys saved in the app. Keep a private copy of it.

## Useful commands (on the VM, in `~/stridewise/deploy/oracle`)

```bash
sudo docker compose ps                 # status
sudo docker compose logs -f app        # app logs
sudo docker compose restart app        # restart
bash backup.sh                         # backup now
```

## Notes

- **Idle reclamation:** Oracle may reclaim Always Free VMs that stay almost idle for 7 days. To avoid that, upgrade the account to Pay-As-You-Go (still free within the Always Free limits) and set a budget alert.
- **sslip.io certificate refused (rate limit):** use a free DuckDNS name (duckdns.org) pointed at your IP, or your own domain, and set `DOMAIN` as above.
- **HTTPS fails:** check the security-list rules for 80/443, then `sudo docker compose logs caddy`. Let's Encrypt needs port 80 reachable to issue the certificate.
- **Build runs out of memory:** check `free -h` shows 2 GB swap, then run `sudo docker compose up -d --build` again.
