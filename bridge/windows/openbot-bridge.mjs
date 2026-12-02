import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { parseJsonObject, validateSpecialistVote, validateCoordinatorDecision } from "./protocol.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(HERE, ".env"));
const CONFIG = {
  backendUrl: requiredEnv("SOLANA_HIVE_API_URL").replace(/\/+$/, ""),
  bridgeSecret: requiredEnv("SOLANA_HIVE_BRIDGE_SECRET"),
  coordinatorId: process.env.OPENBOT_COORDINATOR_ID || "agent-06e5b684-397e-4185-b5ac-063f094c8e5d",
  automationDir: process.env.OPENBOT_AUTOMATION_DIR || path.join(process.env.APPDATA || "", "OpenBot", "automation"),
  pollMs: integerEnv("POLL_INTERVAL_MS", 3000, 1000, 30000),
  heartbeatMs: integerEnv("HEARTBEAT_INTERVAL_MS", 15000, 5000, 30000),
  deliveryPollMs: integerEnv("DELIVERY_POLL_MS", 2500, 1000, 10000),
  deliveryTimeoutMs: integerEnv("DELIVERY_TIMEOUT_MS", 900000, 60000, 2700000),
  requestTimeoutMs: integerEnv("REQUEST_TIMEOUT_MS", 30000, 5000, 120000),
  specialistConcurrency: integerEnv("SPECIALIST_CONCURRENCY", 2, 1, 4),
  maxAgentAttempts: integerEnv("MAX_AGENT_ATTEMPTS", 3, 1, 5)
};
const AGENTS = [
  { role:"token_scout", name:"Token Scout", id:"agent-219320a1-8849-418f-ade4-0af69aadf256", objective:"Assess discovery quality, launch context, liquidity and volume quality, buyer/seller activity, pair age, and whether market data supports further consideration." },
  { role:"rug_detector", name:"Rug Detector", id:"agent-5dd88929-5396-4a94-88c7-82f469e15403", objective:"Assess mint/freeze authorities, holder concentration, creator/dev wallets, insider clusters, liquidity locks/burns, suspicious flows, metadata risks, and missing security evidence." },
  { role:"technical_analyst", name:"Technical Analyst", id:"agent-5e982c93-a0ff-420e-b1d6-4f6c56c265af", objective:"Assess price action, momentum, volume, liquidity, transactions, volatility, market structure and whether the available time series is sufficient for a technical signal." },
  { role:"social_intelligence", name:"Social Intelligence", id:"agent-8346d277-f7b4-47b6-a9fc-6ed2cb35a756", objective:"Assess narrative, community quality, social proof, bot/fake engagement, source credibility and whether social evidence is actually available." },
  { role:"strategy_analyst", name:"Strategy Analyst", id:"agent-04c58d41-56ee-49ae-8624-f921f72f03aa", objective:"Evaluate risk/reward, entry conditions, invalidation, expected holding conditions and whether evidence supports BUY, HOLD or REJECT." },
  { role:"risk_manager", name:"Risk Manager", id:"agent-6d2bc89d-f7c3-4d76-96b1-e17cfd567716", objective:"Independently assess downside, concentration, liquidity, data integrity, portfolio exposure, loss limits and kill-switch state. Veto when evidence or risk is unacceptable." },
  { role:"execution_trader", name:"Execution Trader", id:"agent-c63800a9-affe-4ec4-b664-c38c65b59d8f", objective:"Assess whether a paper order could be executed safely at the supplied fresh price, liquidity and slippage assumptions. Do not execute anything." },
  { role:"portfolio_manager", name:"Portfolio Manager", id:"agent-093b95cf-c497-44fd-97f7-176844749e4d", objective:"Assess existing positions, available balance, exposure, concentration, portfolio constraints and whether a new position fits the current paper portfolio." }
];
const EXPECTED = new Map([["Jarvis", CONFIG.coordinatorId], ["Wallet Hunter", "agent-aee2f660-49d0-416f-976d-d637bd41e14f"], ...AGENTS.map(a => [a.name, a.id])]);
let stopping = false;
let leaseLost = false;

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    const key = line.slice(0, i).trim();
    let value = line.slice(i + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
function requiredEnv(key) {
  const value = process.env[key]?.trim();
  if (!value) throw new Error("Missing " + key + ". Copy .env.example to .env and configure it.");
  return value;
}
function integerEnv(key, fallback, min, max) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(key + " must be an integer from " + min + " to " + max + ".");
  return value;
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function log(message, details) {
  console.log(new Date().toISOString(), message, details === undefined ? "" : JSON.stringify(details));
}
function credentials() {
  const urlPath = path.join(CONFIG.automationDir, "url");
  const tokenPath = path.join(CONFIG.automationDir, "token");
  if (!fs.existsSync(urlPath) || !fs.existsSync(tokenPath)) throw new Error("OpenBot automation url/token files missing in " + CONFIG.automationDir);
  const baseUrl = fs.readFileSync(urlPath, "utf8").trim().replace(/\/+$/, "");
  const token = fs.readFileSync(tokenPath, "utf8").trim();
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(baseUrl) || !token) throw new Error("Invalid OpenBot automation url/token files.");
  return { baseUrl, token };
}
async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: {
      ...(options.token ? { Authorization:"Bearer " + options.token } : {}),
      ...(options.body === undefined ? {} : { "Content-Type":"application/json" }),
      Accept:"application/json"
    },
    ...(options.body === undefined ? {} : { body:JSON.stringify(options.body) }),
    signal:AbortSignal.timeout(options.timeoutMs || CONFIG.requestTimeoutMs)
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    const error = new Error("HTTP " + response.status + " " + new URL(url).pathname + ": " + (typeof data === "string" ? data : JSON.stringify(data)));
    error.status = response.status;
    throw error;
  }
  return data;
}
async function openbot(endpoint, options = {}) {
  const c = credentials();
  return requestJson(c.baseUrl + endpoint, { ...options, token:c.token });
}
async function backend(endpoint, options = {}) {
  return requestJson(CONFIG.backendUrl + endpoint, { ...options, token:CONFIG.bridgeSecret });
}
function verifyAgents(list) {
  if (!Array.isArray(list)) throw new Error("OpenBot /v1/agents did not return an array.");
  const byName = new Map(list.map(a => [a.name, a]));
  const missing = [];
  for (const [name, id] of EXPECTED) if (!byName.has(name) || byName.get(name).id !== id) missing.push(name);
  if (missing.length) throw new Error("Missing/mismatched enabled OpenBot agents: " + missing.join(", "));
}
async function retrySend(fn) {
  let last;
  for (let attempt = 1; attempt <= CONFIG.maxAgentAttempts; attempt++) {
    try { return await fn(); }
    catch (error) {
      last = error;
      if (!(error.status === 429 || (error.status >= 500 && error.status < 600) || !error.status) || attempt === CONFIG.maxAgentAttempts) break;
      const delay = Math.min(30000, 3000 * (2 ** (attempt - 1))) + Math.floor(Math.random() * 700);
      log("Temporary OpenBot failure; retrying", { attempt, delayMs:delay, status:error.status || "network" });
      await sleep(delay);
    }
  }
  throw last;
}
async function sendMessage(agentId, text) {
  const clientMessageId = "solana-hive-" + randomUUID();
  const receipt = await retrySend(() => openbot("/v1/agents/" + encodeURIComponent(agentId) + "/messages", {
    method:"POST", body:{ text, clientMessageId }
  }));
  const delivery = receipt?.deliveries?.find(d => d.recipientAgentId === agentId) || receipt?.deliveries?.[0];
  if (!delivery?.id) throw new Error("OpenBot did not return a delivery ID: " + JSON.stringify(receipt));
  return delivery.id;
}
async function waitDelivery(agentId, deliveryId) {
  const started = Date.now();
  while (!stopping && Date.now() - started < CONFIG.deliveryTimeoutMs) {
    if (leaseLost) throw new Error("Backend task lease lost during agent execution.");
    const result = await openbot("/v1/agents/" + encodeURIComponent(agentId) + "/deliveries/" + encodeURIComponent(deliveryId));
    const status = String(result?.status || "").toLowerCase();
    if (status === "completed") {
      if (!result.answer || typeof result.answer !== "string") throw new Error("Completed OpenBot delivery has no text answer.");
      return result.answer;
    }
    if (["failed", "interrupted", "cancelled"].includes(status)) throw new Error("OpenBot delivery " + status + ": " + (result.error || "no detail"));
    await sleep(CONFIG.deliveryPollMs);
  }
  throw new Error(stopping ? "Bridge shutting down." : "Timed out waiting for delivery " + deliveryId);
}
function specialistPrompt(task, agent) {
  const context = { taskId:task.id, mint:task.mint, token:task.tokenSnapshot, backendRiskScreen:task.backendRiskScreen, portfolio:task.portfolio };
  return [
    "You are " + agent.name + ", Solana Hive's " + agent.role + " specialist.",
    "Analyze only this candidate. Do not trade, execute scripts, change files, or claim checks you did not perform.",
    "Your objective: " + agent.objective,
    "Use the supplied task snapshot. Never fabricate metrics, holder counts, authority states, social data, wallet analysis, chart data, or source results. Identify external sources if you actually used them.",
    "If evidence is absent or unavailable, explicitly say so and choose HOLD or REJECT as appropriate. Missing evidence is never a positive signal.",
    "Return ONLY one JSON object with fields agent, role, recommendation, confidence, findings, evidence, riskFlags. Recommendation must be BUY, HOLD, or REJECT. Confidence is 0-100. Evidence must contain at least one specific observation/source or explicit unavailable-data statement.",
    "Expected shape: " + JSON.stringify({ agent:agent.name, role:agent.role, recommendation:"HOLD", confidence:70, findings:"Evidence-led assessment", evidence:["Observed fact and source, or explicit unavailable-data statement"], riskFlags:[] }),
    "TASK CONTEXT:\n" + JSON.stringify(context)
  ].join("\n\n");
}
function coordinatorPrompt(task, votes) {
  const context = { taskId:task.id, mint:task.mint, token:task.tokenSnapshot, backendRiskScreen:task.backendRiskScreen, portfolio:task.portfolio, specialistVotes:votes };
  return [
    "You are Jarvis, the Solana Hive coordinator. Synthesize the eight completed specialist votes below.",
    "Do not fabricate, change, omit, or add specialist votes. The bridge submits the actual eight specialist responses separately.",
    "Choose conservatively. Missing, stale, unavailable, or conflicting critical evidence should result in HOLD or REJECT. Do not execute anything.",
    "Return ONLY JSON with recommendation (BUY/HOLD/REJECT), confidence (0-100), rationale, and proposedTradeSol.",
    "For HOLD or REJECT proposedTradeSol MUST be 0. For BUY, propose a positive paper size within the task's maxTradeSol and available balance. The backend independently enforces every risk rule.",
    "TASK AND ACTUAL SPECIALIST RESPONSES:\n" + JSON.stringify(context)
  ].join("\n\n");
}
async function runAgent(agent, prompt) {
  log("Sending specialist request", { agent:agent.name, role:agent.role });
  const id = await sendMessage(agent.id, prompt);
  const answer = await waitDelivery(agent.id, id);
  const vote = validateSpecialistVote(parseJsonObject(answer), agent);
  log("Specialist completed", { agent:agent.name, recommendation:vote.recommendation, confidence:vote.confidence });
  return vote;
}
async function collectVotes(task) {
  const votes = new Array(AGENTS.length);
  let next = 0;
  let workerFailure = null;
  async function worker() {
    while (!workerFailure) {
      const index = next++;
      if (index >= AGENTS.length) return;
      const agent = AGENTS[index];
      try { votes[index] = await runAgent(agent, specialistPrompt(task, agent)); }
      catch (error) { workerFailure = error; throw error; }
    }
  }
  const outcomes = await Promise.allSettled(Array.from({ length:Math.min(CONFIG.specialistConcurrency, AGENTS.length) }, () => worker()));
  const failed = outcomes.find(outcome => outcome.status === "rejected");
  if (failed) throw failed.reason;
  return votes;
}
async function synthesize(task, votes) {
  log("Sending specialist evidence to Jarvis for synthesis.");
  const id = await sendMessage(CONFIG.coordinatorId, coordinatorPrompt(task, votes));
  const answer = await waitDelivery(CONFIG.coordinatorId, id);
  return validateCoordinatorDecision(parseJsonObject(answer));
}
async function heartbeat(taskId) {
  try {
    await backend("/openbot/heartbeat", {
      method:"POST", body:{ agentId:CONFIG.coordinatorId, ...(taskId ? { taskId } : {}) }
    });
  } catch (error) {
    leaseLost = true;
    log("CRITICAL heartbeat failure", { taskId:taskId || null, error:error.message });
  }
}
async function reportFailure(task, error) {
  const message = String(error?.message || error || "Unknown bridge failure").slice(0,1000);
  log("Reporting failed task", { taskId:task.id, error:message });
  try {
    await backend("/openbot/tasks/" + encodeURIComponent(task.id) + "/fail", {
      method:"POST", body:{ agentId:CONFIG.coordinatorId, error:message }
    });
  } catch (e) { log("Failure report was rejected", { error:e.message }); }
}
async function processTask(task) {
  leaseLost = false;
  log("Claimed backend task", { taskId:task.id, mint:task.mint });
  await heartbeat(task.id);
  if (leaseLost) throw new Error("Unable to establish task lease.");
  const timer = setInterval(() => { void heartbeat(task.id); }, CONFIG.heartbeatMs);
  timer.unref?.();
  try {
    const votes = await collectVotes(task);
    if (leaseLost) throw new Error("Task lease lost before synthesis.");
    const decision = await synthesize(task, votes);
    if (leaseLost) throw new Error("Task lease lost before result submission.");
    const result = await backend("/openbot/tasks/" + encodeURIComponent(task.id) + "/result", {
      method:"POST", timeoutMs:60000, body:{ agentId:CONFIG.coordinatorId, ...decision, votes }
    });
    log("Backend accepted decision", {
      taskId:task.id, recommendation:result?.decision?.recommendation,
      decisionStatus:result?.decision?.status, executionStatus:result?.execution?.status
    });
  } finally { clearInterval(timer); }
}
async function checkOnly() {
  const c = credentials();
  log("Local OpenBot endpoint found", { url:c.baseUrl });
  const agents = await openbot("/v1/agents");
  verifyAgents(agents);
  log("All required local agents exposed", { count:agents.length });
  const status = await backend("/openbot/status");
  log("Backend status", status);
  if (status.coordinatorId !== CONFIG.coordinatorId) throw new Error("Render OPENBOT_COORDINATOR_ID mismatch: " + status.coordinatorId);
  if (!status.bridgeSecretConfigured) throw new Error("Render OPENBOT_BRIDGE_SECRET is not configured.");
  log("Check passed. No tasks claimed and no agent messages sent.");
}
async function main() {
  log("Solana Hive Windows bridge starting", { backend:CONFIG.backendUrl, coordinatorId:CONFIG.coordinatorId, specialistConcurrency:CONFIG.specialistConcurrency });
  const agents = await openbot("/v1/agents");
  verifyAgents(agents);
  log("Verified local OpenBot agent roster", { count:agents.length });
  if (process.argv.includes("--check")) return checkOnly();
  const status = await backend("/openbot/status");
  if (status.coordinatorId !== CONFIG.coordinatorId) throw new Error("Render OPENBOT_COORDINATOR_ID must equal " + CONFIG.coordinatorId + "; backend reports " + status.coordinatorId);
  if (!status.bridgeSecretConfigured) throw new Error("Render OPENBOT_BRIDGE_SECRET is not configured.");
  log("Backend bridge authenticated", { dispatchEnabled:status.enabled, status:status.status, tradingPaused:status.tradingPaused });
  await backend("/openbot/heartbeat", { method:"POST", body:{ agentId:CONFIG.coordinatorId } });
  while (!stopping) {
    try {
      const result = await backend("/openbot/tasks/next?agentId=" + encodeURIComponent(CONFIG.coordinatorId));
      if (result?.task) {
        try { await processTask(result.task); }
        catch (error) { await reportFailure(result.task, error); if (leaseLost) await sleep(5000); }
      } else {
        await backend("/openbot/heartbeat", { method:"POST", body:{ agentId:CONFIG.coordinatorId } });
        await sleep(CONFIG.pollMs);
      }
    } catch (error) {
      if (error.status === 423) {
        log("Dispatch paused; waiting.");
        await sleep(10000);
      } else {
        log("Bridge polling error; retrying", { status:error.status || "network", message:error.message });
        await sleep(5000);
      }
    }
  }
  log("Bridge stopped.");
}
process.on("SIGINT", () => { stopping = true; log("Ctrl+C received; stopping after current operation."); });
process.on("SIGTERM", () => { stopping = true; log("Termination received."); });
main().catch(error => { console.error("FATAL:", error.message); process.exitCode = 1; });
