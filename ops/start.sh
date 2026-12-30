#!/bin/sh
# Build from this checkout; no registry write or local SQLite migration.
set -eu
cd "$(dirname "$0")/.."
docker compose version >/dev/null
export UWORK_IMAGE="${UWORK_IMAGE:-uwork4:1.3.0-local}"
docker compose config -q
docker build --build-arg DEBIAN_MIRROR="${DEBIAN_MIRROR:-https://deb.debian.org}" -t "$UWORK_IMAGE" .
docker compose up -d --wait --wait-timeout 180
docker compose ps
echo 'Login: docker compose exec workbench cat /data/admin-password'
echo 'Gitea (uwork): docker compose exec gitea cat /var/lib/gitea/initial-password'
