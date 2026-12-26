# Buduje APK aplikacji Pingu bez otwierania Android Studio i (opcjonalnie) wrzuca je jako GitHub Release.
# Uruchom z głównego folderu repo:
#   powershell -ExecutionPolicy Bypass -File tools\build-apk.ps1            # tylko APK
#   powershell -ExecutionPolicy Bypass -File tools\build-apk.ps1 -Release   # APK + GitHub Release (wymaga gh CLI)
# Wymaga: zainstalowanego Android Studio (JDK i SDK), app\.env.local, google-services.json w app\android\app.
param(
  [switch]$Release
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root "app"
$android = Join-Path $app "android"

function Step($msg) { Write-Host "`n== $msg ==" -ForegroundColor Cyan }

# JDK z Android Studio, jeśli JAVA_HOME nie jest ustawione
if (-not $env:JAVA_HOME) {
  $jbr = "C:\Program Files\Android\Android Studio\jbr"
  if (Test-Path $jbr) { $env:JAVA_HOME = $jbr } else { throw "Nie znaleziono JDK. Ustaw JAVA_HOME albo zainstaluj Android Studio." }
}
Write-Host "JAVA_HOME = $env:JAVA_HOME"

# SDK Androida
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
if (-not (Test-Path $sdk)) { throw "Nie znaleziono Android SDK w $sdk. Otwórz raz Android Studio i doinstaluj SDK." }
$env:ANDROID_HOME = $sdk

Push-Location $app
try {
  if (-not (Test-Path (Join-Path $app ".env.local"))) { throw "Brak app\.env.local (URL i klucz Supabase)." }

  Step "Budowanie aplikacji webowej"
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build nie powiódł się" }

  if (-not (Test-Path $android)) {
    Step "Pierwsze uruchomienie: npx cap add android"
    npx cap add android
    if ($LASTEXITCODE -ne 0) { throw "cap add android nie powiódł się" }
  }

  $gs = Join-Path $android "app\google-services.json"
  if (-not (Test-Path $gs)) {
    Write-Host "UWAGA: brak $gs. Bez niego nie włączaj powiadomień w aplikacji (aplikacja się wywali)." -ForegroundColor Yellow
  }

  # ścieżka do SDK dla Gradle
  $lp = Join-Path $android "local.properties"
  if (-not (Test-Path $lp)) { "sdk.dir=$($sdk -replace '\\', '\\')" | Out-File -Encoding ascii $lp }

  Step "Synchronizacja Capacitor"
  npx cap sync android
  if ($LASTEXITCODE -ne 0) { throw "cap sync nie powiódł się" }

  Step "Gradle: assembleDebug (pierwszy raz kilka minut)"
  Push-Location $android
  try {
    .\gradlew.bat assembleDebug
    if ($LASTEXITCODE -ne 0) { throw "Gradle nie zbudował APK" }
  } finally { Pop-Location }

  $version = (Get-Content (Join-Path $app "package.json") -Raw | ConvertFrom-Json).version
  $outDir = Join-Path $app "apk"
  New-Item -ItemType Directory -Force $outDir | Out-Null
  $apk = Join-Path $outDir "pingu-$version.apk"
  Copy-Item (Join-Path $android "app\build\outputs\apk\debug\app-debug.apk") $apk -Force
  Write-Host "`nAPK gotowe: $apk" -ForegroundColor Green

  if ($Release) {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
      Write-Host "Brak gh CLI. Wrzuć plik ręcznie: GitHub -> Releases -> Draft a new release -> przeciągnij APK." -ForegroundColor Yellow
    } else {
      $tag = "v$version-$(Get-Date -Format 'yyyyMMdd-HHmm')"
      Step "GitHub Release $tag"
      gh release create $tag $apk --title "Pingu $version" --notes "APK do instalacji na telefonie (wersja debug)." --prerelease
    }
  }
} finally { Pop-Location }
