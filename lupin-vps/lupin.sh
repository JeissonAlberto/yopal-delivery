#!/usr/bin/env bash
# Interactive operator menu. No secrets in status, process arguments or cron.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
unset LUPIN_DOMAIN LUPIN_ADMIN_KEY
error() { echo "$*" >&2; exit 2; }
source ops/revision.sh
[[ ! -L .env && ! -L backups ]] || error "Revisa los enlaces de configuración o copias."
domain=''
if [[ -f .env ]]; then domain=$(sed -n 's/^LUPIN_DOMAIN=//p' .env); fi
action=${1:-}
if [[ -z "$action" ]]; then
  if [[ ! -f .env ]]; then
    echo "Lupin Expres  |  Primera instalación en VPS"
    echo "Necesitas el dominio apuntando al VPS y los puertos 80 y 443 disponibles."
    action=instalar
  else
    cat <<'MENU'
Lupin Expres  |  Administración del VPS
  1   Revisar estado y conexión de Android
  2   Guardar copia ahora
  3   Instalar una revisión aprobada
  4   Recuperar una copia
  5   Iniciar o reintentar instalación
  6   Programar copia diaria
  7   Ver clave de administrador en privado
  8   Ver registros recientes
  9   Desactivar la copia diaria
  0   Salir
MENU
    read -rp "Elige una opción: " action || exit 0
  fi
fi
if [[ "$action" != instalar && "$action" != 5 && "$action" != 0 && -z "$domain" ]]; then
  error "Primero instala el piloto con bash lupin.sh"
fi
case "$action" in
  0) exit 0 ;;
  1|estado)
    docker compose ps
    echo "Panel en https://$domain/"
    if [[ -d backups ]];then
      find backups -maxdepth 1 -type f -name 'lupin-*.sqlite' -printf '%TY-%Tm-%Td %TH:%TM %f\n' | sort -r | head -3
    fi
    if command -v crontab >/dev/null && crontab -l 2>/dev/null | grep -Fq " # LUPIN-DIARIA $PWD";then
      echo "Copia programada a las 02:15 del servidor. Revisa backups/ultimo.log"
    else echo "No hay copia diaria programada desde este menú.";fi
    curl --max-time 10 -fsS "https://$domain/salud" >/dev/null || error "HTTPS no responde. Revisa DNS y los registros con la opción 8."
    echo "HTTPS disponible."
    echo "Código en disco: $(git rev-parse HEAD 2>/dev/null || echo no-disponible)"
    if [[ -f backups/.revision-instalada && ! -L backups/.revision-instalada ]]; then
      installed=$(<backups/.revision-instalada)
      if lupin_revision_shape "$installed"; then echo "Última revisión con HTTPS comprobado: $installed"; fi
    fi
    echo "La APK debe llevar este dominio HTTPS configurado al compilar."
    exit 0 ;;
  7|clave)
    [[ -t 1 && -t 0 ]] || error "Usa una terminal privada e interactiva."
    read -rp "La clave se mostrará en pantalla. Escribe VER para continuar: " reply
    if [[ "$reply" == VER ]];then sed -n 's/^LUPIN_ADMIN_KEY=//p' .env;fi
    exit 0 ;;
  8|registros) exec docker compose logs --tail 60 app proxy ;;
esac
command -v flock >/dev/null || error "Instala util-linux para coordinar las operaciones."
mkdir -p backups
chmod 700 backups
exec 9>backups/.operacion.lock
flock -n 9 || error "Ya hay una operación en curso. Intenta otra vez al terminar."
case "$action" in
  instalar|5)
    if [[ -z "$domain" ]];then
      domain=${2:-}
      if [[ -z "$domain" ]]; then read -rp "Subdominio sin https:// (Enter para salir): " domain; fi
      [[ -n "$domain" ]] || exit 0
    fi
    bash ops/instalar.sh "${domain,,}" ;;
  2|copia) bash ops/backup.sh ;;
  auto) bash ops/backup.sh auto ;;
  3|actualizar)
    for tool in git curl python3; do command -v "$tool" >/dev/null || error "Falta $tool."; done
    [[ -t 0 && -t 1 ]] || error "Usa una terminal interactiva para revisar y confirmar."
    lupin_clean_tree || error "Hay cambios locales en el código. No se tocó la instalación."
    current=$(git rev-parse HEAD)
    revision=${2:-}
    if [[ -z "$revision" ]]; then read -rp "Pega el SHA completo de la revisión aprobada (Enter cancela): " revision || exit 0; fi
    [[ -n "$revision" ]] || exit 0
    lupin_revision_shape "$revision" || error "Se requiere el SHA completo de 40 caracteres, no una rama."
    if [[ "$revision" == "$current" ]]; then
      echo "Esa revisión ya está en disco. Si la instalación no terminó, usa la opción 5."
      exit 0
    fi
    git fetch --no-tags -- "$LUPIN_PUBLIC_REPO" "$revision"
    [[ "$(git rev-parse FETCH_HEAD)" == "$revision" ]] || error "Git no devolvió la revisión exacta."
    git merge-base --is-ancestor "$current" "$revision" || error "No es una actualización directa de la revisión instalada."
    lupin_revision_checked "$revision"
    echo "Revisión actual: $current"
    git show -s --format='Revisión nueva: %H%nCambio: %s' "$revision"
    read -rp "Escribe ACTUALIZAR para confirmar: " answer || exit 0
    if [[ "$answer" != ACTUALIZAR ]]; then echo "Cancelado."; exit 0; fi
    if [[ -n "$(docker compose ps --status running -q app)" ]]; then bash ops/backup.sh; fi
    git switch --detach "$revision"
    if ! bash ops/instalar.sh "$domain"; then
      echo "No se verificó la nueva instalación. Revisión anterior: $current. Conserva las copias; no se restauró la base automáticamente." >&2
      exit 5
    fi ;;
  4|restaurar)
    shopt -s nullglob
    files=()
    for file in backups/lupin-*.sqlite;do
      [[ -s "$file" && -f "$file.sha256" && ! -L "$file" && ! -L "$file.sha256" ]] || continue
      files+=("$file")
      printf '%d   %s\n' "${#files[@]}" "${file#backups/}"
    done
    (( ${#files[@]} )) || error "No hay copias con comprobante .sha256 en backups/."
    read -rp "Número de copia (Enter para cancelar): " pick
    [[ -n "$pick" ]] || exit 0
    [[ "$pick" =~ ^[1-9][0-9]{0,5}$ ]] && ((pick<=${#files[@]})) || error "Opción no válida."
    chosen=${files[pick-1]}
    echo "Se interrumpirá el servicio, se guardará una copia previa y se reemplazarán los datos con $chosen."
    read -rp "Escribe RESTAURAR para continuar: " answer
    if [[ "$answer" == RESTAURAR ]];then bash ops/restaurar.sh "$chosen" --confirmar;else echo "Cancelado.";fi ;;
  6|programar|9|desprogramar)
    command -v crontab >/dev/null || error "Falta cron. Instala y activa cron o usa la opción 2."
    [[ "$PWD" =~ ^/[A-Za-z0-9_/.-]+$ ]] || error "Para programar usa una carpeta sin espacios ni símbolos."
    tmp=$(mktemp -d)
    trap 'rm -rf -- "$tmp"' EXIT
    if ! LC_ALL=C crontab -l >"$tmp/prev" 2>"$tmp/err";then
      grep -qi '^no crontab for ' "$tmp/err" || error "No pude leer el horario. Se conservó sin cambios."
      : >"$tmp/prev"
    fi
    marker=" # LUPIN-DIARIA $PWD"
    awk -v end="$marker" 'length($0)<length(end) || substr($0,length($0)-length(end)+1)!=end' "$tmp/prev" >"$tmp/next"
    if [[ "$action" == 6 || "$action" == programar ]];then
      bash ops/backup.sh auto
      echo "15 2 * * * umask 077 && cd $PWD && PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin /bin/bash lupin.sh auto >backups/ultimo.log 2>&1$marker" >>"$tmp/next"
      crontab "$tmp/next"
      echo "Copia inicial verificada. Horario guardado para las 02:15 del servidor. Revisa que cron esté activo."
    else
      crontab "$tmp/next"
      echo "Horario de esta instalación retirado. Se conservan las copias existentes."
    fi ;;
  *) error "Opción desconocida. Abre el menú con bash lupin.sh" ;;
esac
