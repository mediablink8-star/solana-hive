# SOLANA HIVE backend deployment notes

## Required secrets and frontend proxy

The backend protects all HTTP API routes (except `/` and `/health`) with a shared bearer secret. Generate a long random value (at least 32 bytes) and set the exact same value in:

- Render backend: `API_SECRET`
- Vercel frontend: `BACKEND_API_SECRET`

Also set this server-only Vercel variable:

- `BACKEND_API_URL=https://solana-hive-api.onrender.com`

Do not use a `NEXT_PUBLIC_*` variable for the secret. The browser calls the same-origin Next.js proxy at `/api/backend/*`; the proxy adds the secret on the server. The frontend's `NEXT_PUBLIC_WS_URL` remains a public, read-only WebSocket endpoint.

Until both server-side variables and the Render secret are configured, HTTP API requests intentionally return 503/401 rather than leaving write endpoints open.

## Persistent state on Render

Attach a persistent disk to the backend service and mount it at `/var/data`, then set:

- `DATA_DIR=/var/data`
- `CORS_ORIGINS=https://YOUR-FRONTEND-DOMAIN`

The backend also accepts `DB_FILE` as an explicit database-file path. `DB_FILE` takes precedence over `DATA_DIR`.

A persistent disk is required if JSON state must survive service replacement/redeploys. This file-backed store is single-instance only; do not scale horizontally. Move to managed PostgreSQL before multi-instance production use.

## Current safety boundaries

- `/analysis-cycle` returns `503 AGENT_ENGINE_NOT_CONFIGURED`; it does not invent agent decisions.
- Paper-trading order inputs are validated against balance, configured allocation, token price, and remaining position quantity.
- The WebSocket feed is read-only and currently unauthenticated. Do not send commands or secrets over it.
- This backend does not execute real Solana transactions. Do not add wallet signing or real-money execution until independent security and accounting reviews are complete.

## Frontend environment

Set these Vercel variables:

- `BACKEND_API_URL=https://solana-hive-api.onrender.com`
- `BACKEND_API_SECRET=<same value as Render API_SECRET>`
- `NEXT_PUBLIC_WS_URL=wss://solana-hive-api.onrender.com`

Do not set `NEXT_PUBLIC_API_URL`; HTTP requests use the same-origin server proxy.
