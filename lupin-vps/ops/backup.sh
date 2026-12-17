#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
[[ ! -L backups ]] || exit 2
mkdir -p backups
chmod 700 backups
run=(exec -T app)
prefix=lupin
case "${1:-}" in
  auto) prefix=lupin-auto ;;
  previa) prefix=lupin-previa; run=(run --rm -T --no-deps app) ;;
  '') ;;
  *) exit 2 ;;
esac
backup="backups/$prefix-$(date -u +%Y%m%dT%H%M%S)-$$.sqlite"
trap 'rm -f -- "$backup.part" "$backup.sha256.part"' EXIT
docker compose "${run[@]}" sh -ec '
  umask 077
  source=/var/lib/lupin/piloto.sqlite
  test -s "$source" || { echo "No se encontró la base del piloto." >&2; exit 1; }
  copy=$(mktemp /tmp/lupin.XXXXXXXX)
  trap "rm -f $copy" EXIT
  sqlite3 "$source" ".timeout 10000" ".backup $copy"
  sqlite3 -bail "$copy" "PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; DELETE FROM sessions; VACUUM;" >/dev/null
  test "$(sqlite3 -bail -readonly "$copy" "$1")" = ok
  cat "$copy"
' sh "$(<ops/validar.sql)" >"$backup.part"
test -s "$backup.part"
mv "$backup.part" "$backup"
sha256sum "$backup" >"$backup.sha256.part"
sha256sum --check --strict "$backup.sha256.part" >/dev/null
mv "$backup.sha256.part" "$backup.sha256"
echo "Copia verificada en $backup"
if [[ "$prefix" == lupin-auto ]]; then
  # Only rotate valid automatic pairs. Manual and pre-recovery copies are never pruned.
  export LC_ALL=C
  shopt -s nullglob
  files=(backups/lupin-auto-*.sqlite)
  count=0
  for ((i=${#files[@]}-1;i>=0;i--)); do
    f=${files[i]}
    [[ "$f" =~ ^backups/lupin-auto-[0-9]{8}T[0-9]{6}-[0-9]+\.sqlite$ && -s "$f.sha256" && -f "$f" && ! -L "$f" && ! -L "$f.sha256" ]] || continue
    [[ "$(cat "$f.sha256")" == "$(sha256sum "$f")" ]] || continue
    ((++count))
    if (( count > 14 )); then rm -- "$f" "$f.sha256"; fi
  done
fi
