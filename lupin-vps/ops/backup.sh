#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p backups
backup=backups/lupin-$(date -u +%Y%m%dT%H%M%S)-$$.sqlite
docker compose exec -T app sh -ec '
  copy="/tmp/backup-$$.sqlite"
  trap "rm -f $copy" EXIT
  sqlite3 /var/lib/lupin/piloto.sqlite ".timeout 10000" ".backup $copy"
  sqlite3 "$copy" "PRAGMA journal_mode=DELETE; DELETE FROM sessions;" >/dev/null
  test -z "$(sqlite3 "$copy" "PRAGMA foreign_key_check;")"
  test "$(sqlite3 "$copy" "PRAGMA integrity_check;")" = ok
  cat "$copy"
' > "$backup.part"
test -s "$backup.part"
mv "$backup.part" "$backup"
sha256sum "$backup" > "$backup.sha256"
echo "Respaldo consistente en $backup"
