#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
name="${1:-}"
if [[ ! "$name" =~ ^backups/lupin-[a-zA-Z0-9-]+\.sqlite$ ]] || [[ "${2:-}" != --confirmar ]];then
 echo "Uso: bash ops/restaurar.sh backups/lupin-ARCHIVO.sqlite --confirmar";exit 2
fi
[[ ! -L backups && -f "$name" && -s "$name" && ! -L "$name" && -f "$name.sha256" && ! -L "$name.sha256" ]] || exit 2
checksum=$(cut -d " " -f 1 <"$name.sha256")
[[ "$checksum" =~ ^[0-9a-f]{64}$ ]] || exit 2
printf "%s  %s\n" "$checksum" "$name" | sha256sum --check --strict -
# Validate a separate copy before stopping the app and repeat the checks before writing.
restore='
  umask 077
  tmp=$(mktemp /var/lib/lupin/recovery.XXXXXXXX)
  trap "rm -f $tmp" EXIT
  cat >"$tmp"
  test "$(sha256sum "$tmp" | cut -d" " -f1)" = "$2"
  test "$(sqlite3 -bail -readonly "$tmp" "$1")" = ok || { echo "No es una copia válida de LUPIN sin sesiones." >&2; exit 1; }
  if test "$3" = restore; then
    db=/var/lib/lupin/piloto.sqlite
    sqlite3 -bail "$db" ".timeout 10000" ".restore $tmp"
    test "$(sqlite3 -bail "$db" "$1")" = ok
  fi
'
sql=$(<ops/validar.sql)
docker compose exec -T app sh -ec "$restore" sh "$sql" "$checksum" verify <"$name"
trap 'docker compose start app >/dev/null || echo "Revisa el estado de LUPIN." >&2' EXIT
docker compose stop app
bash ops/backup.sh previa
docker compose run --rm -T --no-deps app sh -ec "$restore" sh "$sql" "$checksum" restore <"$name"
docker compose up -d --wait --wait-timeout 180
trap - EXIT
echo "Recuperación completada. Revisa los permisos y genera nuevos códigos para la app."
