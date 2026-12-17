#!/usr/bin/env bash
# Source only from the installed Lupin Expres scripts.
readonly LUPIN_PUBLIC_REPO='https://github.com/JeissonAlberto/yopal-delivery.git'
readonly LUPIN_ACTIONS_API='https://api.github.com/repos/JeissonAlberto/yopal-delivery/actions/workflows'
lupin_revision_shape() { [[ "${1:-}" =~ ^[0-9a-f]{40}$ ]]; }
lupin_clean_tree() {
  git diff --quiet && git diff --cached --quiet
}
lupin_revision_structure() {
  local sha=$1
  lupin_revision_shape "$sha" || return 2
  [[ "$(git show "$sha:lupin-vps/ops/piloto-sin-catalogo-v1" 2>/dev/null)" == 'lupin-expres-unificado-v1' ]] || {
    echo 'La revisión no pertenece al piloto unificado limpio.' >&2; return 3;
  }
  if git cat-file -e "$sha:lupin-vps/data/comercios.json" 2>/dev/null; then
    echo 'La revisión contiene el catálogo importado. No se instalará.' >&2; return 3
  fi
}
lupin_workflow_green() {
  local workflow=$1 sha=$2
  curl -fSs --connect-timeout 8 --max-time 20 \
    -H 'Accept: application/vnd.github+json' \
    "$LUPIN_ACTIONS_API/$workflow/runs?head_sha=$sha&event=push&per_page=10" |
    python3 -c 'import json,sys
sha=sys.argv[1]
runs=[r for r in json.load(sys.stdin).get("workflow_runs",[]) if r.get("head_sha")==sha and r.get("event")=="push"]
raise SystemExit(0 if runs and runs[0].get("conclusion")=="success" else 1)' "$sha"
}
lupin_revision_checked() {
  local sha=$1 workflow
  lupin_revision_structure "$sha" || return
  for workflow in build-native-apks.yml piloto-windows.yml vps.yml instalador-piloto.yml; do
    if ! lupin_workflow_green "$workflow" "$sha"; then
      echo "Sin prueba aprobada en GitHub para $workflow en $sha. No se instalará." >&2
      return 4
    fi
  done
}
