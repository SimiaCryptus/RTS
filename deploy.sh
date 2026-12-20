#!/usr/bin/env bash
set -euo pipefail

export AWS_PAGER=""
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

SKIP_BUILD=0
PASS_ARGS=()

for arg in "$@"; do
  case "$arg" in
    --no-recurse) ;; # leaf repo; accepted for uniform invocation
    --skip-build) SKIP_BUILD=1; PASS_ARGS+=("$arg") ;;
    -h|--help)
      echo "Usage: ./deploy.sh [--no-recurse] [--dry-run] [--skip-build]"
      exit 0
      ;;
    *) PASS_ARGS+=("$arg") ;;
  esac
done

./fixup.sh --no-recurse

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  npm run build
  PASS_ARGS+=(--skip-build)
fi

exec node scripts/deploy.mjs "${PASS_ARGS[@]}"
