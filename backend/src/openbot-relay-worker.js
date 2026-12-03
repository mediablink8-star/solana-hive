import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const BACKEND_URL = (process.env.BACKEND_API_URL || "").replace(/\/+$/, "");
const RELAY_KEY = process.env.OPENBOT_RELAY_KEY || "";
const AUTOMATION_DIR = process.env.OPENBOT_AUTOMATION_DIR ||
  path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "OpenBot", "automation");
const MAX_CONCURRENT_DELIVERIES = 10;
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
  const response = await fetch(BACKEND_URL + pathname, {
    method,
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "X-OpenBot-Relay-Key": RELAY_KEY,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  if (response.status === 204) return null;
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}: ${redact(data?.error || text)}`);
  return data;
}

async function openBotRequest(config, pathname, { method = "GET", body } = {}) {
  const response = await fetch(config.baseUrl + pathname, {
    method,
    headers: {
      ...config.headers,
      "Accept": "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) throw new Error(`OpenBot returned HTTP ${response.status}: ${redact(data?.error || text)}`);
  return data;
}

async function sendResult(id, attempts, status, answer = null, error = null) {
  await backendRequest("/openbot/relay/result", {
    body: { id, attempts, status, answer, error: error ? redact(error) : null },
  });
}

async function processClaim(message, config) {
  try {
    if (typeof message.agentId !== "string" || !message.agentId.startsWith("agent-")) throw new Error("Relay refused an invalid agent ID.");
    const receipt = await openBotRequest(config, `/v1/agents/${encodeURIComponent(message.agentId)}/messages`, {
      method: "POST",
      body: {
        text: message.kind === "trade-analysis" ? message.text : "Solana Hive dashboard message. Reply to the user's request. Do not execute or initiate trades or change trading settings.\n\n" + message.text,
        clientMessageId: message.clientMessageId,
      },
    });
    const deliveryId = receipt?.deliveries?.[0]?.id;
    if (!deliveryId) throw new Error("OpenBot accepted the message without a delivery ID.");
    const deadline = Date.now() + DELIVERY_TIMEOUT_MS;
    let completedWithoutAnswerAt = null;
    while (Date.now() < deadline) {
      const delivery = await openBotRequest(config, `/v1/agents/${encodeURIComponent(message.agentId)}/deliveries/${encodeURIComponent(deliveryId)}`);
      if (delivery?.status === "completed") {
        const answer = typeof delivery.answer === "string" ? delivery.answer.trim() : "";
        if (answer) {
          await sendResult(message.id, message.attempts, "completed", answer);
          return;
        }
        if (delivery.error) throw new Error(delivery.error);
        if (completedWithoutAnswerAt === null) {
          completedWithoutAnswerAt = Date.now();
          console.info(`OpenBot completed delivery ${deliveryId}; waiting briefly for answer text.`);
        }
        if (Date.now() - completedWithoutAnswerAt >= ANSWER_LOOKUP_GRACE_MS) {
          throw new Error("OpenBot delivery completed without answer text.");
        }
        await wait(DELIVERY_POLL_MS);
        continue;
      }
      if (["failed", "interrupted", "cancelled"].includes(delivery?.status)) {
        throw new Error(delivery.error || `OpenBot delivery ended as ${delivery.status}.`);
      }
      await wait(DELIVERY_POLL_MS);
    }
    throw new Error("OpenBot delivery did not finish within five minutes.");
  } catch (error) {
    try { await sendResult(message.id, message.attempts, "failed", null, error instanceof Error ? error.message : "OpenBot request failed."); }
    catch (reportError) {
      console.error("Could not report the failed OpenBot delivery to the backend:", redact(reportError instanceof Error ? reportError.message : reportError));
    }
  }
}

let heartbeatTimer = null;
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

main().catch(error => {
  setRelayHeartbeat(false);
  console.error(redact(error instanceof Error ? error.message : error));
  process.exitCode = 1;
});
