$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "import-user-environment.ps1")

$BackendRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($env:OPENBOT_RELAY_KEY) -or $env:OPENBOT_RELAY_KEY.Length -lt 32) {
  throw "OPENBOT_RELAY_KEY is missing or too short. Set it in your Windows user environment; this script will not display it."
}

# The relay and backend run on the same PC. Never point this worker at a Render service.
$env:BACKEND_API_URL = "http://127.0.0.1:4000"

$BackendReady = $false
try {
  $Health = Invoke-RestMethod -Uri "$env:BACKEND_API_URL/health" -TimeoutSec 3
  $BackendReady = $Health.status -eq "ok" -and $Health.storageWritable -eq $true
} catch { }
if (-not $BackendReady) {
  throw "The local backend health check failed. Start backend/scripts/start-local.ps1 and confirm http://127.0.0.1:4000/health reports status=ok before starting the relay."
}

Write-Host "Starting OpenBot relay against the local Solana Hive backend."
Write-Host "Relay credentials are configured (value hidden)."
Set-Location $BackendRoot
if (-not (Test-Path (Join-Path $BackendRoot "node_modules"))) {
  throw "Backend dependencies are missing. From the repository root run: npm ci --prefix backend"
}
npm run openbot:relay
if ($LASTEXITCODE -ne 0) { throw "OpenBot relay stopped with code $LASTEXITCODE. Confirm the OpenBot runtime is running and its loopback automation files are available." }
