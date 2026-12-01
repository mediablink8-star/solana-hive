# OpenBot integration contract

## Non-negotiable ownership

Solana Hive must use the user's existing OpenBot installation and existing agent team. Do not create a second set of LLM agents inside the Solana Hive backend.

OpenBot is responsible for:
- Solana token searching and opportunity discovery.
- Token, wallet, narrative and market analysis.
- Strategy formation and agent-to-agent deliberation.
- Trade proposals and the Execution Trader's requested paper actions.

Solana Hive is responsible for:
- Persisting the authoritative portfolio, positions, ledger and audit trail.
- Providing market-data snapshots and portfolio context to OpenBot.
- Enforcing hard risk limits independently of agent recommendations.
- Rejecting stale, malformed, duplicate or unsafe trade requests.
- Executing paper trades and reporting the resulting state to OpenBot.
- Exposing agent activity and decisions to the web dashboard.

OpenBot recommendations are never sufficient authority to bypass backend risk controls.

## Existing OpenBot team to preserve

The current installation is understood to contain Jarvis plus these eight specialists:
1. Token Scout
2. Rug Detector
3. Technical Analyst
4. Social Intelligence
5. Strategy Analyst
6. Risk Manager
7. Execution Trader
8. Portfolio Manager

Preserve the user's current agent identities, prompts, group-chat configuration and independent-agent mode. Do not rename, replace, duplicate or silently add agents.

## Deployment topology

The bridge runs on the user's Windows PC alongside OpenBot. It should make outbound HTTPS requests to the deployed Solana Hive API; do not expose the Windows PC to inbound internet traffic.

Expected flow:

`OpenBot agents <-> Windows bridge <-> authenticated Solana Hive API <-> dashboard`

The bridge must reconnect with bounded exponential backoff, use request IDs/idempotency keys, report its health, and never log secrets or wallet credentials.

## Security and execution policy

- Paper trading remains the only enabled execution mode.
- No live wallet signing, private keys or mainnet transaction submission may be added as part of this integration.
- The backend re-evaluates every trade proposal against current market data, storage health, kill switch, exposure, loss limits, position limits and price freshness.
- The backend is the final veto authority even if OpenBot's Risk Manager approves.
- Trade requests must be idempotent and have an auditable decision trail.
- Use a dedicated bridge credential rather than reusing a browser-exposed secret. Store it only in the Windows bridge environment and backend secret store.
- Reject replayed, expired and duplicate events.

## Event envelope (proposed)

The bridge should normalize OpenBot messages into this envelope before sending them to the backend:

```json
{
  "eventId": "uuid",
  "occurredAt": "ISO-8601 timestamp",
  "agent": "Token Scout",
  "agentId": "existing OpenBot agent identifier",
  "type": "status | finding | decision | trade_proposal | error",
  "taskId": "OpenBot task or group-chat correlation ID",
  "mint": "optional Solana mint",
  "status": "idle | searching | analyzing | waiting | trading | error",
  "recommendation": "BUY | HOLD | REJECT",
  "confidence": 0,
  "summary": "short finding",
  "evidence": [],
  "payload": {}
}
```

This is a proposed adapter contract, not a claim about OpenBot's native output schema. The Windows bridge must map the actual OpenBot API/CLI output into this envelope once that interface is inspected.

## Integration blockers to resolve before implementing the Windows adapter

The OpenBot local API/webhook and the two files in its local `servers` directory have not yet been inspected. The CLI has previously reported that OpenBot is not running or that no agent has Local scripts enabled. Therefore, do not guess an undocumented endpoint, invent agent IDs, or claim that a bridge is connected.

Before writing the process adapter, inspect the user's two OpenBot server configuration files and confirm:
- The supported local request/response interface.
- How to address each existing agent or the group chat.
- Whether tasks can be submitted and awaited programmatically.
- The exact response format and event mechanism.
- How OpenBot exposes tool activity and task completion.

## Acceptance criteria

The integration is not complete until:
1. The bridge discovers and identifies the existing Jarvis and eight specialists without creating duplicates.
2. OpenBot-originated findings and status changes appear in the dashboard with timestamps and source attribution.
3. Search/analysis tasks can be dispatched to the existing OpenBot team and correlated to their responses.
4. Trade proposals are routed through backend risk validation and paper execution only.
5. Duplicate/replayed events and trade intents are safely rejected.
6. Restarting either the bridge or backend does not corrupt portfolio state or duplicate trades.
7. Bridge disconnects and stale agent data are clearly shown in the UI.
8. Automated tests cover authentication, validation, idempotency, risk vetoes and recovery.
