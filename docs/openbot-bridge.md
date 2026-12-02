# OpenBot bridge contract

Solana Hive does not run simulated agents. OpenBot is the only source of strategy and trade decisions. The backend supplies market/portfolio context, validates the submitted decision, enforces risk limits, and records paper execution.

## Backend environment

Set these variables on the Render backend:

- `API_SECRET`: existing dashboard/backend API secret (at least 32 characters).
- `OPENBOT_BRIDGE_SECRET`: a separate random secret of at least 32 characters. Use this only in the local Windows bridge; never put it in browser code.
- `OPENBOT_COORDINATOR_ID`: exact OpenBot coordinator ID. Defaults to `jarvis`.
- `DATA_DIR`: path to the Render persistent-disk mount used for the JSON database.
- `DURABLE_STORAGE_CONFIRMED=1`: set only after the Render disk is mounted at `DATA_DIR`; otherwise the readiness API correctly reports durable storage as unconfirmed.

The OpenBot endpoints accept `OPENBOT_BRIDGE_SECRET` as a Bearer token. Dashboard endpoints continue to use `API_SECRET`.

## Protocol

Base URL: `https://solana-hive-api.onrender.com`

1. Start the hive from the dashboard using `POST /agents/start`. This enables task dispatch; it does not pretend the local agents are connected.
2. The local bridge sends `POST /openbot/heartbeat` every 15 seconds:

   ```json
   { "agentId": "jarvis" }

   While processing a task, include its ID to renew the two-minute task lease:

   ```json
   { "agentId": "jarvis", "taskId": "<claimed-task-id>" }
   ```
   ```

3. The bridge polls `GET /openbot/tasks/next?agentId=jarvis`. A returned task contains the verified market snapshot, backend risk-screen output, and portfolio constraints. Claimed tasks have a two-minute lease and become available again if the bridge disappears.
4. The local OpenBot coordinator discusses the task with its eight specialist agents and posts one final result to `POST /openbot/tasks/{taskId}/result`.

Example result:

```json
{
  "agentId": "jarvis",
  "recommendation": "HOLD",
  "confidence": 72,
  "rationale": "Wait for stronger buy pressure and verified holder distribution.",
  "proposedTradeSol": 0,
  "votes": [
    { "agent": "Token Scout", "role": "token_scout", "evidence": ["Add source-specific observations or explicitly state which evidence is unavailable."], "recommendation": "HOLD", "confidence": 70, "findings": "..." },
    { "agent": "Rug Detector", "role": "rug_detector", "evidence": ["Add source-specific observations or explicitly state which evidence is unavailable."], "recommendation": "HOLD", "confidence": 80, "findings": "..." },
    { "agent": "Technical Analyst", "role": "technical_analyst", "evidence": ["Add source-specific observations or explicitly state which evidence is unavailable."], "recommendation": "HOLD", "confidence": 65, "findings": "..." },
    { "agent": "Social Intelligence", "role": "social_intelligence", "evidence": ["Add source-specific observations or explicitly state which evidence is unavailable."], "recommendation": "HOLD", "confidence": 40, "findings": "..." },
    { "agent": "Strategy Analyst", "role": "strategy_analyst", "evidence": ["Add source-specific observations or explicitly state which evidence is unavailable."], "recommendation": "HOLD", "confidence": 72, "findings": "..." },
    { "agent": "Risk Manager", "role": "risk_manager", "evidence": ["Add source-specific observations or explicitly state which evidence is unavailable."], "recommendation": "HOLD", "confidence": 90, "findings": "..." },
    { "agent": "Execution Trader", "role": "execution_trader", "evidence": ["Add source-specific observations or explicitly state which evidence is unavailable."], "recommendation": "HOLD", "confidence": 60, "findings": "..." },
    { "agent": "Portfolio Manager", "role": "portfolio_manager", "evidence": ["Add source-specific observations or explicitly state which evidence is unavailable."], "recommendation": "HOLD", "confidence": 75, "findings": "..." }
  ]
}
```

The result must contain exactly one vote for each listed role. Each vote needs non-empty `findings` and at least one `evidence` item; when a data source is unavailable, state that explicitly instead of inventing a signal. Recommendations are `BUY`, `HOLD`, or `REJECT`. A final BUY requires Jarvis confidence of at least 65, Risk Manager confidence of at least 60 without a REJECT, and Execution Trader confidence of at least 65 with a BUY.

## Order authorization

A BUY is only eligible for paper execution when all of the following hold:

- The final OpenBot coordinator recommendation is BUY.
- The Risk Manager vote is not REJECT.
- The Execution Trader vote is BUY.
- The backend hard-risk screen does not issue a REJECT.
- The market price is still fresh.
- OpenBot dispatch is enabled and the kill switch is off.
- The requested SOL amount is positive and within the configured balance, allocation, and trade-size limits.
- Daily/weekly loss and portfolio exposure limits have not been breached.

The backend records all eight votes and the final coordinator decision. It does not call a live Solana swap API. Direct `POST /paper-trade` requests are disabled; the authenticated OpenBot result pipeline is the only order entry path.

## Important integration boundary

This API contract is the server side of the bridge. It does not claim that a local OpenBot runtime is already connected. The local Windows adapter must call these endpoints and invoke the actual OpenBot coordinator using the runtime's supported interface. The local OpenBot HTTP/CLI interface must be verified before writing that adapter; do not assume an undocumented endpoint or command.
