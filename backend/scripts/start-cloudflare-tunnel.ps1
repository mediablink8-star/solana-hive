$ErrorActionPreference = "Stop"

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  throw "cloudflared is not installed. Install Cloudflare Tunnel for Windows, then reopen PowerShell."
}

Write-Host "Creating a temporary HTTPS tunnel to the loopback-only backend."
Write-Host "Keep this terminal open. Copy the generated trycloudflare.com URL into Vercel as BACKEND_API_URL."
Write-Warning "The URL changes when the quick tunnel restarts. Never share API_SECRET or OPENBOT_RELAY_KEY."
cloudflared tunnel --url http://127.0.0.1:4000
