$ErrorActionPreference = "Stop"

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    throw "cloudflared and winget are unavailable. Install Cloudflare Tunnel for Windows, then retry."
  }
  Write-Host "Installing Cloudflare Tunnel for Windows..."
  winget install --id Cloudflare.cloudflared --exact --silent --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) { throw "Cloudflare Tunnel installation failed with code $LASTEXITCODE. Install cloudflared manually and retry." }
  if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
    throw "Cloudflare Tunnel was installed. Close and reopen PowerShell, then run this script again."
  }
}

try {
  $Health = Invoke-RestMethod -Uri "http://127.0.0.1:4000/health" -TimeoutSec 3
  if ($Health.status -ne "ok" -or $Health.storageWritable -ne $true) { throw "Backend health is not ready." }
} catch {
  throw "The local backend health check failed. Start backend/scripts/start-local.ps1 before opening the tunnel."
}

Write-Host "Creating a temporary HTTPS tunnel to the loopback-only backend."
Write-Host "Keep this terminal open. Copy the generated trycloudflare.com URL into Vercel as BACKEND_API_URL."
Write-Warning "The URL changes when the quick tunnel restarts. Never share API_SECRET or OPENBOT_RELAY_KEY."
cloudflared tunnel --url http://127.0.0.1:4000
if ($LASTEXITCODE -ne 0) { throw "Cloudflare Tunnel exited with code $LASTEXITCODE. Check cloudflared installation and network access." }
