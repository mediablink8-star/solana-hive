# Forex foundation — Phase 1

An isolated FX domain is added without changing Solana execution modules, the existing OpenBot agent identities/contracts, or the frontend.

## Included
- EUR/USD, GBP/USD, USD/JPY and AUD/USD instrument definitions.
- Bid/ask quote normalization with stale, future and crossed-quote rejection.
- Eight-decimal fixed-point arithmetic for P&L, pip distance, margin and commissions.
- Deterministic position sizing and risk authorization.
- Paper broker simulation with bid/ask execution, slippage, commissions, margin checks, quote-bound risk authorization and idempotency.
- OANDA v20 practice-only market-data adapter for quotes, quote-currency loss conversion factors and historical candles.
- Authenticated API endpoints for forex status, instruments, quote/candle data, quote validation and risk preview.
- DST-aware London/New York session metadata and weekend market-hours guard.
- Versioned EMA/ATR trend strategy and no-look-ahead backtesting. Signals use only candles available at the signal close; simulated entries occur at the next candle open. Bid/ask candles, slippage, commissions and conservative stop-first handling are modeled.
- Authenticated historical backtest endpoint for pairs whose quote currency matches the account currency.

## Safety limitations
- No live broker API, live credentials or live-order route.
- The OANDA adapter uses the fixed practice REST host and contains no order-submission methods.
- Configure OANDA practice credentials only: OANDA_ACCESS_TOKEN and OANDA_ACCOUNT_ID.
- No durable forex account/ledger integration; unattended paper trading is not enabled.
- Risk preview is advisory and does not create an order.
- Backtesting is research-only and does not establish a profitable edge. Results require out-of-sample and walk-forward validation.
- USD/JPY and other cross-currency-account backtests require historical quote-to-account conversion series, which are not yet integrated.
- Existing Solana agent roster, OpenBot contracts, frontend and Solana paper trading remain unchanged.

## Run tests
From backend directory: npm test

## Next
Add durable forex paper-account/ledger persistence, restart reconciliation, economic calendar integration, historical conversion series, walk-forward validation, then connect JARVIS/OpenBot to an explicitly enabled paper-only trading workflow.
