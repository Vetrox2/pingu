# Generuje trzy losowe sekrety Pingu. Uruchom w PowerShellu:
#   powershell -ExecutionPolicy Bypass -File tools\gen-secrets.ps1
# Zapisz wynik w menedżerze haseł. Nie wrzucaj go do repo.
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
function New-Code([int]$bytes) {
  $b = New-Object byte[] $bytes
  $rng.GetBytes($b)
  ($b | ForEach-Object { $_.ToString("x2") }) -join ""
}
Write-Host "ACCESS_CODE=$(New-Code 16)"
Write-Host "RADAR_CODE=$(New-Code 24)"
Write-Host "CRON_SECRET=$(New-Code 24)"
