<#
.SYNOPSIS
Creates a read-only local inventory & SHA-256 integrity manifest of applied and proposed SQL migrations.
Safe to run anytime: makes zero database connections and prints zero credentials.
#>
param(
    [string]$OutDir = "backups\schema-inventory"
)

$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dest = Join-Path $OutDir $timestamp
New-Item -ItemType Directory -Path $dest -Force | Out-Null

$applied = Get-ChildItem -Path "supabase\migrations\*.sql" -ErrorAction SilentlyContinue | ForEach-Object {
    [PSCustomObject]@{
        Folder = "migrations"
        Name = $_.Name
        Bytes = $_.Length
        Sha256 = (Get-FileHash $_.FullName -Algorithm SHA256).Hash
    }
}

$proposed = Get-ChildItem -Path "supabase\proposed\*.sql" -ErrorAction SilentlyContinue | ForEach-Object {
    [PSCustomObject]@{
        Folder = "proposed"
        Name = $_.Name
        Bytes = $_.Length
        Sha256 = (Get-FileHash $_.FullName -Algorithm SHA256).Hash
    }
}

$manifest = [PSCustomObject]@{
    GeneratedAtUtc = (Get-Date).ToUniversalTime().ToString("o")
    GitCommit = (git rev-parse HEAD 2>$null)
    Files = @($applied + $proposed)
}

$outFile = Join-Path $dest "migration-manifest.json"
$manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $outFile -Encoding UTF8
Write-Host "Schema inventory written cleanly to $outFile ($($manifest.Files.Count) SQL files indexed)."
