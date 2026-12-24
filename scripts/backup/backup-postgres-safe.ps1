<#
.SYNOPSIS
Operator-invoked encrypted-ready PostgreSQL logical backup helper (requires local `pg_dump` + runtime `$env:SUPABASE_DB_URL`).
Safety guarantees:
- Never hardcodes credentials or writes connection strings into logs/manifests.
- Writes into a unique timestamped directory and refuses to overwrite existing backup files.
- Requires explicit -ConfirmBackup switch before connecting to a database.
#>
param(
    [string]$OutRoot = "backups\postgres",
    [switch]$ConfirmBackup
)

$ErrorActionPreference = "Stop"

if (-not $ConfirmBackup) {
    Write-Host "BLOCKED (Dry Safety Guard): Re-run manually with -ConfirmBackup after setting `$env:SUPABASE_DB_URL in your shell."
    exit 0
}

if ([string]::IsNullOrWhiteSpace($env:SUPABASE_DB_URL)) {
    Write-Error "BLOCKED: SUPABASE_DB_URL environment variable is not set."
    exit 1
}

if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) {
    Write-Error "BLOCKED: pg_dump CLI was not found on PATH."
    exit 1
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dest = Join-Path $OutRoot $timestamp
if (Test-Path $dest) {
    Write-Error "Refusing to overwrite existing backup directory: $dest"
    exit 1
}
New-Item -ItemType Directory -Path $dest -Force | Out-Null

$dumpFile = Join-Path $dest "little-steps-pg.dump"
& pg_dump --format=custom --no-owner --no-acl --file="$dumpFile" "$env:SUPABASE_DB_URL"
if ($LASTEXITCODE -ne 0) {
    Write-Error "pg_dump failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}

$hash = (Get-FileHash $dumpFile -Algorithm SHA256).Hash
$meta = [PSCustomObject]@{
    CreatedAtUtc = (Get-Date).ToUniversalTime().ToString("o")
    Format = "pg_dump custom"
    Sha256 = $hash
    Notes = "Encrypt at rest before off-site storage. Do not restore directly over production."
}
$meta | ConvertTo-Json | Set-Content -Path (Join-Path $dest "backup-metadata.json") -Encoding UTF8
Write-Host "Backup completed cleanly to $dumpFile (SHA256=$hash)."
