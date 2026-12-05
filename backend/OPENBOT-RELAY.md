# OpenBot Token Scout relay

The dashboard backend is hosted remotely, while OpenBot listens on `127.0.0.1` on your PC. This worker runs on that PC and makes outbound requests to both services. It does not open a port on your computer, and the OpenBot bearer token is read from the local automation files and never sent to the browser or dashboard backend.

## Configure the backend

Set these environment variables on the Solana Hive backend service:

- `OPENBOT_RELAY_KEY`: a random secret of at least 32 characters. Use the same value in the local worker process.
- `OPENBOT_CHAT_ACCESS_KEY`: a separate random secret of at least 32 characters. Keep it on the backend; the Team Comms page asks you to enter it and holds it only in page memory.

Do not put either key in frontend code, `.env.example`, or a committed file. Keep the backend's existing `DATA_DIR` on its persistent disk so queued messages and delivery results survive restarts.

## Run the local relay on Windows

Install the backend's Node dependencies once, then start the worker from the `backend` directory. OpenBot must be running and its automation server must have created `%APPDATA%\OpenBot\automation\url` and `headers`.

In PowerShell, enter the relay key through a masked prompt and start the worker in the same session:

```powershell
$secureRelayKey = Read-Host 'OpenBot relay key' -AsSecureString
$relayKeyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureRelayKey)
try {
  $env:OPENBOT_RELAY_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($relayKeyPtr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($relayKeyPtr)
}
npm run openbot:relay
```

The worker defaults to `https://solana-hive-api.onrender.com`. Set `BACKEND_API_URL` first if your backend uses a different URL. Keep the terminal session running while you use the bridge.

## Use Team Comms

Open **Team Comms**, enter the `OPENBOT_CHAT_ACCESS_KEY`, and connect. The panel sends messages only to Token Scout. The worker polls queued messages, submits them to the local OpenBot automation API with a stable idempotency ID, waits for the delivery result, and returns Token Scout's answer to the dashboard.

The Command Center reports the bridge as connected while the local worker is checking in. The worker adds a no-trade instruction to every relayed message; the existing paper-only configuration remains under the backend's control.

## Paper execution prerequisites

Paper entries are deliberately disabled unless all of the following are true:

- `API_SECRET` is configured with at least 32 characters. The API gate protects dashboard routes; OpenBot relay routes additionally require `OPENBOT_RELAY_KEY`.
- `SOLANA_HIVE_PERSISTENT_STORAGE_CONFIRMED=true` is set only after verifying that `DATA_DIR` is mounted on storage that survives process restarts and redeploys. The backend also runs a write probe, but a write probe alone cannot prove persistence.
- `SOLANA_RPC_URL` points to a Solana mainnet RPC endpoint. If omitted, the public mainnet endpoint is used. Mint decimals are fetched with `getTokenSupply` and cached; unknown decimals block execution. Tokens above 9 decimals are currently rejected because the paper portfolio stores token quantities at 9-decimal precision.
- Jupiter Swap API v2 quote access is available. `JUPITER_API_KEY` is optional, but a provider key is recommended for higher throughput. The quote adapter throttles keyless calls to one every two seconds and keyed calls to one every second.

The paper executor requests Jupiter `/swap/v2/order` quotes without a wallet `taker`. It never signs or submits a transaction. Entries and exits fail closed if the quote is unavailable, older than 15 seconds, mismatched to the requested mint/amount, or more than 5.5% adverse to the fresh market reference. There is no fallback to the older linear-liquidity estimate in the production entry/exit path.

Jupiter route output reflects route-level swap fees; the simulator additionally applies 50 bps of adverse slippage to the quoted output. It does **not** estimate a real transaction's signature, priority, or network fees. Paper P&L can therefore be optimistic by those omitted costs. A blocked Jupiter quote also means a simulated automatic exit cannot be booked; this is a paper experiment, not a live protective stop or guarantee of execution. Keep live trading disabled.

### RugCheck entry security gate

Before a quote-based entry can be planned or committed, the backend independently requires a fresh RugCheck report (maximum age 2 minutes) matching the exact mint. It blocks entries if mint or freeze authority is enabled or unknown, top-ten holder concentration is unknown or at least 70%, the normalized risk score is unavailable or at least 70, LP lock coverage is missing/incomplete or any reported market has less than 50% LP locked, insider networks are detected, RugCheck reports a high-severity risk, or the mint has a privileged/restrictive Token-2022 extension (permanent delegate, transfer hook, transfer-fee config, or non-transferable). Missing provider data is a rejection, not a pass. The security evidence and check timestamp are stored with the paper position and ledger entry.

### Paper validation endpoint

The authenticated `GET /paper-validation` endpoint reports quote-based versus legacy fills, simulated slippage, blocked-entry/exit categories, realized paper P&L, and per-position ledger reconciliation. It reports `review_ready` only after at least 30 quote-based fills spanning at least 7 days with a clean ledger; mismatches produce `blocked_integrity`. This is a measurement gate, not permission to enable live trading.
