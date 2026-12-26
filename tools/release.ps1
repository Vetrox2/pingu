# Wydanie nowej wersji aplikacji jako GitHub Release.
#   npm run update   -> tylko paczka interfejsu (szybko, telefony pobiorą ją same w tle)
#   npm run release  -> paczka interfejsu + nowe APK (gdy zmieniły się wtyczki / część natywna)
# Kroki: podbicie wersji w app/package.json -> build -> zip -> commit + push -> gh release create.
# Wymaga gh CLI (zalogowanego) i czystego stanu git dla app/package.json.
param(
  [switch]$Apk
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root "app"

function Step($msg) { Write-Host "`n== $msg ==" -ForegroundColor Cyan }

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw "Brak gh CLI: winget install --id GitHub.cli, potem gh auth login" }

Push-Location $root
try {
  $dirty = git status --porcelain -- app/src app/package.json
  if ($dirty) {
    Write-Host "UWAGA: masz niezacommitowane zmiany w app/. Trafią do paczki, ale nie do repo:" -ForegroundColor Yellow
    Write-Host $dirty
  }

  Step "Podbicie wersji"
  Push-Location $app
  npm version patch --no-git-tag-version | Out-Null
  $version = (Get-Content (Join-Path $app "package.json") -Raw | ConvertFrom-Json).version
  Pop-Location
  Write-Host "Nowa wersja: $version"

  if ($Apk) {
    Step "Budowanie APK (zawiera też build interfejsu)"
    & (Join-Path $PSScriptRoot "build-apk.ps1")
  } else {
    Step "Budowanie interfejsu"
    Push-Location $app
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "npm run build nie powiódł się" }
    Pop-Location
  }

  Step "Paczka aktualizacji"
  $outDir = Join-Path $app "apk"
  New-Item -ItemType Directory -Force $outDir | Out-Null
  $zip = Join-Path $outDir "pingu-web-$version.zip"
  if (Test-Path $zip) { Remove-Item $zip }
  # Własne pakowanie zamiast Compress-Archive: PowerShell 5.1 zapisuje ścieżki z "\", których Android nie rozpakuje.
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  $dist = (Resolve-Path (Join-Path $app "dist")).Path
  $archive = [System.IO.Compression.ZipFile]::Open($zip, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    Get-ChildItem $dist -Recurse -File | ForEach-Object {
      $entry = $_.FullName.Substring($dist.Length + 1).Replace("\", "/")
      [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $entry) | Out-Null
    }
  } finally { $archive.Dispose() }
  $assets = @($zip)
  $apkFile = Join-Path $outDir "pingu-$version.apk"
  if ($Apk) { $assets += $apkFile }

  Step "Commit wersji i push"
  git commit app/package.json app/package-lock.json -m "Wersja $version" | Out-Null
  git push
  if ($LASTEXITCODE -ne 0) { throw "git push nie powiódł się (zrób git pull i spróbuj ponownie)" }

  Step "GitHub Release v$version"
  $notes = if ($Apk) {
    "Nowe APK + aktualizacja interfejsu. Zainstaluj APK na telefonie."
  } else {
    "Aktualizacja interfejsu: aplikacja pobierze ją sama w tle."
  }
  gh release create "v$version" @assets --title "Pingu $version" --notes $notes --target main
  if ($LASTEXITCODE -ne 0) { throw "gh release create nie powiódł się" }
  Write-Host "`nGotowe: v$version" -ForegroundColor Green
} finally { Pop-Location }
