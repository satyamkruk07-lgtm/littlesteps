param(
  [string]$CacheDir = "C:\Users\satya\.gemini\antigravity\brain\4742e336-5da7-4b56-ab21-f3dc09e31c9b\scratch\ph_assets",
  [string]$BlenderExe = "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe",
  [switch]$SkipFetch
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$ManifestPath = Join-Path $CacheDir "manifest.json"
$RawDir = Join-Path $CacheDir "raw_glb"
New-Item -ItemType Directory -Force -Path $RawDir | Out-Null

if (-not $SkipFetch) {
  Write-Host "=== Step 1: Fetching verified Poly Haven CC0 assets ==="
  python (Join-Path $PSScriptRoot "fetch_cc0_assets.py") --cache-dir $CacheDir
  if ($LASTEXITCODE -ne 0) { throw "Asset fetch failed" }
}

if (-not (Test-Path $BlenderExe)) {
  throw "Blender not found at $BlenderExe"
}

$CampusRaw = Join-Path $RawDir "daycare-campus-raw.glb"
$PlaygroundRaw = Join-Path $RawDir "timber-playground-raw.glb"
$VegRaw = Join-Path $RawDir "campus-vegetation-raw.glb"

Write-Host "=== Step 2: Building GLB models with Blender ==="
& $BlenderExe --background --factory-startup --python (Join-Path $PSScriptRoot "build_daycare_campus.py") -- --manifest $ManifestPath --output $CampusRaw
if ($LASTEXITCODE -ne 0) { throw "Blender campus build failed" }

& $BlenderExe --background --factory-startup --python (Join-Path $PSScriptRoot "build_timber_playground.py") -- --manifest $ManifestPath --output $PlaygroundRaw
if ($LASTEXITCODE -ne 0) { throw "Blender playground build failed" }

& $BlenderExe --background --factory-startup --python (Join-Path $PSScriptRoot "build_vegetation_kit.py") -- --manifest $ManifestPath --output $VegRaw
if ($LASTEXITCODE -ne 0) { throw "Blender vegetation build failed" }

$CampusOut = Join-Path $RepoRoot "public\models\campus\daycare-campus.glb"
$PlaygroundOut = Join-Path $RepoRoot "public\models\playground\timber-playground.glb"
$VegOut = Join-Path $RepoRoot "public\models\campus\campus-vegetation.glb"

New-Item -ItemType Directory -Force -Path (Split-Path $CampusOut -Parent), (Split-Path $PlaygroundOut -Parent) | Out-Null

Write-Host "=== Step 3: Compressing GLBs with @gltf-transform/cli (Draco + WebP) ==="
npx --yes @gltf-transform/cli optimize $CampusRaw $CampusOut --compress draco --texture-compress webp --texture-size 2048 --flatten false --join false --simplify false --instance false --prune true --prune-solid-textures false
if ($LASTEXITCODE -ne 0) { throw "gltf-transform optimize failed for campus" }

npx --yes @gltf-transform/cli optimize $PlaygroundRaw $PlaygroundOut --compress draco --texture-compress webp --texture-size 1024 --flatten false --join false --simplify false --instance false --prune true --prune-solid-textures false
if ($LASTEXITCODE -ne 0) { throw "gltf-transform optimize failed for playground" }

npx --yes @gltf-transform/cli optimize $VegRaw $VegOut --compress draco --texture-compress webp --texture-size 512 --flatten false --join false --simplify false --instance false --prune true --prune-solid-textures false
if ($LASTEXITCODE -ne 0) { throw "gltf-transform optimize failed for vegetation" }

Write-Host "=== Asset Size Report ==="
Get-Item $CampusRaw, $CampusOut, $PlaygroundRaw, $PlaygroundOut, $VegRaw, $VegOut |
  Select-Object Name, Length, @{Name="MB"; Expression={[math]::Round($_.Length / 1MB, 3)}} |
  Format-Table -AutoSize
