# SOLANA HIVE backend deployment notes

## Persistent state on Render

The backend stores its state in a JSON file. On Render, attach a persistent disk to the backend service and mount it at `/var/data`, then set:

- `DATA_DIR=/var/data`
- `CORS_ORIGINS=https://YOUR-FRONTEND-DOMAIN`

You can list multiple allowed browser origins in `CORS_ORIGINS`, separated by commas. If `CORS_ORIGINS` is unset, the API keeps wildcard CORS for local development/compatibility; set it in production.

The backend also accepts `DB_FILE` as an explicit database-file path. `DB_FILE` takes precedence over `DATA_DIR`.

A persistent disk is required if the JSON state must survive service replacement/redeploys. This file-backed store is suitable only for a single backend instance; do not scale the service horizontally. Move to managed PostgreSQL before multi-instance production use.

## Current safety boundaries

- `/analysis-cycle` returns `503 AGENT_ENGINE_NOT_CONFIGURED` rather than inventing agent decisions. Connect a real agent runtime before enabling analysis.
- Paper-trading order inputs are validated against balance, configured allocation, available token price, and remaining position quantity.
- Paper-trading endpoints are still not an authenticated user-facing trading API. Keep the service private/restricted until authentication and authorization are implemented.
- This backend does not execute real Solana transactions. Do not add wallet signing or real-money execution until independent security and accounting reviews are complete.

## Frontend environment

Set these variables in the Vercel project:

- `NEXT_PUBLIC_API_URL=https://solana-hive-api.onrender.com`
- `NEXT_PUBLIC_WS_URL=wss://solana-hive-api.onrender.com`

The frontend now reads these values at build time and falls back to the Render API host.
