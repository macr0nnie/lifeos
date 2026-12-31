#!/bin/bash
# Turns a new, empty Ubuntu server into a public LifeOS. docs/public-server.md has the steps; run it as root. Safe to run again.
# SETUP_KEY: 20 letters and digits that let you, and nobody else, make the first account.
# BACKUP_AGE_RECIPIENT and BACKUP_TOKEN: optional. Encrypts the backups, and lets your other LifeOS bring them in with the token (docs/public-server.md).
# SITE_ADDRESS: your own web address. Without one it uses a free sslip.io name made from the server's IP address.
set -euo pipefail
DIR=/opt/lifeos
REPO=https://github.com/macr0nnie/lifeos.git
MAIN=release

# In a function, so bash has read all of it before anything runs.
main() {
  [ -e "$DIR/infra/.env" ] || [[ "${SETUP_KEY:-}" =~ ^[A-Z0-9]{20}$ ]] || { echo "Set SETUP_KEY to 20 capital letters and digits first." >&2; exit 1; }
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -yq git curl cron docker.io docker-buildx docker-compose-v2 unattended-upgrades

  # Oracle's Ubuntu refuses everything but SSH until told otherwise.
  if [ -f /etc/iptables/rules.v4 ]; then
    iptables -I INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT
    sed -i '0,/^-A INPUT/s//-A INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT\n&/' /etc/iptables/rules.v4
  fi

  [ -d "$DIR" ] || git clone -q --branch "$MAIN" "$REPO" "$DIR"
  cd "$DIR"
  [ -e infra/.env ] || settings
  docker compose -f infra/docker-compose.yml up -d --build

  # Every night, if there is a newer version. update.sh makes a backup first and leaves the old version running when a build fails.
  cat > /etc/cron.d/lifeos <<EOF
PATH=/usr/sbin:/usr/bin:/sbin:/bin
17 4 * * * root cd $DIR && git fetch -q origin $MAIN && [ "\$(git rev-parse HEAD)" = "\$(git rev-parse FETCH_HEAD)" ] || bash $DIR/infra/update.sh >> /var/log/lifeos-update.log 2>&1
EOF
  . infra/.env
  echo "LifeOS is starting at $WEB_ORIGIN. Make your account at $WEB_ORIGIN/login#key=$SETUP_KEY"
}

settings() {
  if [ -z "${SITE_ADDRESS:-}" ]; then
    ip=$(curl -4fsS --retry 10 --retry-all-errors https://checkip.amazonaws.com)
    SITE_ADDRESS="${ip//./-}.sslip.io"
  fi
  mkdir -p infra/data/uploads infra/data/secrets
  chown -R 1000:1000 infra/data/uploads infra/data/secrets
  # Moved into place when complete, so a run that failed can be repeated.
  (umask 077; cat > infra/.env.new) <<EOF
POSTGRES_USER=lifeos
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=lifeos
SITE_ADDRESS=$SITE_ADDRESS
WEB_ORIGIN=https://$SITE_ADDRESS
RP_ID=$SITE_ADDRESS
RP_NAME=LifeOS
SETUP_KEY=$SETUP_KEY
BACKUP_AGE_RECIPIENT=${BACKUP_AGE_RECIPIENT:-}
COMPOSE_PROFILES=public
DEPLOYMENT_MODE=hosted
MANAGED_CONNECTIONS=on
HOSTED_GOOGLE_HEALTH_VERIFIED=off
TRUST_PROXY=1
EOF
  # Shared only when encrypted.
  if [ -n "${BACKUP_AGE_RECIPIENT:-}" ] && [[ "${BACKUP_TOKEN:-}" =~ ^[a-z0-9]{40,}$ ]]; then
    printf 'BACKUP_TOKEN=%s\nBACKUP_SHARE_DIR=./data/backups\n' "$BACKUP_TOKEN" >> infra/.env.new
  fi
  mv infra/.env.new infra/.env
}
main
