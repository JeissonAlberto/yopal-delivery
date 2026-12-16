#!/usr/bin/env bash
# Solo piloto privado. No cambia UFW, SSH, paquetes del servidor ni proyectos existentes.
set -euo pipefail
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo "Se requiere Docker Engine y Compose v2." >&2; exit 1; }
docker compose version >/dev/null
docker compose -p lupin-piloto -f docker-compose.prod.yml config --quiet
docker compose -p lupin-piloto -f docker-compose.prod.yml up --build --detach --wait --wait-timeout 120
docker compose -p lupin-piloto -f docker-compose.prod.yml ps
echo "LUPIN disponible en http://127.0.0.1:3000/ en el VPS. Usa un túnel SSH para acceder desde tu PC."
