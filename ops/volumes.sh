#!/bin/sh
# Offline transfer of the six bundled volumes. Restore into a fresh project only.
set -eu
umask 077
cd "$(dirname "$0")/.."
project="${COMPOSE_PROJECT_NAME:-uwork4-stack}"
case "$project" in ''|*[!a-z0-9_-]*) exit 2;; esac
image="${UWORK_IMAGE:-docker.io/uworktech/uwork4:1.3.0}"
volumes="workspace mysql-init mysql-data git-data git-config binding"
case "${1:-}" in
 backup)
  test ! -t 1 || { echo 'Redirect stdout to a private archive' >&2; exit 2; }
  for v in $volumes; do docker volume inspect "${project}_$v" >/dev/null; done
  docker compose -p "$project" stop >&2
  mode=ro ;;
 restore)
  test ! -t 0 || { echo 'Pipe in a trusted, verified archive' >&2; exit 2; }
  existing=$(docker volume ls -q)
  for v in $volumes; do
    if echo "$existing" | grep -Fxq -- "${project}_$v"; then echo 'Refusing to overwrite existing volumes' >&2; exit 1; fi
  done
  docker compose -p "$project" create >&2
  mode=rw ;;
 *) echo 'Usage: sh ops/volumes.sh backup > ARCHIVE or restore < ARCHIVE' >&2; exit 2 ;;
esac
set --
for v in $volumes; do set -- "$@" -v "${project}_$v:/volumes/$v:$mode"; done
if [ "$mode" = ro ]; then
 docker run --rm --network none --user 0 "$@" --entrypoint tar "$image" -C /volumes -czf - .
else
 docker run --rm -i --network none --user 0 "$@" --entrypoint tar "$image" -C /volumes -xzpf -
fi
echo 'Finished offline. Start with docker compose up -d --wait.' >&2
