# Wysyła testową ramkę na kanał Realtime przez REST, tak jak zrobi to ESP32.
# Użycie (PowerShell):
#   .\send.ps1 -Url https://xxxx.supabase.co -Key sb_publishable_... -Topic live-test -Count 20
param(
  [Parameter(Mandatory)] [string]$Url,
  [Parameter(Mandatory)] [string]$Key,
  [string]$Topic = "live-test",
  [int]$Count = 10,
  [int]$IntervalMs = 220
)

# Ten sam endpoint i format co w firmware (uplink.cpp).
$endpoint = "$Url/realtime/v1/api/broadcast"
for ($i = 0; $i -lt $Count; $i++) {
  $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $x = [int](800 * [Math]::Sin($i / 5))
  $frame = @{ t = $t; c = @(, @($x, 1800, 10)) }
  $body = @{ messages = @(@{ topic = $Topic; event = "frame"; payload = $frame }) } | ConvertTo-Json -Compress -Depth 6
  $sw = [Diagnostics.Stopwatch]::StartNew()
  try {
    $r = Invoke-WebRequest -Method Post -Uri $endpoint -Body $body -ContentType "application/json" `
      -Headers @{ apikey = $Key } -UseBasicParsing
    Write-Host ("{0,2}: HTTP {1}, {2} ms, {3}" -f $i, $r.StatusCode, $sw.ElapsedMilliseconds, $body)
  } catch {
    Write-Host ("{0,2}: BŁĄD {1}" -f $i, $_.Exception.Message) -ForegroundColor Red
  }
  Start-Sleep -Milliseconds $IntervalMs
}
