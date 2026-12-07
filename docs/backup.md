# Backup and restore (DB-07, NFR-8)

This covers the **local** PostgreSQL 18 database on Windows, in PowerShell. The production database on Render is not backed up (see the last section).

The commands use the `eduportfolio` user from the README. They ask for its password. To avoid typing it for each command, set `$env:PGPASSWORD = "<db_password>"` in the window and run `Remove-Item Env:PGPASSWORD` when you are done. Never put the password in a file in the repository.

## What a dump contains

A dump holds all the data: names in plain text, encrypted IINs and phones, password hashes and the audit log. Keep dumps **outside the repository** (the commands below use `$HOME\eduportfolio-backups`). Never commit, upload or share them.

The IIN and phone columns can be read only with the `IIN_ENCRYPTION_KEY` and `IIN_HMAC_KEY` that were in use when the data was written. Keep those keys with the backup, stored separately and safely. A restore without them gives a database where no IIN or phone can be found or decrypted.

## Make a backup

Custom format (`-Fc`): compressed, and `pg_restore` can restore all of it or parts of it.

```powershell
New-Item -ItemType Directory -Force "$HOME\eduportfolio-backups" | Out-Null
$file = "$HOME\eduportfolio-backups\eduportfolio-$(Get-Date -Format yyyyMMdd-HHmm).dump"
pg_dump -h localhost -U eduportfolio -d eduportfolio -Fc -f $file
```

List the contents of a dump without restoring it:

```powershell
pg_restore --list $file
```

## Restore into a new database

Use this to check a backup, or to look at old data next to the current database.

```powershell
createdb -h localhost -U eduportfolio eduportfolio_restore_check
pg_restore -h localhost -U eduportfolio -d eduportfolio_restore_check --no-owner --exit-on-error $file
```

`--no-owner` makes the user running the restore the owner of every object. `--exit-on-error` stops at the first error instead of leaving a half-restored database.

The `eduportfolio` user may create databases. If yours may not, create the database as `postgres` first: `psql -U postgres -c "CREATE DATABASE eduportfolio_restore_check OWNER eduportfolio;"`.

## Check the restore

Run the same query against the original and the restored database. The numbers must be equal:

```powershell
$q = @'
select 'organizations' as t, count(*) from organizations union all
select 'users', count(*) from users union all
select 'students', count(*) from students union all
select 'events', count(*) from events union all
select 'awards', count(*) from awards union all
select 'change_requests', count(*) from change_requests union all
select 'share_links', count(*) from share_links union all
select 'share_link_awards', count(*) from share_link_awards union all
select 'otp_codes', count(*) from otp_codes union all
select 'audit_log', count(*) from audit_log union all
select 'ai_flags', count(*) from ai_flags union all
select 'ai_jobs', count(*) from ai_jobs union all
select '_prisma_migrations', count(*) from _prisma_migrations
'@
psql -h localhost -U eduportfolio -d eduportfolio -c $q
psql -h localhost -U eduportfolio -d eduportfolio_restore_check -c $q
```

Then remove the temporary database:

```powershell
dropdb -h localhost -U eduportfolio eduportfolio_restore_check
```

## Replace the development database with a backup

Stop the backend first; `dropdb` fails while connections are open. **This deletes the current data.**

```powershell
dropdb -h localhost -U eduportfolio eduportfolio
createdb -h localhost -U eduportfolio eduportfolio
pg_restore -h localhost -U eduportfolio -d eduportfolio --no-owner --exit-on-error $file
```

Do not use `pg_restore --clean` on a database that has data. It deletes rows first, and the triggers on `awards` and `audit_log` reject that. Restore into an empty database instead.

## Test run, 2026-12-08

Done on the local development database with PostgreSQL 18.6 (server and client tools, Windows x64):

1. `pg_dump -Fc` of `eduportfolio`: a 234,591-byte file (about 229 KB).
2. `createdb eduportfolio_restore_check`, then `pg_restore --no-owner --exit-on-error`, finished without errors.
3. Row counts compared with the query above:

| Table | `eduportfolio` | `eduportfolio_restore_check` |
|---|---:|---:|
| organizations | 307 | 307 |
| users | 309 | 309 |
| students | 237 | 237 |
| events | 153 | 153 |
| awards | 207 | 207 |
| change_requests | 11 | 11 |
| share_links | 25 | 25 |
| share_link_awards | 33 | 33 |
| otp_codes | 74 | 74 |
| audit_log | 618 | 618 |
| ai_flags | 2 | 2 |
| ai_jobs | 143 | 143 |
| _prisma_migrations | 4 | 4 |

4. All counts match. The 4 triggers of the database (append-only `audit_log`, no DELETE or TRUNCATE on `awards`) were restored too.
5. `dropdb eduportfolio_restore_check` removed the temporary database, and the dump file was deleted.

Most rows are left by local e2e test runs (see [limitations.md](limitations.md)). Only row counts were compared, not the content of every row.

## Render (production): no backups

The project runs on the **free Render PostgreSQL plan**. That plan has no automatic backups and no point-in-time recovery, and the database expires around 24 December 2026. Nothing in this project makes scheduled backups of it, and a restore of the production data has never been tested.

A manual dump is possible with the External Database URL from the Render dashboard (`pg_dump "<External Database URL>?sslmode=require" -Fc -f <file>`). It has not been done or tested here, and the dump would hold real personal data, so the warnings above apply.

So NFR-8 (daily backups, restore tested before release) is still **not met in production**. A paid Render plan with daily backups, or a scheduled `pg_dump` to safe storage, would be needed.
