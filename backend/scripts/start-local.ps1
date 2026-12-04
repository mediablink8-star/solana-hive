$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "import-user-environment.ps1")

$BackendRoot = Split-Path -Parent $PSScriptRoot
$RepoRoot = Split-Path -Parent $BackendRoot
$Port = 4000
$Node = Get-Command node -ErrorAction SilentlyContinue
if (-not $Node) { throw "Node.js 20+ is required. Install Node.js, reopen PowerShell, and retry." }
$NodeVersion = [version]((& $Node.Source --version).TrimStart('v'))
if ($NodeVersion -lt [version]'20.0') { throw "Node.js 20+ is required; found $NodeVersion." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "npm is required. Reinstall Node.js with npm and retry." }
$DataRoot = if ($env:DATA_DIR) { $env:DATA_DIR } else { Join-Path $env:LOCALAPPDATA "SolanaHive\data" }

if ([string]::IsNullOrWhiteSpace($env:API_SECRET) -or $env:API_SECRET.Length -lt 32) {
  throw "API_SECRET is missing or too short. Set it in your Windows user environment; this script will not display it."
}
if ([string]::IsNullOrWhiteSpace($env:OPENBOT_RELAY_KEY) -or $env:OPENBOT_RELAY_KEY.Length -lt 32) {
  throw "OPENBOT_RELAY_KEY is missing or too short. Set the same relay key used by your local OpenBot worker."
}

New-Item -ItemType Directory -Force -Path $DataRoot | Out-Null
if (-not $env:DB_FILE) { $env:DB_FILE = Join-Path $DataRoot "solana_hive.json" }
$env:DATA_DIR = $DataRoot
$env:HOST = "127.0.0.1"
$env:PORT = [string]$Port

$Listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
if ($Listener) {
  throw "Port $Port is already in use by process $($Listener.OwningProcess). Inspect that process before starting another backend; this script will not stop it."
}

Write-Host "Starting Solana Hive backend on http://127.0.0.1:$env:PORT"
Write-Host "Database path: $env:DB_FILE"
Write-Host "API and relay credentials are configured (values hidden)."
if ($env:SOLANA_HIVE_PERSISTENT_STORAGE_CONFIRMED -ne "true") {
  Write-Warning "Persistent storage is not attested. Paper entries will remain blocked until restart recovery is tested and explicitly confirmed."
}

Set-Location $BackendRoot
if (-not (Test-Path (Join-Path $BackendRoot "node_modules"))) {
  throw "Backend dependencies are missing. From the repository root run: npm ci --prefix backend"
}
npm start
if ($LASTEXITCODE -ne 0) { throw "Backend exited with code $LASTEXITCODE. Check the message above and verify DB_FILE permissions." }
