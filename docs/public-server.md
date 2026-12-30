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

- **Address.** The free sslip.io name is fine for a trial. Passkeys only work at the address they were made for, so move to a name of your own (set `SITE_ADDRESS`)
  before many people join. Everyone then signs in with their password once and makes a new passkey.
- **Updates.** Every night the server installs the newest version of the `release` branch, after a backup. Ubuntu's security updates also install themselves. To stop the
  LifeOS ones, delete `/etc/cron.d/lifeos`.
- **Backups** are made every day, but only on the same server. Copy them elsewhere before anyone relies on it: Oracle can take back a free server that is mostly idle,
  and its free limits have changed before.
- **Signing in with Google** needs `https://<address>/api/v1/connections/google/callback` as an extra redirect address in your Google project.
- **Request limits** count each visitor apart (`TRUST_PROXY=1`, behind Caddy).
- **You could read what others save**, because you run the database. The join page tells them so.
- **Keep it free of charge** while films come from TMDB: its free key is for non-commercial use.
