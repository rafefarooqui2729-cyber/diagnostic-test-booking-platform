# Backup and restore

A complete recovery requires **all three** of the following. Losing any one makes the deployment unrecoverable:

1. **PostgreSQL database** (`DATABASE_URL`) – users, prescriptions metadata, quotes, orders, payments, invoices, slots, settings, audit logs.
2. **Encrypted file directory** (`STORAGE_DIR`) – prescription uploads and released reports (`prescriptions/*.bin`, `reports/*.bin`).
3. **`FILE_ENCRYPTION_KEY`** – required to decrypt files in (2). Store it in a password manager / secrets vault separately from the backup archive. **Never** store only the encrypted files with the key on the same unencrypted medium.

`JWT_SECRET` is not needed to read existing data, but rotating it invalidates all active sessions.

## Backup (nightly recommended)

```bash
# 1. Consistent database snapshot (plain SQL, compressed)
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file=backup-$(date +%F).dump

# 2. Private encrypted file store
tar -czf files-$(date +%F).tar.gz -C "$(dirname "$STORAGE_DIR")" "$(basename "$STORAGE_DIR")"

# 3. Verify backups are non-empty and restoreable (see below), then encrypt and
#    upload both archives to off-site storage with retention and access control.
```

On **Supabase Free**, there are **no automatic daily backups or PITR** (automatic backups start on Pro). Run periodic manual `pg_dump` snapshots and export the encrypted objects from the private `diagnostic-private-files` bucket:

```bash
# 1. Supabase PostgreSQL dump (use Session pooler or Direct URI)
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file=backup-$(date +%F).dump

# 2. Private encrypted bucket export (objects remain AES-256-GCM ciphertext)
#    Use Supabase Dashboard -> Storage -> diagnostic-private-files -> Download,
#    or the Supabase CLI / S3-compatible client preserving prescriptions/*.bin and reports/*.bin paths.
```

Restore Supabase database with `pg_restore --clean --if-exists --no-owner --no-acl --dbname="$DATABASE_URL" backup-YYYY-MM-DD.dump` and re-upload ciphertext objects to the exact same keys in `diagnostic-private-files` while keeping the original `FILE_ENCRYPTION_KEY`.

On managed paid PostgreSQL (Neon, Supabase Pro, RDS), prefer the provider's automated PITR backups and also take periodic `pg_dump` snapshots.

Docker Compose staging (`pg_data` and `app_storage` named volumes):

```bash
# Database dump via the db container
docker compose exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > backup-$(date +%F).dump

# Encrypted private files via a temporary read-only container
# (check the exact prefixed volume name with `docker volume ls`)
docker run --rm -v "<project>_app_storage:/data:ro" -v "$PWD:/backup" \
  alpine tar -czf /backup/files-$(date +%F).tar.gz -C /data .
```

Restore: `docker compose exec -T db pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB" < backup-YYYY-MM-DD.dump` and extract `files-*.tar.gz` back into the `app_storage` volume, keeping ownership `appuser` (uid 10001) and mode `0700`.

Windows PowerShell equivalent:

```powershell
$ts = Get-Date -Format yyyy-MM-dd
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" $env:DATABASE_URL -Fc --no-owner --no-acl -f "backup-$ts.dump"
Compress-Archive -Path $env:STORAGE_DIR -DestinationPath "files-$ts.zip"
```

## Restore

```bash
# 1. Create an empty target database (or restore into the existing one after stopping the app)
createdb app_db_restore

# 2. Restore the database
pg_restore --clean --if-exists --no-owner --no-acl --dbname="$RESTORE_DATABASE_URL" backup-YYYY-MM-DD.dump

# 3. Restore the encrypted files to a PRIVATE directory (mode 0700 on POSIX)
mkdir -p "$STORAGE_DIR"
tar -xzf files-YYYY-MM-DD.tar.gz -C "$(dirname "$STORAGE_DIR")"

# 4. Point DATABASE_URL and STORAGE_DIR at the restored data, keep the ORIGINAL
#    FILE_ENCRYPTION_KEY, then start the app and verify:
curl -fsS http://localhost:3000/api/health
```

## Post-restore integrity checks

```sql
-- Row counts and financial consistency
select count(*) as orders from orders;
select count(*) as payments from payments;
select count(*) as invoices from invoices;
select count(*) as mismatched_payments from payments p
  join orders o on o.id = p.order_id
  where p.amount <> o.total;
select count(*) as missing_invoices from orders o
  where o.status not in ('cancelled','pending_confirmation')
    and not exists (select 1 from invoices i where i.order_id = o.id);
```

Also verify:
- `ls "$STORAGE_DIR/prescriptions" | wc -l` matches `select count(*) from prescriptions;`
- `ls "$STORAGE_DIR/reports" | wc -l` matches `select count(*) from orders where report_key is not null;`
- A patient can log in, view a prescription PDF and download a released report (proves `FILE_ENCRYPTION_KEY` matches).
- `/api/health` returns `{"ok":true}`.

## Recovery notes

- If `FILE_ENCRYPTION_KEY` is lost, encrypted files **cannot** be recovered; the key is derived with SHA-256 and used for AES-256-GCM.
- Application code is disposable: redeploy from the git revision and re-inject environment variables; only the DB, storage directory and key carry state.
- Run a restore drill at least once before go-live and after schema changes.
