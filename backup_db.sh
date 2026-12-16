#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
dest="${1:-backups/lupin-$(date -u +%Y%m%dT%H%M%SZ).sqlite}"
exec node scripts/backup-sqlite.js "$dest"
