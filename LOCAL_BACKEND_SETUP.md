# Solana Hive: local backend + Vercel + OpenBot

This deployment keeps one authoritative backend on the Windows PC. Vercel hosts only the Next.js dashboard. OpenBot runs locally and talks to the backend over loopback. This is paper-trading infrastructure only; live execution remains disabled.

## Topology

- Vercel: frontend and same-origin HTTP proxy.
- Windows PC: Express API, scanner, risk engine, JSON database and paper executor.
- OpenBot: local agent runtime and relay worker.
- Cloudflare Quick Tunnel: temporary HTTPS path from Vercel's server-side proxy to the PC's loopback API.

Do not run the Vercel frontend against a Render backend while the local backend is authoritative.

## One-time Windows setup

1. Install Node.js 20 or newer.
2. Install Cloudflare Tunnel (`cloudflared`) for Windows.
3. Ensure these Windows user environment variables exist. Never paste their values into chat:
   - `API_SECRET` (32+ characters; same value used by the Vercel server environment variable `BACKEND_API_SECRET`)
   - `OPENBOT_RELAY_KEY` (32+ characters; same value used by the backend and local relay worker)
   - Optional `DATA_DIR` (defaults to `%LOCALAPPDATA%\SolanaHive\data`)
   - Optional `DB_FILE` (defaults to `%DATA_DIR%\solana_hive.json`)
4. From the repository root, run `npm ci --prefix backend` once.

## Each time you start Solana Hive

Open three PowerShell terminals from the repository root:

Terminal 1 — backend:

```powershell
.\backend\scripts\start-local.ps1
```

Terminal 2 — OpenBot relay:

```powershell
.\backend\scripts\start-openbot-relay.ps1
```

Terminal 3 — HTTPS tunnel:

```powershell
.\backend\scripts\start-cloudflare-tunnel.ps1
```

Keep all three terminals open. The relay uses `http://127.0.0.1:4000` only. The backend binds to loopback and is not directly exposed on the LAN.

## Vercel environment

Set these server-side environment variables in the Vercel project:

- `BACKEND_API_URL` = the HTTPS `https://....trycloudflare.com` URL printed by the tunnel (no trailing slash).
- `BACKEND_API_SECRET` = the exact same secret as the backend's `API_SECRET`.

Apply to the Production environment only when ready to switch the live dashboard. Preview can be configured first for testing. Do not create a `NEXT_PUBLIC_*` variable for either secret.

The Next.js proxy now requires an explicit `BACKEND_API_URL`; it no longer silently falls back to the old Render API.

## Persistence and paper-trading gate

The backend defaults to `127.0.0.1`, uses the configured local data directory, and reports a storage write/read probe. That probe alone does not prove restart recovery.

Keep `SOLANA_HIVE_PERSISTENT_STORAGE_CONFIRMED` unset (or false) until:
1. The backend has written its database to the intended local data directory.
2. You stop and restart the backend.
3. The existing positions, ledger, decisions and configuration load correctly.
4. You verify that the database file is on a disk that remains available after Windows restarts.

Only then explicitly set `SOLANA_HIVE_PERSISTENT_STORAGE_CONFIRMED=true` in the Windows user environment and restart the backend. The paper executor still requires valid fresh market data, risk approval and a completed OpenBot consensus. The trading kill switch defaults to paused.

## Current limitations

- Cloudflare Quick Tunnel URLs are temporary and change when the tunnel is recreated. Vercel's `BACKEND_API_URL` must be updated after a URL change. A stable named tunnel requires a Cloudflare account and domain.
- If Windows sleeps, shuts down, loses power or loses internet, scanning and OpenBot decisions stop. Disable sleep while the paper-trading experiment runs.
- The frontend uses authenticated HTTP polling. WebSocket push is deliberately disabled because the existing Next.js HTTP proxy does not forward WebSocket upgrades.
- This is not a production-grade 24/7 host. Treat it as a local paper-trading validation setup, not an always-on service.
- Do not enable live trading or connect a funded wallet.
