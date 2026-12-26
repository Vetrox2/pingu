# Test powiadomienia bez radaru: włącza Tryb poza domem i wysyła udawaną paczkę „ktoś chodzi”.
# Uruchom: npm run test:alert   (bierze kody z supabase\.env i URL z app\.env.local)
# Zostawia w bazie jedno krótkie testowe Nagranie.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

function Read-Env($path) {
  $vars = @{}
  if (-not (Test-Path $path)) { throw "Brak pliku $path" }
  foreach ($line in Get-Content $path) {
    if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$') { $vars[$Matches[1]] = $Matches[2].Trim('"') }
  }
  return $vars
}

$secrets = Read-Env (Join-Path $root "supabase\.env")
$appEnv = Read-Env (Join-Path $root "app\.env.local")
$base = "$($appEnv['VITE_SUPABASE_URL'].TrimEnd('/'))/functions/v1"

Write-Host "1/2 Włączam Tryb poza domem..."
Invoke-RestMethod "$base/app/settings" -Method Patch -ContentType "application/json" `
  -Headers @{ "x-access-code" = $secrets['ACCESS_CODE'] } -Body '{"away_mode":true}' | Out-Null

Write-Host "2/2 Wysyłam paczkę: osoba przez 1 s przed radarem..."
$start = (Get-Date).ToUniversalTime().AddSeconds(-2).ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
$body = "{`"fw`":`"test-alert`",`"rssi`":-50,`"uptime`":1,`"start`":`"$start`",`"dt`":500,`"s`":[[0,[[0,1500,20]]],[500,[[50,1450,20]]],[1000,[[100,1400,20]]]]}"
$r = Invoke-RestMethod "$base/device/batch" -Method Post -ContentType "application/json" `
  -Headers @{ "x-radar-code" = $secrets['RADAR_CODE'] } -Body $body
Write-Host "Serwer odpowiedział: $($r | ConvertTo-Json -Compress)"
Write-Host "`nZa kilka sekund na telefonie powinno przyjść „Ktoś jest w pokoju”. Stuknij -> To ja (wyłączy Tryb poza domem)." -ForegroundColor Green
Write-Host "Nie przyszło? Sprawdź tabelę alerts (wpis = backend działa) i logi funkcji device w panelu Supabase." -ForegroundColor DarkGray
