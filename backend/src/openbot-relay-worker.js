import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runOpenBotDelivery } from "./openbot-delivery.js";

const BACKEND_URL = (process.env.BACKEND_API_URL || "").replace(/\/+$/, "");
const RELAY_KEY = process.env.OPENBOT_RELAY_KEY || "";
const AUTOMATION_DIR = process.env.OPENBOT_AUTOMATION_DIR ||
  path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "OpenBot", "automation");
// OpenBot's local automation runtime opens browser-backed agent work. Dispatch
// one delivery at a time to avoid saturating it and timing out every submission.
const MAX_CONCURRENT_DELIVERIES = 2;
const CLAIM_INTERVAL_MS = 2500;
const DELIVERY_POLL_MS = 2000;
const DELIVERY_TIMEOUT_MS = 5 * 60 * 1000;
const ANSWER_LOOKUP_GRACE_MS = 45 * 1000;

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const redact = value => String(value || "").replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]").slice(0, 1000);

function requireConfiguration() {
  if (!BACKEND_URL) throw new Error("Set BACKEND_API_URL to the single authoritative Solana Hive backend.");
  let parsed;
  try { parsed = new URL(BACKEND_URL); } catch { throw new Error("BACKEND_API_URL must be a valid URL."); }
  const localHttp = parsed.protocol === "http:" && ["127.0.0.1","localhost"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !localHttp) throw new Error("BACKEND_API_URL must use HTTPS, except for a loopback-only local backend.");
  if (!["https:","http:"].includes(parsed.protocol)) throw new Error("Unsupported backend URL protocol.");
  if (RELAY_KEY.length < 32) throw new Error("Set OPENBOT_RELAY_KEY to the same 32+ character secret configured on the backend.");
}

async function readOpenBotConfig() {
  const [urlText, headerText] = await Promise.all([
    readFile(path.join(AUTOMATION_DIR, "url"), "utf8"),
    readFile(path.join(AUTOMATION_DIR, "headers"), "utf8"),
  ]);
  const baseUrl = urlText.trim().replace(/\/+$/, "");
  const url = new URL(baseUrl);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("OpenBot automation URL must be a loopback http://127.0.0.1 address.");
  }
  const headers = {};
  for (const line of headerText.split(/\r?\n/)) {
    const match = line.match(/^([^:]+):\s*(.*)$/);
    if (match && match[1].toLowerCase() === "authorization") headers.Authorization = match[2];
  }
  if (!headers.Authorization?.startsWith("Bearer ")) throw new Error("OpenBot automation authorization header is missing.");
  return { baseUrl, headers };
}

async function backendRequest(pathname, { method = "POST", body } = {}) {
  const startedAt = Date.now();
  let response;
  try { response = await fetch(BACKEND_URL + pathname, {
    method,
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "X-OpenBot-Relay-Key": RELAY_KEY,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  }); } catch (error) {
    console.warn(`Relay backend ${method} ${pathname} failed after ${Date.now() - startedAt}ms.`);
    throw Object.assign(new Error(error instanceof Error ? error.message : "Backend request failed."), { transient:true });
  }
  const text = await response.text();
  if (response.status === 204) return null;
  if (!response.ok) {
    console.warn(`Relay backend ${method} ${pathname} returned HTTP ${response.status} after ${Date.now() - startedAt}ms.`);
    throw Object.assign(new Error(`Backend returned HTTP ${response.status}.`), { status:response.status, transient:response.status === 408 || response.status === 429 || response.status >= 500 });
  }
  try { return text ? JSON.parse(text) : null; } catch { throw new Error("Backend returned invalid JSON."); }
}

async function openBotRequest(config, pathname, { method = "GET", body } = {}) {
  const startedAt = Date.now();
  let response;
  try { response = await fetch(config.baseUrl + pathname, {
    method,
    headers: {
      ...config.headers,
      "Accept": "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  }); } catch (error) {
    console.warn(`Relay OpenBot ${method} ${pathname} failed after ${Date.now() - startedAt}ms.`);
    throw Object.assign(new Error(error instanceof Error ? error.message : "OpenBot request failed."), { transient:true });
  }
  const text = await response.text();
  if (!response.ok) {
    console.warn(`Relay OpenBot ${method} ${pathname} returned HTTP ${response.status} after ${Date.now() - startedAt}ms.`);
    throw Object.assign(new Error(`OpenBot returned HTTP ${response.status}.`), { status:response.status, transient:response.status === 408 || response.status === 429 || response.status >= 500 });
  }
  try { return text ? JSON.parse(text) : null; } catch { throw new Error("OpenBot returned invalid JSON."); }
}

async function verifyOpenBot(config) {
  const agents = await openBotRequest(config, "/v1/agents");
  if (!Array.isArray(agents) || agents.length === 0 ||
      agents.some(agent => typeof agent?.id !== "string" || !agent.id.startsWith("agent-"))) {
    throw new Error("OpenBot authenticated handshake returned an invalid agent roster.");
  }
  return agents.length;
}

async function sendResult(message, deliveryId, status, answer = null, error = null) {
  await backendRequest("/openbot/relay/result", {
    body: {
      id:message.id,
      attempts:message.attempts,
      clientMessageId:message.clientMessageId,
      deliveryId,
      status,
      answer,
      error: error ? redact(error instanceof Error ? error.message : error) : null,
      ambiguousSubmission: Boolean(error?.ambiguousSubmission),
    },
  });
}

async function processClaim(message, config) {
  if (typeof message.agentId !== "string" || !message.agentId.startsWith("agent-")) {
    try { await sendResult(message, message.deliveryId || null, "failed", null, "Relay refused an invalid agent ID."); }
    catch { console.error("Could not report an invalid relay agent ID; its lease will expire for recovery."); }
    return;
  }
  return runOpenBotDelivery(message, {
    beforeSubmit: async () => backendRequest("/openbot/relay/submission", { body:{ id:message.id, attempts:message.attempts, clientMessageId:message.clientMessageId } }),
    submit: () => openBotRequest(config, `/v1/agents/${encodeURIComponent(message.agentId)}/messages`, {
      method:"POST", body:{
        text:message.kind === "trade-analysis" ? message.text : "Solana Hive dashboard message. Reply to the user's request. Do not execute or initiate trades or change trading settings.\n\n" + message.text,
        clientMessageId:message.clientMessageId,
      },
    }),
    poll: (_message, deliveryId) => openBotRequest(config, `/v1/agents/${encodeURIComponent(message.agentId)}/deliveries/${encodeURIComponent(deliveryId)}`),
    rememberDelivery: (_message, deliveryId) => backendRequest("/openbot/relay/delivery", { body:{ id:message.id, clientMessageId:message.clientMessageId, deliveryId } }),
    result: (_message, deliveryId, status, answer) => sendResult(message, deliveryId, status, answer),
    retry: async () => {
      try { await backendRequest("/openbot/relay/retry", { body:{ id:message.id, attempts:message.attempts } }); }
      catch (error) { console.error(`Could not requeue OpenBot message ${message.id}; its lease will expire for safe recovery.`, redact(error instanceof Error ? error.message : error)); }
    },
    fail: (_message, deliveryId, error) => sendResult(message, deliveryId, "failed", null, error),
    wait,
    timeoutMs:DELIVERY_TIMEOUT_MS,
    answerGraceMs:ANSWER_LOOKUP_GRACE_MS,
    pollIntervalMs:DELIVERY_POLL_MS,
  }).catch(() => {
    console.error(`Could not finalize OpenBot message ${message.id}; its lease will expire for safe recovery.`);
  });
}

let heartbeatTimer = null;
let lastOpenBotValidationAt = 0;
function setRelayHeartbeat(active) {
  if (active && !heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      backendRequest("/openbot/relay/heartbeat").catch(error =>
        console.warn("OpenBot relay heartbeat failed:", redact(error instanceof Error ? error.message : error))
      );
    }, 15000);
  } else if (!active && heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

async function main() {
  requireConfiguration();
  console.log("OpenBot local relay started. Credentials are kept in memory and will not be printed.");
  let lastConfigNotice = 0;
  const active = new Set();
  while (true) {
    try {
      const config = await readOpenBotConfig();
      if (Date.now() - lastOpenBotValidationAt >= 15000) {
        const agentCount = await verifyOpenBot(config);
        lastOpenBotValidationAt = Date.now();
        console.info(`OpenBot authenticated handshake verified (${agentCount} agents available; none started).`);
      }
      setRelayHeartbeat(true);
      lastConfigNotice = 0;
      if (active.size < MAX_CONCURRENT_DELIVERIES) {
        const message = await backendRequest("/openbot/relay/claim");
        if (message) {
          let task;
          task = processClaim(message, config).finally(() => active.delete(task));
          active.add(task);
          continue;
        }
      }
      await wait(CLAIM_INTERVAL_MS);
    } catch (error) {
      setRelayHeartbeat(false);
      if (!lastConfigNotice || Date.now() - lastConfigNotice > 30000) {
        console.warn("OpenBot relay is waiting:", redact(error instanceof Error ? error.message : error));
        lastConfigNotice = Date.now();
      }
      await wait(CLAIM_INTERVAL_MS);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    setRelayHeartbeat(false);
    console.error(redact(error instanceof Error ? error.message : error));
    process.exitCode = 1;
  });
}
