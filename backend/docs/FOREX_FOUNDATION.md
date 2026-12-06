# Forex foundation — migration branch

This is an additive migration of Solana Hive. ACTIVE_TRADING_MARKET defaults to forex on this branch, which disables new Solana token scans, Solana analysis cycles and Solana paper entries while preserving their code and stored state. Set ACTIVE_TRADING_MARKET=solana to restore the legacy Solana workflow. Existing frontend/theme/layout, OpenBot agent IDs and message contracts are preserved.

## Implemented

- EUR/USD, GBP/USD, USD/JPY and AUD/USD instrument definitions.
- Bid/ask quote normalization with stale, future and crossed-quote rejection.
- Eight-decimal fixed-point arithmetic for pip distance, P&L, margin and commissions.
- Deterministic position sizing and independent FX risk authorization.
- Paper broker simulation with bid/ask execution, slippage, commissions, margin checks, quote-bound risk authorization and idempotency.
- Operator-confirmed atomic forex paper-account persistence, order ledger, partial closes, margin reservation, mark-to-market and restart loading.
- OANDA v20 practice-only market-data adapter for quotes, account-loss conversion factors, historical candles and streaming prices.
- Authenticated API endpoints for forex status, instruments, quote/candle data, quote validation, risk preview, historical backtesting and expanding-window walk-forward research.
- DST-aware London/New York session metadata and weekend market-hours guard.
- Versioned EMA/ATR trend strategy and no-look-ahead backtesting. Strategy sees only candles available at signal close; entries occur at the next candle open. Bid/ask fills, slippage, commissions and conservative stop-first handling are modeled.
- Paper-position stop/target monitoring from the OANDA practice pricing stream, with a polling fallback for monitoring existing positions.
- Existing nine OpenBot specialists plus Jarvis can be routed through a forex-specific analysis cycle without changing their IDs. Jarvis coordinates the final decision; deterministic risk and execution code retain control.
- Optional multi-pair autonomy scheduler. It is disabled by default and requires all explicit safety gates.

## Hard safety gates

- No live broker API, live credentials or live-order route exists.
- OANDA requests are hardcoded to practice REST and streaming hosts.
- Paper account starts paused and liveTradingEnabled is permanently false.
- New entries require all of:
  - FOREX_PAPER_STORAGE_CONFIRMED=true
  - FOREX_PAPER_TRADING_ENABLED=true
  - FOREX_STRATEGY_APPROVED=true
  - OANDA_ACCESS_TOKEN and OANDA_ACCOUNT_ID for an OANDA practice account
  - SOLANA_HIVE_PERSISTENT_STORAGE_CONFIRMED=true, OPENBOT_RELAY_KEY and a connected local OpenBot relay for agent-driven trades
  - an authenticated POST to /forex/paper/resume
- FOREX_STRATEGY_APPROVED defaults to false. It must not be enabled until independent out-of-sample and walk-forward validation supports the strategy. Current EMA/ATR implementation is a baseline research strategy, not a proven profitable system.
- Optional recurring agent cycles additionally require FOREX_AUTONOMY_ENABLED=true. Interval is configurable with FOREX_AUTONOMY_INTERVAL_MS (default 900000).
- The OANDA stream provides throttled price updates (not every market tick). Simulated stop/target monitoring is not equivalent to a broker-held stop order and may not capture every intra-update excursion. It is paper-only.
- Existing Solana paper trading and production deployment are unchanged.

## Configuration

Required for a local practice-data connection:
- OANDA_ACCESS_TOKEN
- OANDA_ACCOUNT_ID

Required before any paper entries:
- FOREX_PAPER_STORAGE_CONFIRMED=true
- FOREX_PAPER_TRADING_ENABLED=true
- FOREX_STRATEGY_APPROVED=true (only after independent validation)

Optional:
- FOREX_PAPER_DB_FILE
- FOREX_PAPER_INITIAL_BALANCE (default 10000)
- FOREX_PAPER_ACCOUNT_CURRENCY (default USD)
- FOREX_PAPER_MONITOR_INTERVAL_MS (default 5000)
- FOREX_AUTONOMY_ENABLED=true
- FOREX_AUTONOMY_INTERVAL_MS (default 900000)

The account remains paused until the authenticated resume endpoint is called.

## Important API routes

- GET /forex/status
- GET /forex/instruments
- GET /forex/quote?symbol=EUR%2FUSD
- GET /forex/candles?symbol=EUR%2FUSD&granularity=H1&count=500
- POST /forex/backtest
- POST /forex/risk/preview
- POST /forex/agent-cycle
- GET /forex/paper/status
- POST /forex/paper/resume
- POST /forex/paper/kill-switch
- POST /forex/paper/orders
- POST /forex/paper/positions/:id/close
- POST /forex/paper/monitor

All routes are behind the existing backend API-key middleware.

## Validation

From the backend directory: npm test.

Backtest results are research outputs only. Require meaningful sample sizes, transaction-cost sensitivity, out-of-sample testing and walk-forward validation before enabling the strategy gate. No profitability claim is made by this migration.

## Not included yet

- Verified economic-calendar provider and news-event blackout rules.
- Historical account-currency conversion series for non-USD-quoted backtests.
- Formal walk-forward/Monte Carlo validation and strategy promotion workflow.
- Production dashboard wiring; the existing UI has intentionally not been redesigned or modified.
- Real broker execution, which is outside this migration.
