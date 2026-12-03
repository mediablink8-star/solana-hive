$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$BackendDir = Join-Path $RepoRoot "backend"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js 20+ is required." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "npm is required." }

if (-not (Test-Path (Join-Path $BackendDir "node_modules"))) {
  Write-Host "Installing backend dependencies..."
  npm ci --prefix $BackendDir
  if ($LASTEXITCODE -ne 0) { throw "Backend dependency installation failed." }
}

$Scripts = @(
  (Join-Path $BackendDir "scripts\start-local.ps1"),
  (Join-Path $BackendDir "scripts\start-openbot-relay.ps1"),
  (Join-Path $BackendDir "scripts\start-cloudflare-tunnel.ps1")
)
foreach ($Script in $Scripts) {
  Start-Process -FilePath "powershell.exe" -ArgumentList @(
    "-NoExit", "-ExecutionPolicy", "Bypass", "-File", $Script
  ) -WorkingDirectory $RepoRoot
  Start-Sleep -Milliseconds 700
}
Write-Host "Started backend, OpenBot relay and Cloudflare tunnel terminals."
Write-Host "Keep all three windows open. The tunnel window prints the HTTPS URL Vercel needs."
