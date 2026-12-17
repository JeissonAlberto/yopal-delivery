#!/usr/bin/env bash
# Source only from the installed Lupin Expres scripts.
readonly LUPIN_PUBLIC_REPO='https://github.com/JeissonAlberto/yopal-delivery.git'
readonly LUPIN_ACTIONS_API='https://api.github.com/repos/JeissonAlberto/yopal-delivery/actions/runs'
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
lupin_revision_checked() {
  local sha=$1
  lupin_revision_structure "$sha" || return
  # One request, exact SHA, and latest push result for each required workflow path.
  if ! curl -fSsL --proto '=https' --proto-redir '=https' --connect-timeout 8 --max-time 20 \
      -H 'Accept: application/vnd.github+json' \
      "$LUPIN_ACTIONS_API?head_sha=$sha&event=push&per_page=30" |
      python3 -c 'import json,sys
paths = {".github/workflows/" + name for name in (
    "build-native-apks.yml", "piloto-windows.yml", "vps.yml", "instalador-piloto.yml")}
latest = {}
for run in json.load(sys.stdin).get("workflow_runs", []):
    path = run.get("path", "").split("@", 1)[0]
    if run.get("head_sha") == sys.argv[1] and run.get("event") == "push" and path in paths:
        latest.setdefault(path, run.get("conclusion"))
pending = sorted(path.rsplit("/", 1)[-1] for path in paths if latest.get(path) != "success")
if pending:
    print("Sin prueba aprobada: " + ", ".join(pending), file=sys.stderr)
raise SystemExit(bool(pending))' "$sha"; then
    echo "No se aprobó la revisión $sha. No se instalará." >&2
    return 4
  fi
}
