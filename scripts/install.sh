#!/usr/bin/env bash
# Install the D4H server routes into a CloudTAK checkout.
#
# Usage:
#   ./scripts/install.sh [/path/to/CloudTAK]
#
# Defaults CLOUDTAK_ROOT to ~/CloudTAK when unset / not passed.
# Copies server/*.ts → $CLOUDTAK/api/stateless/routes/ and nothing else. The web
# plugin is uploaded to CloudTAK as a bundle.
#
# After install, rebuild/restart the API image so schema.load picks up the new routes.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CLOUDTAK_ROOT="${1:-${CLOUDTAK_ROOT:-$HOME/CloudTAK}}"

ROUTES_DIR="$CLOUDTAK_ROOT/api/stateless/routes"

if [[ ! -d "$CLOUDTAK_ROOT/api" ]]; then
  echo "error: CloudTAK not found at $CLOUDTAK_ROOT (pass path as arg or set CLOUDTAK_ROOT)" >&2
  exit 1
fi

if [[ ! -d "$ROUTES_DIR" ]]; then
  echo "error: expected routes dir missing: $ROUTES_DIR" >&2
  echo "       (this install targets CloudTAK builds that load api/stateless/routes/)" >&2
  exit 1
fi

for f in plugin-d4h.ts d4h-sync.ts; do
  src="$PLUGIN_ROOT/server/$f"
  dst="$ROUTES_DIR/$f"
  if [[ ! -f "$src" ]]; then
    echo "error: missing $src" >&2
    exit 1
  fi
  cp "$src" "$dst"
  echo "ok - copied $f → $dst"
done

# A compiled-in copy of the web plugin would load alongside the uploaded bundle.
for dir in "$CLOUDTAK_ROOT/app/plugins/d4h" "$CLOUDTAK_ROOT/api/web/plugins/d4h"; do
  if [[ -e "$dir" || -L "$dir" ]]; then
    echo "warn - $dir exists: remove it if you use the uploaded bundle, or D4H loads twice"
  fi
done

cat <<EOF

Install complete.

Next steps:
  1. Rebuild and restart the CloudTAK API so the routes are loaded.
  2. As a system admin, open D4H → settings → Server sync, enter the context and
     D4H token, set default TAK groups and interval, then Save.
  3. Click Sync now once, or wait for the periodic timer.

Note: the in-process periodic timer assumes a single API replica.
      For multi-replica deploys, hit POST /api/d4h/sync from external cron instead.
EOF
