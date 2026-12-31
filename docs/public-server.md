# A public LifeOS on a free server

A second LifeOS for other people, apart from the one on your laptop: its own server, database and passwords. Nothing is shared between them.
Written for Oracle Cloud's Always Free server; any new Ubuntu 24.04 server works the same way. **Not tried on a real Oracle server yet.**

## Set it up

1. Make an account at [oracle.com/cloud/free](https://www.oracle.com/cloud/free/). Free servers exist only in the home region you pick there.
2. Create a compute instance: image **Ubuntu 24.04**, shape **VM.Standard.A1.Flex** with 2 OCPUs and 12 GB of memory, a public IPv4 address, and a boot volume of
   100 GB. If it says "out of capacity", try again later. Download the SSH key it offers and keep it.
3. Before pressing Create, open the advanced options and paste this as the **cloud-init script**, with 20 capital letters and digits of your own as the key:

   ```bash
   #!/bin/bash
   export SETUP_KEY=YOUR20LETTERSANDNUMB
   curl -fsSL https://raw.githubusercontent.com/macr0nnie/lifeos/milestone-0-foundations/infra/server-setup.sh | bash
   ```

4. In the instance's network (its subnet's security list), add two ingress rules: source `0.0.0.0/0`, TCP, destination ports `80` and `443`.
5. After about 15 minutes, open `https://<IP address with dashes>.sslip.io/login#key=<your key>`, for example `https://203-0-113-7.sslip.io/login#key=…`, and make
   your account. Yours is the owner's; the key stops working then.
6. In LifeOS: account menu → **People** → make an invite link for each friend.

If the page doesn't open, `sudo cat /var/log/cloud-init-output.log` on the server says how far the setup got. Running `server-setup.sh` again is safe.

## Good to know

- New public installations opt into `DEPLOYMENT_MODE=hosted`: a secure HTTPS origin and setup key are required, and machine-local vault/project path access is disabled. Existing private installations remain self-hosted by default. Existing public installations must explicitly set the hosted mode when deploying this version, after verifying no local paths/private connector credentials are configured. Follow [the hosted foundation plan](specs/hosted-foundation.md) before enabling managed connections or inviting more users.

- **Address.** The free sslip.io name is fine for a trial. Passkeys only work at the address they were made for, so move to a name of your own (set `SITE_ADDRESS`)
  before many people join. Everyone then signs in with their password once and makes a new passkey.
- **Updates.** Every night the server installs the newest version of the `release` branch, after a backup. Ubuntu's security updates also install themselves. To stop the
  LifeOS ones, delete `/etc/cron.d/lifeos`.
- **Backups** are made every day on the server. Oracle can take back a free server that is mostly idle, and its free limits have changed before, so keep a
  copy elsewhere before anyone relies on it (next part).
- **Signing in with Google** needs `https://<address>/api/v1/connections/google/callback` as an extra redirect address in your Google project.
- **Request limits** count each visitor apart (`TRUST_PROXY=1`, behind Caddy).
- **You could read what others save**, because you run the database. The join page tells them so.
- **Keep it free of charge** while films come from TMDB: its free key is for non-commercial use.

## Backups on your laptop

The server can encrypt its backups, and the LifeOS on your laptop brings them in every hour it runs, up to two weeks back. The server never has the key that opens
them, and the laptop only downloads. Your account menu on the laptop shows the newest one, and every page there warns when it is 3 days old.

1. Make a key with `age-keygen -o public-backup-key.txt` and keep that file in a password manager. Without it the backups can't be opened.
2. Add two lines to the script of step 3 above: the public key it printed, and a token of 40 or more small letters and digits.

   ```bash
   export BACKUP_AGE_RECIPIENT=age1…
   export BACKUP_TOKEN=…
   ```
3. On the laptop, set `BACKUP_FETCH_URL=https://<server address>/backups/<token>` in `infra/.env` and run `docker compose -f infra/docker-compose.yml up -d --build`.

They land in `infra/data/backups/other`; 30 days are kept. To open them on a new server, copy a day's two files to its `infra/data/backups` and follow
[Restoring from a backup](SECURITY.md#restoring-from-a-backup) with this key.

On a server that already runs, put `BACKUP_AGE_RECIPIENT`, `BACKUP_TOKEN` and `BACKUP_SHARE_DIR=./data/backups` in `/opt/lifeos/infra/.env` instead of step 2.
