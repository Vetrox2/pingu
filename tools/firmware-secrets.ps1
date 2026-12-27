# Tworzy firmware/pingu/secrets.h z tego, co już masz:
#   app/.env.local  -> VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY
#   supabase/.env   -> RADAR_CODE
# Pyta tylko o Wi-Fi (2,4 GHz). Plik jest w .gitignore.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

function Read-EnvFile($path) {
  $map = @{}
  if (-not (Test-Path $path)) { throw "Brak pliku $path" }
  foreach ($line in Get-Content $path) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
      $map[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
    }
  }
  return $map
}

$app = Read-EnvFile (Join-Path $root "app\.env.local")
$sb = Read-EnvFile (Join-Path $root "supabase\.env")
$url = $app["VITE_SUPABASE_URL"]; $key = $app["VITE_SUPABASE_PUBLISHABLE_KEY"]; $code = $sb["RADAR_CODE"]
if (-not $url -or -not $key) { throw "W app\.env.local brakuje VITE_SUPABASE_URL albo VITE_SUPABASE_PUBLISHABLE_KEY" }
if (-not $code) { throw "W supabase\.env brakuje RADAR_CODE" }

function Esc($s) { return $s.Replace('\', '\\').Replace('"', '\"') }

$nets = @()
Write-Host "Sieci Wi-Fi dla radaru (tylko 2,4 GHz). Pusta nazwa kończy listę."
while ($true) {
  $ssid = Read-Host "Nazwa sieci $($nets.Count + 1)"
  if (-not $ssid) { break }
  $sec = Read-Host "Hasło do $ssid" -AsSecureString
  $pass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
  $nets += "  {`"$(Esc $ssid)`", `"$(Esc $pass)`"}, \"
}
if ($nets.Count -eq 0) { throw "Podaj przynajmniej jedną sieć Wi-Fi" }

$out = Join-Path $root "firmware\pingu\secrets.h"
$body = @"
// Wygenerowane przez tools/firmware-secrets.ps1 (npm run firmware:secrets). Nie commituj.
#pragma once

#define WIFI_NETWORKS { \
$($nets -join "`n")
}

#define SUPABASE_URL "$(Esc $url)"
#define SUPABASE_PUBLISHABLE_KEY "$(Esc $key)"
#define RADAR_CODE "$(Esc $code)"
"@
[IO.File]::WriteAllText($out, $body, (New-Object Text.UTF8Encoding($false)))
Write-Host "Zapisano $out ($($nets.Count) sieci). Teraz otwórz firmware\pingu\pingu.ino w Arduino IDE i kliknij Upload."
git -C $root check-ignore -q $out
if ($LASTEXITCODE -ne 0) { Write-Warning "secrets.h NIE jest ignorowany przez git! Nie commituj go." }
