#!/usr/bin/env bash
set -euo pipefail

# backup_and_migrate.sh
# Usage:
#   ./backup_and_migrate.sh [--db-container NAME] [--db-service NAME] [--backend-container NAME] [--backend-service NAME] [--dev] [--migration-name NAME]
#
# This script creates a timestamped SQL backup of the Postgres database and then runs Prisma migrations.
# It supports three DB invocation modes (in order of preference):
# 1) Run pg_dump locally using DATABASE_URL from backend/.env or env
# 2) Run pg_dump inside a Docker container (--db-container)
# 3) Run pg_dump via docker-compose service (--db-service)
#
# For running migrations it will attempt (in order):
# - run `npx prisma migrate deploy` (or `npx prisma migrate dev` with --dev) locally if `npx` is available
# - otherwise run `npx prisma ...` inside a backend container/service if provided
#
# Examples:
#  ./backup_and_migrate.sh --dev
#  ./backup_and_migrate.sh --db-container my_postgres --backend-service backend --migration-name add-versement

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env"

DB_CONTAINER=""
DB_SERVICE=""
BACKEND_CONTAINER=""
BACKEND_SERVICE=""
DEV=false
MIGRATION_NAME="add-versement-$(date +%Y%m%d%H%M%S)"

# Parse args
while [[ $# -gt 0 ]]; do
  case "$1" in
    --db-container) DB_CONTAINER="$2"; shift 2 ;;
    --db-service) DB_SERVICE="$2"; shift 2 ;;
    --backend-container) BACKEND_CONTAINER="$2"; shift 2 ;;
    --backend-service) BACKEND_SERVICE="$2"; shift 2 ;;
    --dev) DEV=true; shift ;;
    --migration-name) MIGRATION_NAME="$2"; shift 2 ;;
    -h|--help) sed -n '1,120p' "$0"; exit 0 ;;
    *) echo "Unknown arg: $1"; exit 1 ;;
  esac
done

echo "[backup_and_migrate] Working from backend path: $ROOT_DIR"

# Load env vars if available
if [[ -f "$ENV_FILE" ]]; then
  echo "[backup_and_migrate] Loading env from $ENV_FILE"
  # shellcheck disable=SC1090
  set -o allexport
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +o allexport
fi

# Helper: parse DATABASE_URL if present into PG env vars
parse_database_url() {
  # Expect: postgres://user:pass@host:port/dbname
  if [[ -z "${DATABASE_URL:-}" ]]; then
    return 1
  fi
  url="$DATABASE_URL"
  url=${url#postgres://}
  creds_and_host=${url%%@*}
  host_and_path=${url#*@}

  DB_USER=${creds_and_host%%:*}
  DB_PASS=${creds_and_host#*:}
  DB_HOST=${host_and_path%%/*}
  DB_NAME=${host_and_path#*/}
  # host may contain :port
  if [[ "$DB_HOST" == *":"* ]]; then
    DB_PORT=${DB_HOST#*:}
    DB_HOST=${DB_HOST%%:*}
  else
    DB_PORT=5432
  fi

  export PGUSER="$DB_USER"
  export PGPASSWORD="$DB_PASS"
  export PGHOST="$DB_HOST"
  export PGPORT="$DB_PORT"
  export PGDATABASE="$DB_NAME"
  return 0
}

if ! parse_database_url; then
  echo "[backup_and_migrate] DATABASE_URL not set or not parseable. Will try to use PG* env vars or docker options."
fi

BACKUP_DIR="$ROOT_DIR/backups"
mkdir -p "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/backup-$(date +%Y%m%d-%H%M%S).sql"

echo "[backup_and_migrate] Backup file: $BACKUP_FILE"

# Run pg_dump according to available method
if [[ -n "$DB_CONTAINER" ]]; then
  echo "[backup_and_migrate] Running pg_dump inside container $DB_CONTAINER"
  # If DB credentials are in env, pass them; otherwise assume container has access
  if [[ -n "${PGUSER:-}" ]]; then
    docker exec -i "$DB_CONTAINER" sh -c "PGPASSWORD=\"$PGPASSWORD\" pg_dump -U \"$PGUSER\" -d \"${PGDATABASE:-$DB_NAME}\" -F p" > "$BACKUP_FILE"
  else
    docker exec -i "$DB_CONTAINER" pg_dump -F p "${PGDATABASE:-$DB_NAME}" > "$BACKUP_FILE"
  fi
elif [[ -n "$DB_SERVICE" && -f "$ROOT_DIR/../docker-compose.yml" ]]; then
  echo "[backup_and_migrate] Running pg_dump via docker-compose service $DB_SERVICE"
  if command -v docker-compose >/dev/null 2>&1; then
    if [[ -n "${PGUSER:-}" ]]; then
      docker-compose -f "$ROOT_DIR/../docker-compose.yml" exec -T "$DB_SERVICE" sh -c "PGPASSWORD=\"$PGPASSWORD\" pg_dump -U \"$PGUSER\" -d \"${PGDATABASE:-$DB_NAME}\" -F p" > "$BACKUP_FILE"
    else
      docker-compose -f "$ROOT_DIR/../docker-compose.yml" exec -T "$DB_SERVICE" pg_dump -F p "${PGDATABASE:-$DB_NAME}" > "$BACKUP_FILE"
    fi
  else
    echo "docker-compose not found in PATH"; exit 1
  fi
else
  echo "[backup_and_migrate] Running pg_dump locally against $PGHOST:$PGPORT/$PGDATABASE"
  if ! command -v pg_dump >/dev/null 2>&1; then
    echo "pg_dump not found locally. Either install postgresql client or use --db-container/--db-service to run backup inside Docker."; exit 1
  fi
  PGPASSWORD="${PGPASSWORD:-$DB_PASS}" pg_dump -h "${PGHOST:-localhost}" -p "${PGPORT:-5432}" -U "${PGUSER:-$DB_USER}" -d "${PGDATABASE:-$DB_NAME}" -F p > "$BACKUP_FILE"
fi

if [[ $? -ne 0 ]]; then
  echo "[backup_and_migrate] Backup failed"; exit 1
fi

echo "[backup_and_migrate] Backup completed: $BACKUP_FILE"

# Run Prisma migration
MIGRATE_CMD="npx prisma migrate deploy"
if [[ "$DEV" == true ]]; then
  MIGRATE_CMD="npx prisma migrate dev --name $MIGRATION_NAME"
fi

echo "[backup_and_migrate] Running migration command: $MIGRATE_CMD"

# Prefer running locally if npx exists
if command -v npx >/dev/null 2>&1; then
  echo "[backup_and_migrate] Running migration locally (using npx)"
  (cd "$ROOT_DIR" && export DATABASE_URL="${DATABASE_URL:-}" && $MIGRATE_CMD)
  echo "[backup_and_migrate] Migration finished (local)"
else
  # Try running inside backend container/service
  if [[ -n "$BACKEND_CONTAINER" ]]; then
    echo "[backup_and_migrate] Running migration inside backend container $BACKEND_CONTAINER"
    docker exec -i "$BACKEND_CONTAINER" sh -c "cd /usr/src/app || cd /app || true; export DATABASE_URL=\"${DATABASE_URL:-}\"; $MIGRATE_CMD"
    echo "[backup_and_migrate] Migration finished (container)"
  elif [[ -n "$BACKEND_SERVICE" && -f "$ROOT_DIR/../docker-compose.yml" ]]; then
    echo "[backup_and_migrate] Running migration inside docker-compose service $BACKEND_SERVICE"
    docker-compose -f "$ROOT_DIR/../docker-compose.yml" exec -T "$BACKEND_SERVICE" sh -c "export DATABASE_URL=\"${DATABASE_URL:-}\"; $MIGRATE_CMD"
    echo "[backup_and_migrate] Migration finished (compose)"
  else
    echo "npx not found and no backend container/service specified — cannot run migrations."; exit 1
  fi
fi

echo "[backup_and_migrate] All done. Backup at: $BACKUP_FILE"

exit 0
