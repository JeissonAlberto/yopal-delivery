#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/lupin-vps"
exec bash lupin.sh instalar "$@"
