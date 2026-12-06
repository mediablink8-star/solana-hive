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
- Operator-confirmed atomic forex paper-account persistence, order ledger, idempotent entry/partial-close accounting, mark-to-market, margin reservation and automatic stop/target monitoring are implemented.
- Paper entries remain disabled by default. To enable the guarded paper-only service, configure FOREX_PAPER_STORAGE_CONFIRMED=true, FOREX_PAPER_TRADING_ENABLED=true, FOREX_STRATEGY_APPROVED=true (only after independent walk-forward validation), OANDA_ACCESS_TOKEN, OANDA_ACCOUNT_ID, and optionally FOREX_PAPER_DB_FILE, FOREX_PAPER_INITIAL_BALANCE and FOREX_PAPER_ACCOUNT_CURRENCY. The account starts paused; an authenticated POST to /forex/paper/resume is still required. FOREX_STRATEGY_APPROVED defaults to false and prevents all new paper entries until an operator explicitly attests that the strategy passed independent validation.
- No live order endpoint or live broker adapter exists.
- Risk preview is advisory and does not create an order.
- Backtesting is research-only and does not establish a profitable edge. Results require out-of-sample and walk-forward validation.
- USD/JPY and other cross-currency-account backtests require historical quote-to-account conversion series, which are not yet integrated.
- Existing Solana agent roster, OpenBot contracts, frontend and Solana paper trading remain unchanged.

## Run tests
From backend directory: npm test

## Next
Complete restart-recovery and monitoring tests, add economic calendar integration and historical conversion series, expand walk-forward validation, then connect JARVIS/OpenBot to an explicitly enabled paper-only workflow.
