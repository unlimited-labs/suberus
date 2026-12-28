# Suberus backup & restore

Production backup of the **whole application state** — PostgreSQL **and** the
Garage S3 bucket — as a single, consistent, encrypted, off-site **restic**
snapshot. Designed to survive Prisma migrations and S3 key-layout changes. The
instance `.env` is included when `INSTANCE_ENV` points at it.

## Why this design

| Concern | Approach | Why it's robust |
|---|---|---|
| Database | `pg_dump -Fc` via `docker exec suberus-postgres` | Logical dump of whatever schema exists → migration-agnostic. Client version == server (PG18), so pgvector dumps/restores cleanly. |
| Storage | `rclone sync` of the entire bucket | Copies whatever keys exist → layout changes (`generateSubmissionFileKey` etc.) are irrelevant. Reuses the repo's `garage/rclone.conf`. |
| Repository | `restic` over SFTP | Encryption at-rest (GDPR — manuscripts are personal data), dedup, retention, `restic check`. |
| Consistency | snapshot `files.storageKey` at dump time → mirror S3 → verify keys ↔ objects (`LC_ALL=C`) | Catches a dump/mirror that don't agree, before the snapshot is committed. |

The `pgboss` job queue is **not** backed up. Its jobs would run again after a
restore and mail people a second time, so `restore.sh` returns scheduled,
queued and half-sent campaigns and announcements to **draft** instead, and marks
documents that were still being generated as failed. An organizer has to
schedule them again.

**Consistency is best-effort, not point-in-time.** DB and bucket are two
systems captured a few seconds apart, so a file deleted in that window can show
as a dangling reference and fail the run (fails closed — no bad snapshot is
uploaded). A file deleted while `pg_dump` itself runs is only noticed by
`restore.sh` (see `--allow-missing-files`). The check compares the storageKey set captured *at dump time*
against the mirror, not the live DB. For a fully quiesced backup, pause writes
during the run.

**Trust boundary.** rclone reaches Garage over plain `http://` on the Docker
network (same as the app itself) — fine inside a trusted host, but the bucket
payload is not encrypted in transit on that hop. The off-site leg (restic over
SFTP) and at-rest (restic encryption) are protected. Set
`StrictHostKeyChecking=yes` with a seeded `known_hosts` for the SFTP host in
production.

## Prerequisites (on the VPS / Linux host)

```bash
# Tools
sudo apt install -y restic rclone        # or download static binaries
# Docker must be running with the suberus stack (docker compose up -d)

# restic password — pick the location that matches how the backup runs:
#   (a) system-wide (root / system cron): /etc/suberus/restic-password
sudo install -d -m 700 /etc/suberus
printf 'a-long-random-passphrase\n' | sudo tee /etc/suberus/restic-password >/dev/null
sudo chmod 600 /etc/suberus/restic-password
#   (b) per-user (no sudo, user crontab): keep it in the tooling dir instead
#   ( openssl rand -base64 24 > ~/suberus-backup/restic-password; chmod 600 ~/suberus-backup/restic-password )
# Either way, point RESTIC_PASSWORD_FILE in backup.env at the file you chose,
# and back up THAT password separately — losing it makes the repo unrecoverable.

# SSH to the backup host (key-based, host in known_hosts)
ssh-keygen -t ed25519 -f ~/.ssh/suberus_backup    # if needed
ssh-copy-id -i ~/.ssh/suberus_backup backup@backup-host
ssh backup@backup-host true                        # trust host key once

# rclone remote: copy the example and fill in the Garage key/secret/endpoint
cp garage/rclone.conf.example garage/rclone.conf && $EDITOR garage/rclone.conf
```

## Configure

```bash
cp scripts/backup/backup.env.example scripts/backup/backup.env
$EDITOR scripts/backup/backup.env      # set RESTIC_REPOSITORY, paths, retention
```

## Initialise the restic repo (once)

```bash
set -a; source scripts/backup/backup.env; set +a
restic init
```

## Run a backup

```bash
bash scripts/backup/backup.sh
```

Steps: `pg_dump` → `rclone sync` bucket → write `manifest.json` →
add the instance `.env` → **verify consistency (fails on dangling refs)** →
`restic backup` → `restic forget --prune`.

Set `INSTANCE_ENV` to the `.env` the app runs with. It holds `AUTH_SECRET`: without
it the stored signing-certificate password cannot be read and every link already
mailed stops working. When the file is missing the backup still runs and logs a
warning.

**Retention** keeps `KEEP_DAILY` daily and `KEEP_WEEKLY` weekly snapshots. Earlier versions
of `backup.sh` used to delete nothing, so the first run on an
existing repository removes the whole backlog. Look at it first:

```bash
set -a; source scripts/backup/backup.env; set +a
restic forget --dry-run --group-by host --tag suberus --host "$BACKUP_HOST_TAG" \
  --keep-daily "$KEEP_DAILY" --keep-weekly "$KEEP_WEEKLY"
```

## Restore

A restore always goes into a **new, empty database**. The database the app uses is
never written to, so a failed or wrong restore costs nothing.

```bash
# 1. Stop the app, so that nothing changes while you restore.
docker compose stop app

# 2. Restore the latest snapshot into <PG_DB>_restore_<date>:
bash scripts/backup/restore.sh
#    or a specific snapshot, into a database you name:
bash scripts/backup/restore.sh <short-id> --target-db suberus_restored
```

`restore.sh` goes through these steps and stops at the first problem:

1. refuses a target database that already has tables,
2. fetches the snapshot and restores the database in one transaction,
3. checks it: the main tables are readable and every file it refers to is in the
   snapshot,
4. returns scheduled mail and announcements to draft,
5. only now copies the files the bucket is missing. It never deletes files, so
   those newer than the backup stay (nothing in the restored database uses them),
6. checks the database against the bucket and prints how to switch.

**Switch the app and the backup together:**

1. Put the new database name in `DATABASE_URL` in the instance `.env`.
2. Put the same name in `PG_DB` in `backup.env`. If you skip this, the nightly backup
   keeps saving the old database and reports success, while the new data is saved
   nowhere.
3. After a restore with `--target-bucket`, set `S3_BUCKET` in the `.env` and
   `GARAGE_BUCKET` in `backup.env` as well.
4. `docker compose up -d --force-recreate`. The migrate container brings an older
   schema up to date.
5. Run `backup.sh`. Its log must name the new database in the "dumping database" line
   and end with `DONE`.

Drop the old database once the restored instance has been checked. To go back, put
the old names in both files again.

**When files are missing from the snapshot** the restore stops and lists them. If you
can give them up, drop the database it filled and repeat with `--allow-missing-files`.
The restored database then loses its records of the files that are not in the bucket
either: the submissions stay, without that file. Keep the printed list to know whom
to ask for a new copy. It can also name review files (`reviews/...`) and attachments of
bulk e-mails (`campaigns/...`): attach those again before you send the restored draft.

**When `PG_USER` is not a Postgres superuser** it may create neither a database nor
the `vector` extension. Prepare the target as an admin, then pass it with
`--target-db`:

```sql
CREATE DATABASE "suberus_restored" OWNER "<PG_USER>";
\c "suberus_restored"
CREATE EXTENSION vector;
```

**On a new server**, first get the `.env` back, then set up Postgres and the bucket,
then restore. The still empty database from `DATABASE_URL` can be the `--target-db`:

```bash
restic restore latest --include instance.env --target ./recovered
```

**Drill** (do one now and then), with a throwaway bucket:

```bash
bash scripts/backup/restore.sh latest --yes \
  --target-db suberus_drill --target-bucket suberus-files-restoretest
```

`scripts/backup/test.sh` runs a full backup and restore on throwaway databases and
local folders. Run it after changing any script here.

## Automation (cron)

A user crontab needs no root and works anywhere cron runs. Set an explicit
`PATH` (cron's is minimal) and pass the config via `BACKUP_ENV`:

```cron
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# Nightly backup at 02:30 (logs rotate monthly via the date-stamped filename)
30 2 * * * BACKUP_ENV=/path/to/backup.env /bin/bash /path/to/backup.sh >> /path/to/logs/backup-$(date +\%Y\%m).log 2>&1
# Weekly restic integrity check (Sunday 04:00)
0 4 * * 0 BACKUP_ENV=/path/to/backup.env /bin/bash -c 'source /path/to/lib.sh; load_config; restic_cmd check' >> /path/to/logs/check-$(date +\%Y\%m).log 2>&1
# Prune logs older than 60 days (Sunday 05:00)
0 5 * * 0 find /path/to/logs -name '*.log' -mtime +60 -delete
```

Notes:
- `%` must be escaped as `\%` in crontab; the date-stamped filename gives one
  log file per month, and the prune line bounds total log growth.
- `backup.sh` auto-removes its own staging dir on exit and sweeps stale
  `run.*` dirs left by interrupted runs. `STAGING_DIR` needs free space ≥
  (db dump + full bucket size) for one run.

Before relying on it, test in cron's stripped environment to catch PATH issues:

```bash
env -i HOME="$HOME" PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
  BACKUP_ENV=/path/to/backup.env /bin/bash /path/to/backup.sh
```

## Multiple Suberus instances on one host

Each instance gets its **own restic repository** (full isolation — one
instance's `restic forget --prune` only ever touches its own repo).

1. **Per-instance config** — one file per instance, named `backup.env.<name>`:

   ```bash
   cp scripts/backup/backup.env.example scripts/backup/backup.env.confA
   # In it, set the instance-specific values:
   #   RESTIC_REPOSITORY="sftp:backup@host:/srv/suberus-restic-confA"   # SEPARATE repo
   #   PG_CONTAINER="confA-postgres"        # distinct container_name per stack
   #   PG_DB / GARAGE_BUCKET / BACKUP_HOST_TAG  as appropriate
   restic init   # after: set -a; source scripts/backup/backup.env.confA
   ```

   > Two stacks can't share `container_name: suberus-postgres` — give each
   > compose project distinct container names and reference them via `PG_CONTAINER`.

2. **Run manually** — `BACKUP_ENV` selects the config:

   ```bash
   BACKUP_ENV=scripts/backup/backup.env.confA bash scripts/backup/backup.sh
   BACKUP_ENV=scripts/backup/backup.env.confA bash scripts/backup/restore.sh latest
   ```

3. **Automate** — one cron line per instance, staggered so they don't dump
   and mirror at the same moment:

   ```cron
   PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
   30 2 * * * BACKUP_ENV=/home/u/suberus-backup/backup.env.confA /bin/bash /home/u/suberus-backup/backup.sh >> /home/u/suberus-backup/logs/confA.log 2>&1
   45 2 * * * BACKUP_ENV=/home/u/suberus-backup/backup.env.confB /bin/bash /home/u/suberus-backup/backup.sh >> /home/u/suberus-backup/logs/confB.log 2>&1
   ```

## Email alerts

`backup.sh` emails a result (success or failure, with a 30-line log tail) when
`ALERT_EMAIL_TO` is set — sent via `curl` over SMTP+STARTTLS, no extra deps.
Set the `SMTP_*` vars in `backup.env`. `ALERT_ON_SUCCESS=0` sends only on
failure. The send is time-bounded (`--connect-timeout`/`--max-time`) so a stuck
mail server can never hang the backup. The same captured output is still
forwarded to stdout, so cron logs are unaffected.

## Off-site portability

Because restic abstracts the backend, moving off SFTP later (e.g. Backblaze B2,
S3, Azure) is a one-line `RESTIC_REPOSITORY` change in `backup.env` — no script
changes.
