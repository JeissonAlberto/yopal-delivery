#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
domain=${1:-}
if [[ ${#domain} -gt 253 || ! "$domain" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ || "$domain" == pedidos.tudominio.co ]];then
  echo "Escribe tu dominio real en minúscula, sin https://, rutas ni puertos."; exit 2
fi
for tool in docker openssl curl git python3; do
  command -v "$tool" >/dev/null || { echo "Falta $tool en el VPS.";exit 2; }
done
source ops/revision.sh
lupin_clean_tree || { echo "Hay cambios locales en el código. No se inició la instalación."; exit 2; }
revision=$(git rev-parse HEAD)
lupin_revision_checked "$revision"
[[ ! -L backups && ! -L backups/.revision-instalada ]] || { echo "Revisa la carpeta de copias."; exit 3; }
docker compose version >/dev/null || { echo "Necesitas Docker Compose v2 con soporte para --wait.";exit 2; }
docker info >/dev/null || { echo "Comprueba Docker y los permisos del usuario de la terminal.";exit 2; }
unset LUPIN_DOMAIN LUPIN_ADMIN_KEY
[[ ! -L .env ]] || { echo "Revisa el enlace .env."; exit 3; }
if [[ ! -e .env ]];then
  key=$(openssl rand -hex 32)
  [[ "$key" =~ ^[a-f0-9]{64}$ ]] || exit 3
  (set -C;printf "LUPIN_DOMAIN=%s\nLUPIN_ADMIN_KEY=%s\n" "$domain" "$key" >.env)
  unset key
fi
[[ -f .env ]] || exit 3
chmod 600 .env
[[ "$(sed -n 's/^LUPIN_DOMAIN=//p' .env)" == "$domain" ]] || { echo "El dominio es diferente al configurado. Revisa .env."; exit 3; }
[[ "$(sed -n 's/^LUPIN_ADMIN_KEY=//p' .env)" =~ ^[a-f0-9]{64}$ ]] || { echo "Revisa la clave en .env.";exit 3; }
docker compose --env-file .env config -q
running=$(docker compose ps --status running -q app)
previous=$(docker volume ls --filter label=com.docker.compose.project=lupin --filter label=com.docker.compose.volume=pedidos -q)
if [[ -n "$running" ]];then
  bash ops/backup.sh
elif [[ -n "$previous" ]];then
  # Start the previously installed image before attempting a migration.
  existing=$(docker compose ps --all -q app)
  if [[ -n "$existing" ]]; then
    docker compose start app
    docker compose exec -T app sh -ec 'for i in $(seq 1 30); do curl -fsS http://127.0.0.1:8080/salud >/dev/null 2>&1 && exit 0; sleep 1; done; exit 1'
    bash ops/backup.sh
  else
    bash ops/backup.sh previa
  fi
fi
docker compose --env-file .env up --build --wait --wait-timeout 240 -d
docker compose ps
echo "Panel del piloto en https://$domain/"
if ! curl -fsS --retry 5 --retry-delay 3 --retry-all-errors --max-time 8 "https://$domain/salud" >/dev/null;then
  echo "HTTPS aún no responde. Revisa DNS, los puertos 80 y 443 y los registros con bash lupin.sh registros."
  exit 4
fi
mkdir -p backups
marker=$(mktemp backups/.revision.XXXXXX)
printf '%s\n' "$revision" >"$marker"
mv -f -- "$marker" backups/.revision-instalada
echo "HTTPS verificado. Para consultar la clave en privado usa bash lupin.sh clave"
echo "Vuelve a esta carpeta y escribe bash lupin.sh para abrir el menú."
echo "Para Android, usa una APK de esta revisión compilada con el dominio $domain."
