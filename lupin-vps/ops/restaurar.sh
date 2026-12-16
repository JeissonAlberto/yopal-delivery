#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
name="${1:-}"
if [[ ! "$name" =~ ^backups/lupin-[a-zA-Z0-9-]+\.sqlite$ ]] || [[ "${2:-}" != --confirmar ]];then
 echo "Uso: bash ops/restaurar.sh backups/lupin-ARCHIVO.sqlite --confirmar";exit 2
fi
sha256sum --check "$name.sha256"
bash ops/backup.sh
docker compose stop app
docker compose run --rm -T --no-deps app sh -ec '
  cat >/var/lib/lupin/recovery.sqlite
  test "$(sqlite3 /var/lib/lupin/recovery.sqlite "PRAGMA integrity_check;")" = ok
  sqlite3 /var/lib/lupin/piloto.sqlite ".restore /var/lib/lupin/recovery.sqlite"
  rm -f /var/lib/lupin/recovery.sqlite
' <"$name"
docker compose up -d --wait
