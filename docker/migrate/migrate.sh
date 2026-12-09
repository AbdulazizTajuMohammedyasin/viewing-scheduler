#!/bin/sh
# Applies the SQL migrations in /migrations (supabase/migrations in the repo).
#
# - Files are named <14-digit version>_<name>.sql and applied in name order.
# - Each file runs exactly once, in its own transaction together with the row
#   that records it: a failing file is rolled back completely and not recorded.
# - A checksum is stored per file. Editing a migration that has already been
#   applied is an error; add a new migration instead.
# - Migration files must not contain their own BEGIN/COMMIT.
# - Only one runner works at a time (see "Migration lock" below).
#
# Runs in the one-shot `migrate` service after `db` and `auth` are healthy
# (auth creates the auth schema that our tables and policies reference).
set -eu

MIGRATIONS_DIR=/migrations

# Arbitrary fixed key. Every runner must use the same one.
MIGRATION_LOCK_KEY=727000001

. /run/stack-secrets/stack.env
export PGHOST="$POSTGRES_HOST" PGPORT="$POSTGRES_PORT" PGDATABASE="$POSTGRES_DB"
export PGUSER=postgres PGPASSWORD="$POSTGRES_PASSWORD"
# If this runner is killed mid-migration, PostgreSQL normally notices only when
# the running statement ends. Checking the connection every second makes the
# orphaned session abort (and roll back) promptly, so it cannot keep working
# alongside the next runner that takes the lock.
export PGOPTIONS="-c client_connection_check_interval=1000"

run_sql() {
  psql -X -q -At -v ON_ERROR_STOP=1 "$@"
}

# --- Migration lock ---------------------------------------------------------
# A PostgreSQL session-level advisory lock belongs to the connection that took
# it. Each step below opens its own psql connection, so the lock is held by a
# separate psql session that stays open for the whole run: we write SQL to it
# through one named pipe and read its answers from another.
#
# A second runner asks for the same lock and waits until this one is done.
# The lock goes away when the lock session ends: on normal exit and on errors
# (the EXIT trap closes the session), and also if the container is killed,
# because PostgreSQL releases session locks when the connection drops.
lock_dir=$(mktemp -d)
mkfifo "$lock_dir/to_psql" "$lock_dir/from_psql"
run_sql <"$lock_dir/to_psql" >"$lock_dir/from_psql" &
lock_pid=$!
# Open the pipes in the same order as the psql process above, or both block.
exec 3>"$lock_dir/to_psql" 4<"$lock_dir/from_psql"

release_lock() {
  exec 3>&- 4<&-  # psql sees end of input, disconnects, the lock is released
  wait "$lock_pid" 2>/dev/null || true
  rm -rf "$lock_dir"
}
trap release_lock EXIT
# docker stop / Ctrl+C: the shell acts on the signal once the current step has
# finished (a migration file is applied completely or rolled back), then the
# EXIT trap releases the lock.
trap 'echo "Stopped by a signal; run the migrations again to finish." >&2; exit 1' INT TERM

lock_session_answer() {
  if ! IFS= read -r answer <&4; then
    echo "ERROR: lost the database session that holds the migration lock." >&2
    exit 1
  fi
}

echo "select pg_try_advisory_lock($MIGRATION_LOCK_KEY);" >&3
lock_session_answer
if [ "$answer" != t ]; then
  echo "Another migration run is in progress; waiting for it to finish."
  echo "select 'locked' from pg_advisory_lock($MIGRATION_LOCK_KEY);" >&3
  lock_session_answer
fi
# ----------------------------------------------------------------------------

run_sql -c "
  set client_min_messages to warning;
  create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (
    version    text primary key,
    name       text not null,
    checksum   text not null,
    applied_at timestamptz not null default now()
  );"

applied=0
skipped=0

for file in "$MIGRATIONS_DIR"/*.sql; do
  # No .sql files at all: the glob stays unexpanded.
  [ -e "$file" ] || break

  base=$(basename "$file" .sql)
  version=${base%%_*}
  name=${base#*_}

  # Strict names keep the values safe to use inside SQL below.
  if ! echo "$version" | grep -Eq '^[0-9]{14}$' || ! echo "$name" | grep -Eq '^[a-z0-9_]+$'; then
    echo "ERROR: invalid migration file name: $base.sql (expected YYYYMMDDHHMMSS_lowercase_name.sql)" >&2
    exit 1
  fi

  checksum=$(sha256sum "$file" | cut -d' ' -f1)
  recorded=$(run_sql -c "select checksum from supabase_migrations.schema_migrations where version = '$version'")

  if [ -n "$recorded" ]; then
    if [ "$recorded" != "$checksum" ]; then
      echo "ERROR: $base.sql was already applied but has changed since." >&2
      echo "Applied migrations must not be edited. Revert the file and add a new migration." >&2
      exit 1
    fi
    skipped=$((skipped + 1))
    continue
  fi

  echo "Applying $base.sql"
  if ! { cat "$file"; printf '\ninsert into supabase_migrations.schema_migrations (version, name, checksum) values (%s, %s, %s);\n' \
          "'$version'" "'$name'" "'$checksum'"; } | run_sql --single-transaction -f -; then
    echo "ERROR: $base.sql failed. Its changes were rolled back and it was not recorded." >&2
    exit 1
  fi
  applied=$((applied + 1))
done

echo "Migrations: $applied applied, $skipped already up to date."
