# Forex Migration — Phase 0 Repository Audit

Date: 2026-12-06
Repository: mediablink8-star/solana-hive
Migration branch: migration/forex-foundation
Audit base: master at f7792f9ea5d1fd85cd1337189997df59dea39690

## Executive finding

The repository is a Node.js/Express backend with a Next.js frontend and a local OpenBot relay. It already contains substantial Solana-specific scanner, quote, token-security, paper-execution, risk, persistence, agent-delivery, and UI functionality. The safest migration is an additive forex domain alongside the existing code, followed by routing the active trading workflow to forex only after the new data and paper-execution path is complete.

Do not rewrite the backend, replace the frontend, or delete the Solana implementation during the initial migration.

## Repository state

- Default branch: master.
- Master HEAD at audit time: f7792f9ea5d1fd85cd1337189997df59dea39690.
- The migration branch was created from that exact master commit.
- Repository permissions for the connected mediablink8-star account include push/admin.
- No changes have been made to master.
- No pull request has been merged or deployed by this audit.

## Existing backend architecture observed

- Node.js >=20, ES modules, Express 4, WebSocket server.
- Backend entry point: backend/src/index.js (large, approximately 112 KB).
- Persistence is a JSON file (DB_FILE defaults to solana_hive.json), with atomic temp-file rename; it is not SQLite/PostgreSQL in the inspected master.
- Storage durability requires both a filesystem write/read probe and explicit SOLANA_HIVE_PERSISTENT_STORAGE_CONFIRMED=true attestation.
- API authentication, OpenBot relay authentication, delivery leases/retries, roster validation, risk checks, paper-entry/exit planning, atomic commits, and paper validation are implemented in separate modules.
- Existing quote/execution integration is Solana/Jupiter-specific (jupiter-quotes.js).
- Existing market-data module is Solana/RugCheck/GeckoTerminal-specific (market-data.js).
- Existing risk and position models are SOL-denominated and token/mint-oriented (risk.js and paper-trade-safety.js).
- Existing scanner logic is embedded in index.js and discovers Solana tokens.
- Existing paper-trade entry is gated to source=openbot-all-agent-consensus and revalidates the portfolio, positions, marks, risk configuration, security evidence, storage, and kill-switch state at commit time.
- The backend package currently has Express and ws dependencies; no forex provider or broker SDK is present.

## Existing agent preservation requirements

The current backend default roster contains 11 stable IDs:
- Token Scout (token_scout)
- Rug Detector (rug_detector)
- Technical Analyst (technical_analyst)
- Social Intelligence (social_intelligence)
- Strategy Analyst (strategy_analyst)
- Risk Manager (risk_manager)
- Execution Trader (execution_trader)
- Portfolio Manager (portfolio_manager)
- Wallet Hunter (wallet_hunter)
- Jarvis (jarvis)
- Web & X Scout (web_x_scout)

Persisted agents may include additional identities. Migration code must preserve every existing ID, prompt, OpenBot mapping, group-chat membership, and stored agent record. Do not silently rename, remove, duplicate, or recreate agents. Role descriptions and market task context may be extended in a backward-compatible manner.

The relay currently sends work to OpenBot by agent ID through /v1/agents/{agentId}/messages and polls delivery status. Existing relay and message contracts must remain stable unless versioned.

## Existing risk/execution modules to preserve

- backend/src/risk.js
- backend/src/execution.js
- backend/src/paper-trade-safety.js
- backend/src/paper-trade-security.js
- backend/src/paper-validation.js
- backend/src/jupiter-quotes.js
- backend/src/openbot-safety.js
- backend/src/openbot-delivery.js
- backend/src/openbot-relay-worker.js
- backend/src/api-auth.js

These modules must not be casually repurposed for FX. Build a separate forex domain with its own money/quantity types, pair metadata, pip/lot calculations, quote model, position accounting, risk policy, execution simulator, and validation tests. Reuse generic safety concepts only after explicit contract review.

## Migration architecture

Add a separate forex domain under backend/src/forex/:
- instruments.js — canonical pair metadata, pip precision, contract size, quote/base currencies.
- market-data/provider interface — normalized bid/ask quotes and OHLC candles, timestamps, provider identity, freshness.
- market-data/normalization — strict validation, ordering, duplicate handling, stale/future-data rejection.
- sessions.js — UTC session calendar and configurable trading windows.
- macro/calendar interface — scheduled-event metadata and blackout policy; unavailable calendar data must be explicit, not fabricated.
- accounting.js — decimal-safe FX conversion, pip value, units/lots, margin and P&L calculations.
- risk.js — FX-specific deterministic limits, currency exposure and correlated-pair checks.
- execution/paper-broker.js — deterministic bid/ask-aware fills, spread, commission, slippage, financing and order lifecycle.
- strategies/ — versioned deterministic strategy definitions and regime filters.
- backtesting/ — reproducible historical simulation with no look-ahead bias and explicit costs.
- persistence/ — versioned forex state that does not overwrite legacy Solana state.
- routes.js — authenticated, namespaced forex APIs.

The initial supported instruments are EUR/USD, GBP/USD, USD/JPY and AUD/USD. EUR/USD is the first end-to-end validation instrument. Do not activate all pairs merely because metadata exists.

## Proposed decision/execution boundary

Market data -> regime and strategy evaluation -> specialist agent research -> Jarvis decision -> deterministic FX risk authorization -> paper broker -> position reconciliation -> performance analytics.

LLMs may provide analysis and structured proposals. They must not calculate authoritative balances, bypass risk checks, set fill prices, or directly execute orders. All monetary calculations and execution decisions must be deterministic and tested. Risk authorization must be independent of Jarvis and all other agents.

## Critical correctness requirements

- Use decimal-safe arithmetic (integer minor units or a reviewed decimal library) for account currency, pip values, lots/units, commissions and P&L. Avoid binary floating-point accumulation for money.
- Store timestamps in UTC and preserve source timestamps.
- Distinguish bid, ask and mid. Long entries execute against ask and long exits against bid; reverse for shorts.
- Reject stale, missing, crossed, malformed, or future quotes.
- Model spread, commissions, slippage, financing/swap, gaps and rejected/partial orders.
- Validate contract size, minimum/step lot, leverage and margin requirements against instrument/provider metadata.
- Risk sizing must account for stop distance and pip value in account currency.
- Limit gross/net currency exposure, correlated positions, daily loss and equity drawdown.
- Prevent duplicate order submission and make order processing idempotent.
- Reconcile local paper positions and ledger after restarts.
- Default to paper-only. No broker live credentials, real order endpoints, or live execution path should be added in this migration.
- Never claim strategy profitability from unit tests or a small backtest. Require out-of-sample and walk-forward evidence after transaction costs.

## Existing branches and pull requests requiring separate review

At audit time the repository has numerous active Codex/repair branches. Do not merge or delete branches as part of this migration. Open pull requests include:
- PR #30 — fail-closed risk integration for OpenBot paper entries (draft/open).
- PR #31 — local backend, Vercel and OpenBot bridge (draft/open).
- PR #37 — cinematic Jarvis command center (open, frontend-only).

PR #34 (Reliability V1 quote-based Solana execution) is reported merged into master. PR #35 and #36 are also merged frontend motion/positioning changes. PR #37 is outside this migration's scope and must not be merged as part of the forex work.

Before reusing work from open branches, compare their diffs with the current master and verify the actual tests/status. Do not assume PR descriptions prove that their changes are present in master.

## Phase 0 implementation tasks

1. Preserve the audit base and all existing branches/worktrees.
2. Build a complete API/route inventory from index.js and the frontend API client.
3. Identify the exact OpenBot roster contract, message schema, prompts and existing agent configuration.
4. Inventory all Solana-specific assumptions in persistence, portfolio state, market data, scanner, execution, API responses and frontend components.
5. Define FX domain contracts and migration/versioning strategy before wiring routes.
6. Add isolated unit tests for FX arithmetic and data normalization before integration.
7. Keep the existing UI untouched; any forex UI changes must be data-contract additions within existing routes/components and must not alter theme/layout.
8. Keep master, production deployments and existing Solana paper data unchanged.

## Audit limitations

This audit was performed against GitHub's remote master tree and selected source files. It did not inspect the user's Windows working tree, uncommitted local files, actual OpenBot installation/configuration, environment variables, running backend, provider accounts, broker eligibility, or live CI runtime. Those cannot be inferred from GitHub source alone and must be checked before activation.
