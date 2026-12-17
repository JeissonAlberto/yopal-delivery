#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
absolute=$PWD
for p in deploy_vps.sh lupin-vps/lupin.sh lupin-vps/ops/{instalar,revision}.sh; do bash -n "$p"; done
if grep -E 'git pull|raw\.githubusercontent\.com' lupin-vps/lupin.sh; then exit 1; fi
source lupin-vps/ops/revision.sh
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cd "$tmp"
git init -q
git config user.email pilot@example.invalid
git config user.name 'Prueba del instalador'
mkdir -p lupin-vps/ops
cp "$absolute/lupin-vps/ops/piloto-sin-catalogo-v1" lupin-vps/ops/
git add .
git commit -qm 'Versión limpia de ensayo'
clean=$(git rev-parse HEAD)
lupin_clean_tree
lupin_revision_structure "$clean"
if lupin_revision_shape main; then exit 1; fi
printf 'cambio\n' >>lupin-vps/ops/piloto-sin-catalogo-v1
if lupin_clean_tree; then exit 1; fi
git restore .
mkdir -p lupin-vps/data
printf '[]\n' >lupin-vps/data/comercios.json
git add .
git commit -qm 'Versión con archivo histórico de ensayo'
test ! "$(git rev-parse HEAD)" = "$clean"
if lupin_revision_structure "$(git rev-parse HEAD)"; then exit 1; fi
curl() {
  if [[ "$*" == *"head_sha=$clean"* ]]; then
    local workflow separator=''
    printf '{"workflow_runs":['
    for workflow in build-native-apks.yml piloto-windows.yml vps.yml instalador-piloto.yml; do
      printf '%s{"head_sha":"%s","event":"push","path":".github/workflows/%s","conclusion":"%s"}' \
        "$separator" "$clean" "$workflow" "${mock_conclusion:-success}"
      separator=,
    done
    printf ']}\n'
  else printf '{"workflow_runs":[]}\n'; fi
}
lupin_revision_checked "$clean"
mock_conclusion=failure
if lupin_revision_checked "$clean"; then exit 1; fi
echo 'OK: revisión exacta, árbol limpio, sin catálogo y pruebas aprobadas requeridas.'
