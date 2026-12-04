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
   - `OPENBOT_CHAT_ACCESS_KEY` (32+ characters; separate from both keys above, used only by Team Comms chat)
   - Optional `DATA_DIR` (defaults to `%LOCALAPPDATA%\SolanaHive\data`)
   - Optional `DB_FILE` (defaults to `%DATA_DIR%\solana_hive.json`)
4. From the repository root, run `npm ci --prefix backend` once.

Market history and token checks use the public RugCheck and GeckoTerminal endpoints. They do not require a provider key in the current implementation; public rate limits and coverage apply. Provider failure is reported as unavailable (or marked stale only when a previously fetched cache entry exists). No price series is generated from spot observations.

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

To open all services with readiness checks, run:

```powershell
.\backend\scripts\start-all-local.ps1
```

This opens separate backend and relay terminals, waits for backend health and for `GET /openbot/health` to report the relay configured and connected, and only then opens the tunnel terminal. Relay readiness does not depend on `OPENBOT_CHAT_ACCESS_KEY`; Team Comms chat does.

## Market data endpoints

- `GET /score/:mint/security` returns `{ security }` with `ok`, `stale`, or `unavailable` status. RugCheck reports are cached in memory for 10 minutes. A stale report is returned only after a prior successful fetch; missing fields remain unknown.
- `GET /chart/:mint?tf=5m` returns real GeckoTerminal OHLCV candles. Supported `tf` values are `1m`, `5m`, `15m`, `1h`, `4h`, and `1d`. The backend resolves a pool from the token's pool list and selects the matching pool with the highest reported liquidity, using 24-hour volume as a tie-breaker. Chart responses are cached for one minute and pool lookups for ten minutes.
- Empty candle arrays and `unavailable: true` mean the provider has no usable pool/history. Cached candles returned after an upstream failure carry `stale: true`. No synthetic candles or current-price snapshots are used.
- Invalid mint addresses or unsupported timeframes return HTTP 400. Provider limits, timeouts, missing reports, and malformed payloads never count as a security pass.

The upstream endpoint contracts follow the [RugCheck token report API](https://api.rugcheck.xyz/swagger/index.html) and [GeckoTerminal public API](https://api.geckoterminal.com/docs/index.html). GeckoTerminal's public API is rate-limited; if limits are insufficient, configure a supported paid plan through a future server-side provider change. Never put provider credentials in `NEXT_PUBLIC_*` variables.

## Vercel environment

Set these server-side environment variables in the Vercel project:

- `BACKEND_API_URL` = the HTTPS `https://....trycloudflare.com` URL printed by the tunnel (no trailing slash).
- `BACKEND_API_SECRET` = the exact same secret as the backend's `API_SECRET`.

Apply to the Production environment only when ready to switch the live dashboard. Preview can be configured first for testing. Do not create a `NEXT_PUBLIC_*` variable for either secret.

The Next.js proxy now requires an explicit `BACKEND_API_URL`; it no longer silently falls back to the old Render API.

Do not add `OPENBOT_CHAT_ACCESS_KEY` to Vercel. Enter that separate key in the Team Comms panel when using chat; the browser sends it as `X-OpenBot-Chat-Key`, and the same value must be configured in the Windows backend environment. The local relay uses `OPENBOT_RELAY_KEY` instead.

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
- RugCheck and GeckoTerminal are third-party services. If either is unavailable or has not indexed a mint, the app displays unavailable data; no report is inferred from scanner scores.
- The status of OpenBot is established by its relay heartbeat. This guide does not claim that a runtime is connected until the backend reports a current heartbeat.
- This is not a production-grade 24/7 host. Treat it as a local paper-trading validation setup, not an always-on service.
- Do not enable live trading or connect a funded wallet.
