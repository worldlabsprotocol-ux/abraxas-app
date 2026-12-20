#!/usr/bin/env bash
# Validate migration-159-launchpad-harness-persistence-supplement.sql on a disposable Postgres
# matching observed schema (partners + partner_launchpad_applications only).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
PG_PORT="${PG_PORT:-55432}"
BASE=""
DATA_DIR=""

cleanup() {
  if [[ -n "$DATA_DIR" && -d "$DATA_DIR" ]]; then
    "$PG_BIN/pg_ctl" -D "$DATA_DIR" stop -m fast >/dev/null 2>&1 || :
    rm -rf "${BASE}" 2>/dev/null || :
  fi
}
trap cleanup EXIT

BASE="$(mktemp -d)"
DATA_DIR="$BASE/data"
SOCKET_DIR="$BASE/sock"
mkdir -p "$DATA_DIR" "$SOCKET_DIR"
export PGHOST="$SOCKET_DIR" PGPORT="$PG_PORT" PGUSER=postgres PGDATABASE=abraxas_validate

echo "Starting disposable Postgres (ephemeral cluster) on port ${PG_PORT}..."
"$PG_BIN/initdb" -D "$DATA_DIR" -U postgres -A trust --no-locale -E UTF8 >/dev/null
"$PG_BIN/pg_ctl" -D "$DATA_DIR" -l "$BASE/log" -o "-p $PGPORT -k $SOCKET_DIR" start
sleep 2
psql -d postgres -v ON_ERROR_STOP=1 -c "create database abraxas_validate;"

run_psql() {
  psql -v ON_ERROR_STOP=1 "$@"
}

echo "Applying observed-schema baseline fixture..."
run_psql -f "$ROOT/scripts/operations/fixtures/disposable-db-launchpad-harness-prereq-baseline.sql"

echo "Applying operator supplement..."
run_psql -f "$ROOT/scripts/operations/migration-159-launchpad-harness-persistence-supplement.sql"

echo "Running read-only verification queries..."
VERIFY_OUT="$(mktemp)"
run_psql -f "$ROOT/scripts/operations/verify-migration-159-launchpad-harness-persistence.sql" -o "$VERIFY_OUT"

for probe in \
  partner_launchpad_verification_requests_table \
  partner_launchpad_harness_receipts_table \
  partner_launchpad_usage_events_table \
  harness_fk_to_launchpad_verification_requests \
  usage_events_fk_to_launchpad_applications \
  verification_requests_idempotency_unique
do
  grep -q "$probe" "$VERIFY_OUT" || { echo "missing probe $probe"; cat "$VERIFY_OUT"; exit 1; }
done

echo "Smoke insert (mirrors verificationExecution harness path, rolled back)..."
run_psql -f "$ROOT/scripts/operations/fixtures/smoke-harness-persistence-insert.sql"

cat "$VERIFY_OUT"
rm -f "$VERIFY_OUT"
echo "VALIDATE PASS: supplement applies cleanly on disposable observed-schema database."