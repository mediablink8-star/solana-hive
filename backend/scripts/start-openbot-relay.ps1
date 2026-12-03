$ErrorActionPreference = "Stop"

$BackendRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($env:OPENBOT_RELAY_KEY) -or $env:OPENBOT_RELAY_KEY.Length -lt 32) {
  throw "OPENBOT_RELAY_KEY is missing or too short. Set it in your Windows user environment; this script will not display it."
}

# The relay and backend run on the same PC. Never point this worker at a Render service.
$env:BACKEND_API_URL = "http://127.0.0.1:4000"

Write-Host "Starting OpenBot relay against the local Solana Hive backend."
Write-Host "Relay credentials are configured (value hidden)."
Set-Location $BackendRoot
if (-not (Test-Path (Join-Path $BackendRoot "node_modules"))) {
  throw "Backend dependencies are missing. From the repository root run: npm ci --prefix backend"
}
npm run openbot:relay
