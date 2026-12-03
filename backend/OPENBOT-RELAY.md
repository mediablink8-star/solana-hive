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
