$ErrorActionPreference = "Stop"
$envFile = Join-Path $PSScriptRoot ".env"
$exampleFile = Join-Path $PSScriptRoot ".env.example"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js is required. Install Node.js 20 or newer first."
}

if (-not (Test-Path $envFile)) {
    Copy-Item $exampleFile $envFile
}

$raw = Get-Content -LiteralPath $envFile -Raw
$match = [regex]::Match($raw, "(?m)^SOLANA_HIVE_BRIDGE_SECRET=(.*)$")
if (-not $match.Success) {
    throw "SOLANA_HIVE_BRIDGE_SECRET entry is missing from .env."
}

$secret = $match.Groups[1].Value.Trim()
if (-not $secret -or $secret.StartsWith("REPLACE_WITH_")) {
    $secret = (& node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('base64url'))").Trim()
    if ($LASTEXITCODE -ne 0 -or $secret.Length -lt 32) {
        throw "Could not generate a secure bridge secret with Node.js."
    }
    $raw = [regex]::Replace($raw, "(?m)^SOLANA_HIVE_BRIDGE_SECRET=.*$", "SOLANA_HIVE_BRIDGE_SECRET=$secret")
    Set-Content -LiteralPath $envFile -Value $raw -NoNewline -Encoding utf8
}

Set-Clipboard -Value $secret
Write-Host ""
Write-Host "Local bridge .env is ready."
Write-Host "A strong bridge secret has been copied to your clipboard."
Write-Host "In Render, set OPENBOT_BRIDGE_SECRET to the clipboard value."
Write-Host "Also set OPENBOT_COORDINATOR_ID to:"
Write-Host "agent-06e5b684-397e-4185-b5ac-063f094c8e5d"
Write-Host ""
Write-Host "Do not paste the secret into chat, GitHub, or Vercel."
Write-Host "The .env file is git-ignored."
