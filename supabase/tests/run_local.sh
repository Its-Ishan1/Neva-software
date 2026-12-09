#!/usr/bin/env bash
# Runs migrations + tests against a THROWAWAY local Postgres (needs a superuser psql). Not for real Supabase projects.
set -euo pipefail
DB=${1:-bizops_test}; cd "$(dirname "$0")/.."
psql -qc "drop database if exists $DB" -c "create database $DB" postgres
for f in tests/00_supabase_stub.sql migrations/0001_schema.sql migrations/0002_security.sql migrations/0003_owner_only_and_progress.sql migrations/0004_project_payments.sql tests/10_rls_and_integrity.sql; do
  psql -q -v ON_ERROR_STOP=0 -d "$DB" -f "$f" 2>&1 | grep -E "FAIL|f$|passed|failed|ERROR|^ [a-z].*\| (f|t)$|^ +[0-9]+ \| +[0-9]+" || true
done
