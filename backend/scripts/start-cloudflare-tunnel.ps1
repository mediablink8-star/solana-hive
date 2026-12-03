$ErrorActionPreference = "Stop"

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    throw "cloudflared and winget are unavailable. Install Cloudflare Tunnel for Windows, then retry."
  }
  Write-Host "Installing Cloudflare Tunnel for Windows..."
  winget install --id Cloudflare.cloudflared --exact --silent --accept-package-agreements --accept-source-agreements
  if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
    throw "Cloudflare Tunnel was installed. Close and reopen PowerShell, then run this script again."
  }
}

Write-Host "Creating a temporary HTTPS tunnel to the loopback-only backend."
Write-Host "Keep this terminal open. Copy the generated trycloudflare.com URL into Vercel as BACKEND_API_URL."
Write-Warning "The URL changes when the quick tunnel restarts. Never share API_SECRET or OPENBOT_RELAY_KEY."
cloudflared tunnel --url http://127.0.0.1:4000
