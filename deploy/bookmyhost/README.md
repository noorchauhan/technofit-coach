# Host Stridewise on the BookMyHost server (beside the CRMS)

The server already runs the CRMS: Ubuntu 24.04, Node 22, Caddy for HTTPS, systemd, firewall open on 22, 80
and 443 only. Stridewise moves in next to it without touching it:

| | CRMS | Stridewise |
| --- | --- | --- |
| Folder | `/srv/crms` | `/stridewise` |
| Linux user | `crms` | `stridewise` |
| Service | `crms` | `stridewise` |
| Port (localhost only) | 8787 | 8790 |
| Memory cap | 3 GB | 768 MB |
| Address | its own domain | `<server-ip>.sslip.io` for now; its own domain or subdomain later |
| Nightly backup | 4:00 | 3:30 |

The pose model runs in each coach's browser, so the server only stores reports. It needs about 150 MB of
memory and a few MB of disk per coach per month (more if coaches keep videos).

The installer adds one marked block to `/etc/caddy/Caddyfile`. It checks the whole file with
`caddy validate` first and puts the file back if anything is wrong, so the CRMS site cannot be broken by it.

## 0. The address

**For now: nothing to set up.** Without a domain the installer uses `<server-ip>.sslip.io` (for example
`203-0-113-7.sslip.io`). sslip.io is a free name service that always points at the IP written in the name,
so Caddy can get a real HTTPS certificate straight away. Camera recording and installing the app both work.

**Later, a real domain:** add an **A record** at your registrar (for example `run.yourdomain.in`, TTL 300)
pointing at the server's IP, wait until `nslookup run.yourdomain.in` shows the IP, then run the installer
again with `DOMAIN=run.yourdomain.in` (see "Change the address" below).

## 1. On your PC: build the release

In the project folder (Git Bash):

```bash
node scripts/build-release.mjs
```

This builds the web app, bundles the server into plain JavaScript and writes
`release/stridewise-<version>.tar.gz` (about 24 MB). Your `.env`, database and keys are not in it.

## 2. Copy it to the server

Use the same SSH key and `deploy` user as for the CRMS:

```bash
scp -i ~/.ssh/crms_ed25519 release/stridewise-*.tar.gz deploy@SERVER_IP:~
ssh -i ~/.ssh/crms_ed25519 deploy@SERVER_IP
```

## 3. On the server: install

```bash
rm -rf ~/stridewise && tar -xzf ~/stridewise-*.tar.gz -C ~ && rm ~/stridewise-*.tar.gz
node -v        # must be v22.16 or later
sudo bash ~/stridewise/deploy/install.sh
```

If `node -v` is older than v22.16: `sudo apt update && sudo apt install nodejs`, then
`sudo systemctl restart crms` and check the CRMS still opens. It stays on Node 22, which the CRMS needs.

The installer checks Node, Caddy and the port, then:

1. creates the `stridewise` user and `/stridewise/{releases,data,backups}`;
2. writes the settings to `/etc/stridewise/stridewise.env` (root only), with a random `SETTINGS_SECRET`;
3. installs the release and the password hasher (`npm`, one small package);
4. creates the database and the first admin;
5. starts the `stridewise` service and waits for it to answer;
6. adds the Caddy block and reloads Caddy;
7. schedules the nightly backup.

The `/stridewise` folder you already made is used as the install folder. The installer sets it to belong to
root (mode 755) and creates its subfolders, so keep uploading release files to your home folder (`~`), not
into `/stridewise`.

At the end it prints the address and the **first admin sign-in (username `admin` and a one-time password)**.
It is shown once and not stored anywhere. Open the address, sign in, and set your own password.

Then, in the app: **Account** to add your email, **Admin › AI settings** to add an AI key if you want
AI-written notes, and **Admin › Coaches** to add coaches.

## Updates

Repeat steps 1 to 3:

```bash
sudo bash ~/stridewise/deploy/install.sh
```

It backs up first (stops if the backup fails), keeps your settings and data, switches to the new release,
and goes back to the previous one by itself if the new one does not answer. The last three releases stay
on the server.

## Updates from GitHub (recommended)

Once the code is on GitHub (`https://github.com/noorchauhan/technofit-coach`, branch `main`), the server can
update itself:

```bash
sudo bash /srv/stridewise/app/deploy/update-from-github.sh
```

It keeps a copy of the repository in `/srv/stridewise/src`, pulls the newest `main` and builds the release
there. That takes a few minutes, and the server needs `git`, which the CRMS already uses. Then it runs the
same `install.sh` as above, so every update:
- backs up first;
- checks the new version answers;
- switches back by itself if it does not.

If the newest commit is already running, it does nothing. Options:

| What | Command |
| --- | --- |
| A given commit or tag | `sudo REF=abc1234 bash /srv/stridewise/app/deploy/update-from-github.sh` |
| Rebuild what is running | `sudo FORCE=1 bash /srv/stridewise/app/deploy/update-from-github.sh` |
| Another branch | `sudo BRANCH=dev bash /srv/stridewise/app/deploy/update-from-github.sh` |

**First time only:** the release installed before this script existed doesn't contain it yet. Fetch it once
from GitHub. After that, every release brings it along:

```bash
curl -fsSL https://raw.githubusercontent.com/noorchauhan/technofit-coach/main/deploy/bookmyhost/update-from-github.sh -o /root/update-from-github.sh
sudo bash /root/update-from-github.sh
```

**If the repository is private,** give the server a read-only deploy key:

1. Run `sudo ssh-keygen -t ed25519 -f /root/.ssh/stridewise_deploy -N ""`, then `sudo cat /root/.ssh/stridewise_deploy.pub`.
2. On GitHub, go to the repository's **Settings › Deploy keys › Add deploy key**, paste the key, and leave write access off.
3. Run:
   ```bash
   sudo bash -c 'printf "Host github-stridewise
  HostName github.com
  User git
  IdentityFile /root/.ssh/stridewise_deploy
" >> /root/.ssh/config'
   ```
4. Update with:
   ```bash
   sudo REPO_URL=git@github-stridewise:noorchauhan/technofit-coach.git bash /srv/stridewise/app/deploy/update-from-github.sh
   ```

The address the copy was made from is kept, so later updates need no `REPO_URL`.

## Change the address

Once the new name points at the server:

```bash
sudo DOMAIN=run.yourdomain.in bash ~/stridewise/deploy/install.sh
```

It backs up, updates the address in the settings, swaps the Stridewise block in the Caddyfile (checked with
`caddy validate`, put back if anything fails) and reloads Caddy. Coaches sign in again at the new address,
and links already shared under the old address stop working, so send new ones. `DOMAIN=sslip` goes back to
the sslip.io name.

## Going back

```bash
sudo bash /stridewise/app/deploy/rollback.sh
```

That changes the code only. If the newer release changed the database, also restore the `predeploy` backup
taken just before it (below).

## Backups

Every night at 3:30 and before every update: `/stridewise/backups/stridewise-<tag>-<time>.tar.gz`.
Each holds the database, the stored files (keyframes, keypoints, kept videos) and the settings. 14 days of
nightly copies and the last 5 `predeploy` copies are kept. Log: `/var/log/stridewise-backup.log`.

**Off-site (recommended), once:**

```bash
sudo bash /stridewise/app/deploy/offsite-setup.sh
```

It sends the same backups to the BookMyHost bucket the CRMS already uses. It uses the CRMS's bucket keys
and its own folder (`stridewise`) and encryption password (`/root/.stridewise-restic-pass`). **Copy that
password into your password manager**: without it the off-site copies cannot be read.

## Restore

From a local backup:

```bash
sudo bash /stridewise/app/deploy/restore.sh /stridewise/backups/stridewise-nightly-<time>.tar.gz
```

From the off-site copy:

```bash
sudo bash -c 'set -a; . /root/.stridewise-offsite.env; restic snapshots --host stridewise; restic restore latest --host stridewise --target /root/stridewise-restore'
sudo bash /stridewise/app/deploy/restore.sh --dir /root/stridewise-restore
```

The data in place before a restore is moved to `/stridewise/data.before-restore-<time>`, never deleted.

## Everyday commands

| What | Command |
| --- | --- |
| Is it running? | `systemctl status stridewise` |
| Its log | `journalctl -u stridewise -n 100` |
| Restart | `sudo systemctl restart stridewise` |
| Locked out of the admin account | `cd /stridewise/app && sudo bash -c 'set -a; . /etc/stridewise/stridewise.env; runuser -u stridewise -m -- node --disable-warning=ExperimentalWarning reset-admin.mjs admin'` |
| Settings (AI keys can also go here) | `sudo nano /etc/stridewise/stridewise.env`, then restart |
| Version running | `cat /stridewise/app/VERSION` |
| Web access log | `/var/log/caddy/stridewise.log` |

## If something goes wrong

- **The installer stops with "Port 8790 is already in use".** Run it with another port:
  `sudo PORT=8791 bash ~/stridewise/deploy/install.sh` (first install only).
- **The site shows a certificate error for a few minutes.** Caddy gets the certificate on the first visit,
  once DNS points at the server. Check `nslookup` and `journalctl -u caddy -n 30`.
- **"Caddy rejected the new block".** The Caddyfile was put back as it was; the CRMS is unaffected.
  Send the printed message.
