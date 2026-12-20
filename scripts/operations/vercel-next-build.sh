#!/usr/bin/env bash
# Vercel preview: drop restored .next output before compile (avoids cross-branch cache OOM).
set -euo pipefail
if [[ "${VERCEL_ENV:-}" == "preview" ]]; then
  rm -rf .next
fi
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=6144}"
export ABRAXAS_SKIP_IN_BUILD_VALIDATION=1
exec npx next build --no-lint