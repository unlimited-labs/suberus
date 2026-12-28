#!/usr/bin/env bash
# Round trip of backup.sh and restore.sh on throwaway databases and local folders.
# Needs what the scripts need (docker with PG_CONTAINER, restic, rclone) plus pnpm install.
# Usage: PG_CONTAINER=suberus-postgres bash scripts/backup/test.sh
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

export PG_CONTAINER="${PG_CONTAINER:-suberus-postgres}" PG_USER="${PG_USER:-suberus}"
TEST_PG_BASE="${TEST_PG_BASE:-postgresql://suberus:suberus_dev_password@127.0.0.1:5432}"
SOURCE="suberus_restoretest_$$"
TARGET="suberus_restoretest_$$_new"
tmp="$(mktemp -d)"
export BACKUP_ENV="$tmp/backup.env"

sql() { docker exec -i "$PG_CONTAINER" psql -U "$PG_USER" -v ON_ERROR_STOP=1 -At -d "$1" -c "$2"; }
cleanup() {
  sql postgres "DROP DATABASE IF EXISTS $SOURCE WITH (FORCE)" >/dev/null 2>&1 || true
  sql postgres "DROP DATABASE IF EXISTS $TARGET WITH (FORCE)" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT
is() { [[ "$2" == "$3" ]] && echo "ok   $1" || { echo "FAIL $1: expected '$2', got '$3'"; exit 1; }; }

bucket="$tmp/s3/files"
mkdir -p "$bucket"
printf '[local]\ntype = alias\nremote = %s\n' "$tmp/s3" > "$tmp/rclone.conf"
printf 'AUTH_SECRET=from-the-lost-server\n' > "$tmp/instance"
cat > "$BACKUP_ENV" <<ENV
PG_DB=$SOURCE
export RESTIC_REPOSITORY=$tmp/repo
export RESTIC_PASSWORD=test
RCLONE_CONF=$tmp/rclone.conf
RCLONE_REMOTE=local
GARAGE_BUCKET=files
STAGING_DIR=$tmp/staging
INSTANCE_ENV=$tmp/instance
ENV
chmod 600 "$BACKUP_ENV"
RESTIC_REPOSITORY="$tmp/repo" RESTIC_PASSWORD=test restic init -q

sql postgres "CREATE DATABASE $SOURCE" >/dev/null
DATABASE_URL="$TEST_PG_BASE/$SOURCE" pnpm exec prisma migrate deploy >/dev/null 2>&1
sql "$SOURCE" "
  INSERT INTO users (id, email, \"firstName\", \"lastName\", \"updatedAt\")
    VALUES (gen_random_uuid(), 'a@test.local', 'Old', 'Name', now());
  INSERT INTO files (id, \"entityType\", \"entityId\", type, \"storageKey\", \"fileName\", \"originalName\", \"mimeType\", size, \"updatedAt\")
    VALUES (gen_random_uuid(), (enum_range(NULL::\"FileEntityType\"))[1], gen_random_uuid(), (enum_range(NULL::\"FileType\"))[1],
      'submissions/old.pdf', 'old.pdf', 'old.pdf', 'application/pdf', 3, now());
  INSERT INTO email_campaign (id, subject, status, scheduled_at)
    VALUES (gen_random_uuid(), 'Reminder', 'SCHEDULED', now() + interval '2 days');" >/dev/null
mkdir -p "$bucket/submissions"
printf 'old' > "$bucket/submissions/old.pdf"

for _ in 1 2 3; do
  bash scripts/backup/backup.sh >"$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
done
# restic keeps the oldest one as well while the daily quota is not full.
is "retention prunes same-day backups" 2 \
  "$(RESTIC_REPOSITORY="$tmp/repo" RESTIC_PASSWORD=test restic snapshots --json | grep -o '"short_id"' | wc -l | tr -d ' ')"

# The server lives on: a newer migration, changed data, a new file and a lost one.
sql "$SOURCE" "
  CREATE TABLE newer (user_id uuid REFERENCES users(id));
  UPDATE users SET \"firstName\" = 'New';" >/dev/null
rm "$bucket/submissions/old.pdf"
printf 'new' > "$bucket/submissions/new.pdf"

if bash scripts/backup/restore.sh --target-db "$SOURCE" --yes >"$tmp/log" 2>&1; then
  echo "FAIL a database with tables was accepted"; exit 1
fi
is "a database with tables is refused" 1 "$(grep -c 'restore only into an empty one' "$tmp/log")"
is "a refused restore touches no file" new.pdf "$(ls "$bucket/submissions")"

bash scripts/backup/restore.sh --target-db "$TARGET" --yes >"$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
is "old data is in the new database" Old "$(sql "$TARGET" 'SELECT "firstName" FROM users')"
is "the current database is untouched" New "$(sql "$SOURCE" 'SELECT "firstName" FROM users')"
is "a scheduled campaign is a draft again" DRAFT "$(sql "$TARGET" 'SELECT status FROM email_campaign')"
is "the lost file is back, the newer one stays" "new.pdf old.pdf" "$(ls "$bucket/submissions" | xargs)"

RESTIC_REPOSITORY="$tmp/repo" RESTIC_PASSWORD=test \
  restic restore latest -q --include instance.env --target "$tmp/env"
is "the instance .env is in the backup" "AUTH_SECRET=from-the-lost-server" \
  "$(cat "$(find "$tmp/env" -name instance.env)")"

# A file deleted while pg_dump runs: its record is in the dump, the object is not.
sql "$SOURCE" "
  INSERT INTO files (id, \"entityType\", \"entityId\", type, \"storageKey\", \"fileName\", \"originalName\", \"mimeType\", size, \"updatedAt\")
    SELECT gen_random_uuid(), \"entityType\", \"entityId\", type, 'submissions/gone.pdf', 'gone.pdf', 'gone.pdf', \"mimeType\", size, now() FROM files" >/dev/null
docker() {
  command docker "$@" || return
  [[ "${3:-}" != pg_dump ]] || sql "$SOURCE" "DELETE FROM files WHERE \"storageKey\" = 'submissions/gone.pdf'" >/dev/null
}
export SOURCE
export -f docker sql
bash scripts/backup/backup.sh >"$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
unset -f docker

sql postgres "DROP DATABASE $TARGET" >/dev/null
if bash scripts/backup/restore.sh --target-db "$TARGET" --yes >"$tmp/log" 2>&1; then
  echo "FAIL a snapshot with a missing file was accepted silently"; exit 1
fi
is "a missing file stops the restore and is listed" "submissions/gone.pdf" "$(grep -A1 'dangling keys' "$tmp/log" | tail -1)"

sql postgres "DROP DATABASE $TARGET" >/dev/null
bash scripts/backup/restore.sh --target-db "$TARGET" --yes --allow-missing-files >"$tmp/log" 2>&1 \
  || { cat "$tmp/log"; exit 1; }
is "an accepted missing file loses its record, the others stay" "submissions/old.pdf" \
  "$(sql "$TARGET" 'SELECT "storageKey" FROM files')"
is "the operator is told to back up the new database" 1 "$(grep -c "set PG_DB to: $TARGET" "$tmp/log")"

sed -i "s/^PG_DB=.*/PG_DB=$TARGET/" "$BACKUP_ENV"
bash scripts/backup/backup.sh >"$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
is "the switched backup saves the new database" 1 "$(grep -c "dumping database.*-d $TARGET " "$tmp/log")"
