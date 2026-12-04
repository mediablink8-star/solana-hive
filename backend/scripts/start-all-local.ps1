$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$BackendDir = Join-Path $RepoRoot "backend"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js 20+ is required. Install Node.js and reopen PowerShell." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "npm is required." }

if (-not (Test-Path (Join-Path $BackendDir "node_modules"))) {
  Write-Host "Installing backend dependencies..."
  npm ci --prefix $BackendDir
  if ($LASTEXITCODE -ne 0) { throw "Backend dependency installation failed." }
}

$PortCheck = Get-NetTCPConnection -State Listen -LocalPort 4000 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($PortCheck) {
  throw "Port 4000 is already in use by process $($PortCheck.OwningProcess). Inspect it before using the combined startup script; no process will be stopped."
}
if ([string]::IsNullOrWhiteSpace($env:API_SECRET) -or $env:API_SECRET.Length -lt 32) { throw "API_SECRET is missing or too short. Set it in your Windows user environment; this script will not display it." }
if ([string]::IsNullOrWhiteSpace($env:OPENBOT_RELAY_KEY) -or $env:OPENBOT_RELAY_KEY.Length -lt 32) { throw "OPENBOT_RELAY_KEY is missing or too short. Set it in your Windows user environment; this script will not display it." }
if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue) -and -not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "cloudflared and winget are unavailable. Install Cloudflare Tunnel before using combined startup." }

function Start-LocalTerminal([string]$Script) {
  Start-Process -FilePath "powershell.exe" -ArgumentList @(
    "-NoExit", "-ExecutionPolicy", "Bypass", "-File", $Script
  ) -WorkingDirectory $RepoRoot
}

Start-LocalTerminal (Join-Path $BackendDir "scripts\start-local.ps1")
$Ready = $false
for ($Attempt = 0; $Attempt -lt 30; $Attempt++) {
  Start-Sleep -Seconds 1
  try {
    $Health = Invoke-RestMethod -Uri "http://127.0.0.1:4000/health" -TimeoutSec 2
    if ($Health.status -eq "ok" -and $Health.storageWritable -eq $true) { $Ready = $true; break }
  } catch { }
}
if (-not $Ready) { throw "Backend did not become healthy within 30 seconds. Its terminal remains open for diagnosis; relay and tunnel terminals were not started." }

Start-LocalTerminal (Join-Path $BackendDir "scripts\start-openbot-relay.ps1")
Start-LocalTerminal (Join-Path $BackendDir "scripts\start-cloudflare-tunnel.ps1")
Write-Host "Opened separate backend, relay and tunnel terminals. Each terminal reports its own startup result."
Write-Host "The tunnel terminal prints the temporary HTTPS URL Vercel needs; relay connection is confirmed by backend health, not by opening the terminal."
