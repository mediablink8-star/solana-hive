# SOLANA HIVE API

Node 20+ Express API. The service is paper-trading only; it does not sign or submit Solana transactions.

## Required Render environment

- `API_SECRET`: a random secret of at least 32 characters. It must match Vercel's `BACKEND_API_SECRET`.
- `CORS_ORIGINS`: comma-separated allowed frontend origins (the browser uses a same-origin Vercel proxy, so direct browser CORS is not required).
- `DATA_DIR`: optional directory for the JSON store. On Render Free, the filesystem is ephemeral; use durable storage before treating paper history as persistent.

## Start

```sh
npm install
npm start
```

The public `/health` endpoint reports whether authentication is configured. All other API routes require a Bearer token.

## Market data and analysis

DexScreener market data is scanned on demand and every 60 seconds. Agent decisions are deterministic rule-based market screens, not LLM-generated recommendations. Analysis uses available liquidity, volume, 24-hour price movement, transaction counts and FDV/liquidity. Social sentiment and LP-lock status are not audited. Where Jupiter supplies audit metadata, the risk screen evaluates mint/freeze authority, top-holder concentration, suspicious-token flags, verification and organic score. This is not a full rug-pull or contract-security detector.

## Paper trading

Buy and exit operations apply simulated slippage and fees, validate quantities and update a ledger. They never broadcast a transaction or access a wallet. Results are simulations, not a guarantee of execution prices.
