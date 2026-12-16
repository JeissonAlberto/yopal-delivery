#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
name="${1:-}"
if [[ ! "$name" =~ ^backups/lupin-[a-zA-Z0-9-]+\.sqlite$ ]] || [[ "${2:-}" != --confirmar ]];then
 echo "Uso: bash ops/restaurar.sh backups/lupin-ARCHIVO.sqlite --confirmar";exit 2
fi
[[ -f "$name" && ! -L "$name" && -f "$name.sha256" && ! -L "$name.sha256" ]] || exit 2
checksum=$(cut -d " " -f 1 <"$name.sha256")
[[ "$checksum" =~ ^[0-9a-f]{64}$ ]] || exit 2
printf "%s  %s\n" "$checksum" "$name" | sha256sum --check --strict -
bash ops/backup.sh
docker compose stop app
docker compose run --rm -T --no-deps app sh -ec '
  umask 077
  trap "rm -f /var/lib/lupin/recovery.sqlite" EXIT
  cat >/var/lib/lupin/recovery.sqlite
  test "$(sqlite3 /var/lib/lupin/recovery.sqlite "PRAGMA integrity_check;")" = ok
  test -z "$(sqlite3 /var/lib/lupin/recovery.sqlite "PRAGMA foreign_key_check;")"
  sqlite3 /var/lib/lupin/recovery.sqlite "PRAGMA journal_mode=DELETE; DELETE FROM sessions;" >/dev/null
  sqlite3 /var/lib/lupin/piloto.sqlite ".restore /var/lib/lupin/recovery.sqlite"
' <"$name"
docker compose up -d --wait
