#!/usr/bin/env bash
# Restore a snapshot into a NEW, empty database, check it, then add the missing
# files to the bucket. The current database is never written to; the operator
# switches the instance over at the end.
# Usage: restore.sh [snapshot-id] [--target-db N] [--target-bucket N] [--yes]
#                   [--allow-missing-files]

LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$LIB_DIR/lib.sh"
load_config
umask 077

SNAPSHOT="latest"
TARGET_BUCKET="$GARAGE_BUCKET"
TARGET_DB="${PG_DB}_restore_$(date -u '+%Y%m%d_%H%M%S')"
ASSUME_YES=0
ALLOW_MISSING=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target-bucket) TARGET_BUCKET="$2"; shift 2;;
    --target-db)     TARGET_DB="$2"; shift 2;;
    --yes|-y)        ASSUME_YES=1; shift;;
    --allow-missing-files) ALLOW_MISSING=1; shift;;
    -*)              die "unknown flag: $1";;
    *)               SNAPSHOT="$1"; shift;;
  esac
done

target_psql() {
  docker exec -i "$PG_CONTAINER" psql -U "$PG_USER" -d "$TARGET_DB" -v ON_ERROR_STOP=1 "$@"
}

target_exists() { target_psql -Atc 'SELECT 1' >/dev/null 2>&1; }

require_empty_target() {
  local tables
  tables=$(target_psql -Atc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema')") \
    || die "cannot inspect database '$TARGET_DB'"
  [[ "$tables" == "0" ]] \
    || die "database '$TARGET_DB' already has $tables table(s) — restore only into an empty one"
}

require_cmd docker; require_cmd rclone; require_cmd restic
docker inspect -f '{{.State.Running}}' "$PG_CONTAINER" 2>/dev/null | grep -q true \
  || die "postgres container '$PG_CONTAINER' is not running"
if target_exists; then require_empty_target; fi

restore_root="$STAGING_DIR/restore.$$"
mkdir -p "$restore_root"
trap 'rm -rf "$restore_root"; rm -f "${RCLONE_CONF_EPHEMERAL:-}"' EXIT
missing_list="$restore_root/missing.txt"
[[ "$ALLOW_MISSING" == "1" ]] && export VERIFY_MISSING_LIST="$missing_list"
ensure_rclone_conf

# 1. restic restore (tolerate benign rc!=0; verify payload presence instead)
log "restoring restic snapshot '$SNAPSHOT' → $restore_root"
set +e
restic_cmd restore "$SNAPSHOT" --target "$restore_root"
restic_rc=$?
set -e
data_dir="$(dirname "$(find "$restore_root" -name manifest.json -type f | head -1)")"
[[ -n "$data_dir" && -f "$data_dir/db.dump" ]] \
  || die "restore failed (restic rc=$restic_rc): db.dump not found in restored snapshot"
(( restic_rc != 0 )) && warn "restic exited rc=$restic_rc, but payload is present — continuing"
log "snapshot contents at: $data_dir"
echo "----- manifest.json -----" >&2; cat "$data_dir/manifest.json" >&2; echo >&2
[[ -f "$data_dir/consistency-report.txt" ]] && \
  { echo "----- consistency-report.txt -----" >&2; cat "$data_dir/consistency-report.txt" >&2; }

log "TARGET bucket=$TARGET_BUCKET  db=$TARGET_DB  (container=$PG_CONTAINER)"
if [[ "$ASSUME_YES" != "1" ]]; then
  read -r -p "The app must be stopped. Type 'restore' to fill the new database and the bucket: " ans
  [[ "$ans" == "restore" ]] || die "aborted by user"
fi

# 2. Database
if ! target_exists; then
  docker exec "$PG_CONTAINER" createdb -U "$PG_USER" "$TARGET_DB" \
    || die "cannot create '$TARGET_DB'. As a Postgres admin run
  CREATE DATABASE \"$TARGET_DB\" OWNER \"$PG_USER\";
  \\c \"$TARGET_DB\"
  CREATE EXTENSION vector;
then repeat with --target-db '$TARGET_DB'"
fi
# One transaction: a failure leaves the target empty, so the same command can be repeated.
# Comments are skipped because only a superuser may set the one on the vector extension.
log "restoring database → $TARGET_DB"
docker exec -i "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$TARGET_DB" \
  --single-transaction --no-owner --no-privileges --no-comments < "$data_dir/db.dump" \
  || die "pg_restore failed; '$TARGET_DB' is empty and no file was touched. If it may not create
the vector extension, run CREATE EXTENSION vector in '$TARGET_DB' as a Postgres admin and
repeat with --target-db '$TARGET_DB'"

log "checking $TARGET_DB before touching any file"
for t in submissions files users; do
  rows=$(target_psql -Atc "SELECT count(*) FROM $t") || die "table $t is not readable in '$TARGET_DB'"
  log "rows in $t: $rows"
done
[[ "$rows" != "0" ]] || die "'$TARGET_DB' has no users — not a usable backup; no file was touched"
VERIFY_PG_DB="$TARGET_DB" bash "$LIB_DIR/verify-consistency.sh" "$data_dir" \
  || die "'$TARGET_DB' does not match the files in the snapshot; no file was touched. Drop that
database. If the files listed above can be given up, repeat with --allow-missing-files"

log "releasing work that was waiting in the job queue"
target_psql < "$LIB_DIR/release-queued-work.sql"

# 3. Files. copy, not sync: files newer than the backup still belong to the current database.
log "restoring storage → $RCLONE_REMOTE:$TARGET_BUCKET"
rclone_cmd copy --checksum "$data_dir/storage" "$RCLONE_REMOTE:$TARGET_BUCKET"
VERIFY_PG_DB="$TARGET_DB" VERIFY_BUCKET="$TARGET_BUCKET" \
  bash "$LIB_DIR/verify-consistency.sh" --live \
  || die "files are missing from $TARGET_BUCKET — do not switch the app to '$TARGET_DB' yet"

# A record without its file would make every later backup.sh fail.
if [[ -s "$missing_list" ]]; then
  log "removing the records of the missing files; attach the campaigns/ ones again before sending those drafts"
  target_psql -c 'CREATE TEMP TABLE missing (key text)' -c '\copy missing FROM pstdin' \
    -c 'DELETE FROM files WHERE "storageKey" IN (SELECT key FROM missing)' < "$missing_list"
fi

cat >&2 <<TXT

RESTORE DONE. The app still uses its old database. To switch:
  1. In the instance .env set the database name in DATABASE_URL to: $TARGET_DB
     (and S3_BUCKET to $TARGET_BUCKET if it differs).
     If that .env was lost: restic restore $SNAPSHOT --include instance.env --target <dir>
  2. In ${BACKUP_ENV:-$LIB_DIR/backup.env} set PG_DB to: $TARGET_DB
     (and GARAGE_BUCKET to $TARGET_BUCKET if it differs).
     Until then the nightly backup keeps saving the OLD database and reports success.
  3. docker compose up -d --force-recreate   (migrate brings the schema up to date first)
  4. Run backup.sh and check that it ends with "DONE" and dumped $TARGET_DB.
  5. Tell the organizers that scheduled mail and announcements are drafts again.
  6. Drop the old database once the restored instance has been checked.
TXT
