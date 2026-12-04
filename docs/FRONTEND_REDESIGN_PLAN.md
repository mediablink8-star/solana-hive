# Solana Hive Frontend Redesign Plan

## Status
Planning baseline. This document does not change application runtime behavior.

## Confirmed product direction
- Complete redesign of all existing frontend destinations.
- Visual identity: near-black surfaces, deep violet and electric purple accents, restrained cyan, emerald positive states, and red negative states.
- Clean, mature AI trading terminal; compact but readable information density.
- Advanced Portfolio Analytics is the flagship page.
- Preserve the existing crawling spider overlay and SpiderHive visualization.
- Preserve all current routes, data flows, controls, agent integrations, trading safeguards, and paper-only behavior.

## Deployment architecture — preserve
- Frontend: Vercel.
- Backend: user's local Windows computer.
- Public access: existing tunnel from Vercel-hosted frontend to local backend.
- OpenBot: existing agent operations/relay integration.
- Do not introduce a new backend, trading engine, execution path, or dependency on Render.
- Do not change backend or OpenBot behavior as part of this frontend project.

## Existing navigation inventory
The current MainLayout contains 16 destinations. Preserve all of them:
1. Command Center
2. Hive Network
3. Agent HQ
4. Live Team Chat
5. Token Scanner
6. Token Intelligence
7. Trading Desk
8. Open Positions
9. Trade History
10. Portfolio Analytics
11. Risk Management
12. Paper Wallet
13. Strategy Lab
14. System Logs
15. Validation Progress
16. Settings

Group visually into Operations, Markets, Trading, and System without removing or renaming routes.

## Existing components explicitly protected
- `frontend/src/components/Atmosphere/CrawlingSpidersOverlay.tsx`: preserve behavior and implementation.
- Existing `SpiderHive` visualization: preserve its behavior and data contract.
- Existing chart, scanner, wallet, agent, decision, position, risk, and relay integrations: preserve behavior.

## Design system
- Background: near-black / charcoal, with subtle layered surfaces.
- Primary accent: deep violet / electric purple.
- Secondary accent: restrained cyan.
- Positive/negative colors: semantic green/red, not decorative.
- Borders: thin, low-contrast violet/neutral.
- Typography: modern sans-serif for UI; tabular/monospaced numerals for market and terminal data.
- Cards: consistent spacing, restrained depth, clear hierarchy; avoid excessive glow and glass effects.
- Responsive: desktop-first trading workspace, with usable tablet and mobile layouts.
- Accessibility: strong contrast, keyboard focus, semantic labels, reduced-motion support.

## Page redesign requirements
### Command Center
System and market overview, backend/relay health, agent activity, scanner status, open positions, latest decisions, and recent execution activity. Every displayed metric must be sourced from existing data.

### Hive Network
Retain the current visualization and spider identity. Improve surrounding layout, legend, status summaries, and responsive framing without rewriting the visualization engine.

### Agent HQ
Agent status, role, current task, recent decisions, and available performance data. Do not invent agent capabilities or metrics.

### Live Team Chat
Preserve message and relay behavior. Improve readability, agent identity, timestamps, message grouping, and responsive composition.

### Token Scanner
Preserve scanner filters, sorting, token selection, live updates, and chart-opening behavior. Improve table density, empty/loading/error states, and market-data freshness indicators.

### Token Intelligence
Preserve existing analysis and security information. Improve report hierarchy, evidence display, and token/chart navigation.

### Trading Desk
Preserve current chart and paper trading interactions. Improve chart workspace, market context, and order/position information without adding live execution.

### Open Positions
Show actual open positions, entry/current price, quantity, invested capital, current value, unrealized P&L, and existing exit controls. Preserve risk and paper execution safeguards.

### Trade History
Preserve recorded trade data and filters. Improve realized P&L presentation, entry/exit detail, and winner/loser analysis.

### Portfolio Analytics — flagship
Provide:
- Equity and cash overview.
- Invested capital and exposure.
- Realized and unrealized P&L.
- Total return where a valid baseline exists.
- Equity curve only where timestamped historical snapshots/ledger data support it.
- Daily/weekly/monthly returns only where the data supports those periods.
- Drawdown only where a valid equity series exists.
- Allocation by asset/position.
- Total trades, wins, losses, win rate, average win/loss, profit factor, expectancy, and holding time where derivable from recorded trades.
- Performance by agent and strategy only where attribution exists in stored records.
- Best/worst trade or asset only from recorded data.
- Period filters: 24H, 7D, 30D, 90D, ALL, with clear unavailable/insufficient-history states.

Metric integrity rules:
- Never fabricate sample values or historical series.
- Clearly distinguish unavailable, zero, and not-yet-computable metrics.
- Document formulas and ensure consistent SOL-denominated and USD-denominated calculations.
- Avoid double-counting open and closed positions.
- Validate portfolio calculations against backend ledger/API responses.

### Risk Management
Preserve existing limits, vetoes, and risk controls. Redesign presentation only; no control semantics or defaults changed.

### Paper Wallet
Preserve balance, transactions, and wallet functionality. Clearly distinguish paper balance from connected on-chain wallet state.

### Strategy Lab
Preserve current strategy tools and any backtesting behavior. Label simulated/backtest results accurately.

### System Logs
Preserve event/error sources and filtering. Improve severity, timestamps, search, and readable log layout.

### Validation Progress
Preserve the current validation experiment and its real status. Do not reset or modify experiment data.

### Settings
Preserve all settings and persistence behavior. Improve grouping and descriptions without changing defaults.

## Implementation sequence
1. Audit current production branch, all route components, styles, API clients, stores, chart contracts, and interactive controls.
2. Record baseline build/test status and create screenshots of all current routes.
3. Establish shared design tokens, typography, shell, navigation, responsive behavior, and reusable UI primitives.
4. Redesign Command Center and shared shell.
5. Redesign Portfolio Analytics and validate every calculation.
6. Redesign the remaining 14 destinations in coherent groups.
7. Run typecheck, lint, build, and existing tests.
8. Test every route and interaction against the existing local backend/tunnel, including disconnected, stale-data, empty, loading, and error states.
9. Deploy preview first; verify on desktop and mobile before promoting to production.

## Non-goals / safety constraints
- No backend trading logic changes.
- No OpenBot prompt, role, decision, relay, or execution changes.
- No changes to risk thresholds or veto behavior.
- No live trading activation.
- No deletion of routes, features, controls, or existing data.
- No changes to the local-backend/tunnel architecture.
- No deployment to production until preview verification passes.

## Acceptance criteria
- All 16 routes remain reachable and functional.
- All existing interactions remain available.
- Spider overlay and SpiderHive remain intact.
- All displayed trading metrics are backed by real data and validated formulas.
- Existing paper-only safeguards remain unchanged.
- Frontend builds and tests pass.
- Vercel preview can communicate with the local backend through the existing tunnel.
- Mobile and desktop layouts are usable.
