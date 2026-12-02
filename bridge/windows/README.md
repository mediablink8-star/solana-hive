# Solana Hive — Windows OpenBot bridge

This adapter connects the Render Solana Hive backend to the verified local OpenBot automation API. It uses Node.js built-ins only; no third-party packages are required.

## Safety model

- Contacts the eight specialists individually and waits for real completed deliveries.
- Asks Jarvis to synthesize those eight returned votes.
- Never invents missing votes. Invalid or missing specialist output fails the task.
- Never executes a swap or calls a wallet. Backend risk checks and paper-order authorization remain authoritative.
- Uses a separate bridge secret; the OpenBot automation token is read locally and never printed.
- Claims one backend task at a time and renews its two-minute lease every 15 seconds.

## Requirements

- Windows with Node.js 20+.
- OpenBot running locally.
- Local scripts enabled for Jarvis and all eight specialist agents.
- Backend integration PR deployed to Render.
- Render environment variables configured as below.

## Configure Render

Set these variables on the Render backend service:

- OPENBOT_BRIDGE_SECRET: a new random secret of at least 32 characters. Use the same value in the local .env.
- OPENBOT_COORDINATOR_ID=agent-06e5b684-397e-4185-b5ac-063f094c8e5d
- Keep the existing API_SECRET unchanged.
- DATA_DIR must point to the Render persistent disk mount.
- Set DURABLE_STORAGE_CONFIRMED=1 only after verifying the persistent disk is mounted and used by the backend.

Do not put OPENBOT_BRIDGE_SECRET in Vercel/frontend variables. Do not reuse the OpenBot automation token.

## Configure Windows

1. Download or clone this repository branch.
2. Open PowerShell in bridge\windows.
3. Run the secure setup helper:

       powershell -ExecutionPolicy Bypass -File .\\setup.ps1

   It creates .env if needed, generates a strong secret locally, stores it only in the git-ignored .env, and copies it to the clipboard. It does not print the secret.
4. In the Render backend service, paste the clipboard value into OPENBOT_BRIDGE_SECRET. Also set OPENBOT_COORDINATOR_ID to the exact Jarvis UUID shown above. Keep the existing API_SECRET unchanged.
5. Confirm OpenBot is running and all ten agents are exposed by Local scripts.

Default automation directory: %APPDATA%\OpenBot\automation. If different, set OPENBOT_AUTOMATION_DIR in .env.

## Verify

Run:

    npm test
    npm run check

The check verifies the local endpoint, all ten OpenBot identities, backend authentication and coordinator ID. It does not claim tasks or send agent messages.

If Render reports coordinator ID "jarvis", change OPENBOT_COORDINATOR_ID on Render to the exact Jarvis UUID above and redeploy.

## Start

Run:

    npm start

Keep the terminal open. The bridge sends heartbeats, polls the backend task queue, dispatches all eight specialists, waits for completed deliveries, asks Jarvis for synthesis, and submits the result.

Stop with Ctrl+C.

## First integration test

1. Start the bridge and confirm it verifies all ten agents and sends a backend heartbeat.
2. Start the agents from the Solana Hive dashboard. This enables dispatch; it does not itself create a trade.
3. Select one token with fresh, verified market data and use the dashboard's OpenBot analysis action.
4. Watch the terminal: one task should be claimed, eight specialist deliveries completed, Jarvis synthesis completed, and one result submitted.
5. Confirm the OpenBot status, decisions and task history show the result.

A HOLD or REJECT is a valid successful pipeline result. Do not loosen risk checks to force a BUY.

## Troubleshooting

- 401: local .env secret does not match Render OPENBOT_BRIDGE_SECRET.
- 403 coordinator mismatch: set Render OPENBOT_COORDINATOR_ID to the exact Jarvis ID.
- Missing local agent: enable Local scripts and rerun npm run check.
- 429: model-provider rate limit. The bridge retries transient send failures; persistent rate limits fail the task rather than fabricating a vote.
- Invalid specialist response: inspect that agent's OpenBot delivery. The bridge refuses partial or fabricated votes.
- 423: backend dispatch is paused; start agents from the dashboard.
- 409 stale market data: refresh market data and queue a new analysis task.

## Deployment boundary

This is a local Windows process. Render cannot reach the PC's loopback-only OpenBot endpoint. The Windows PC must remain online with OpenBot and the bridge running.
