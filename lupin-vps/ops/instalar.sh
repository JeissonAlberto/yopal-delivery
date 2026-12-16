#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
domain="${1:-}"
if [[ ! "$domain" =~ ^([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,63}$ ]];then
  echo "Uso: bash ops/instalar.sh pedidos.tudominio.co"; exit 2
fi
command -v docker >/dev/null || { echo "Instala Docker Engine y Docker Compose v2 en tu VPS.";exit 2; }
command -v openssl >/dev/null
docker compose version >/dev/null
docker info >/dev/null
if [[ ! -e .env ]];then
 (set -C;printf "LUPIN_DOMAIN=%s\nLUPIN_ADMIN_KEY=%s\n" "$domain" "$(openssl rand -hex 32)" > .env)
fi
chmod 600 .env
grep -Fxq "LUPIN_DOMAIN=$domain" .env || { echo "El dominio es diferente al configurado en .env. Revisa el archivo."; exit 3; }
grep -Eq '^LUPIN_ADMIN_KEY=[a-f0-9]{64}$' .env || { echo "Revisa la clave en .env.";exit 3; }
docker compose --env-file .env config -q
if test -n "$(docker compose ps --status running -q app)";then bash ops/backup.sh;fi
docker compose --env-file .env up --build --wait --wait-timeout 240 -d
docker compose ps
echo "Panel del piloto en https://$domain/"
echo "Obtén la clave inicial en la terminal privada con el comando"
echo "sed -n 's/^LUPIN_ADMIN_KEY=//p' .env"
if command -v curl >/dev/null;then
 if ! curl -fsS --retry 5 --retry-delay 3 --retry-all-errors --max-time 8 "https://$domain/salud" >/dev/null;then
  echo "El contenedor inició. HTTPS aún no responde. Revisa DNS, los puertos 80 y 443 y docker compose logs proxy."
  exit 4
 fi
 echo "HTTPS verificado."
fi
