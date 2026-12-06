# Forex foundation — Phase 1

An isolated FX domain is added without changing Solana execution modules or the frontend.

Included:
- EUR/USD, GBP/USD, USD/JPY and AUD/USD instrument definitions.
- Bid/ask quote normalization with stale, future and crossed-quote rejection.
- Eight-decimal fixed-point arithmetic for P&L, pip distance, margin and commissions.
- Deterministic position sizing and risk authorization.
- Paper broker simulation with bid/ask execution, slippage, commissions, margin checks and idempotency.
- Authenticated API endpoints for forex status, instruments, quote validation and risk preview.

Safety limitations:
- No live broker API, live credentials or live-order route.
- OANDA v20 practice-only market-data adapter is available when OANDA practice API credentials are configured. It never targets the live OANDA host and contains no order-submission methods.
- No durable forex account/ledger integration; unattended paper trading is not enabled. Backtesting is research-only and does not establish a profitable edge. Configure OANDA practice credentials only: OANDA_ACCESS_TOKEN and OANDA_ACCOUNT_ID. The adapter uses the fixed practice REST host.
- Risk preview is advisory and does not create an order.
- Existing Solana agent roster, OpenBot contracts, frontend and Solana paper trading remain unchanged.

Run tests from backend: npm test

Next: integrate a supported market-data provider, persistent forex account/ledger, restart reconciliation, session/calendar services, versioned strategy engine, walk-forward backtesting and JARVIS/OpenBot workflow.
