import express from "express";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "256kb" }));

const allowedOrigins = (process.env.CORS_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const DATA_DIR = process.env.DATA_DIR || process.cwd();
mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, "solana_hive.json");
const now = () => new Date().toISOString();
const num = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;
const round = (v, places = 9) => Number(Number(v).toFixed(places));
const defaultAgents = [
  ["agent-219320a1-8849-418f-ade4-0af69aadf256","Token Scout","token_scout"],
  ["agent-5dd88929-5396-4a94-88c7-82f469e15403","Rug Detector","rug_detector"],
  ["agent-5e982c93-a0ff-420e-b1d6-4f6c56c265af","Technical Analyst","technical_analyst"],
  ["agent-8346d277-f7b4-47b6-a9fc-6ed2cb35a756","Social Intelligence","social_intelligence"],
  ["agent-04c58d41-56ee-49ae-8624-f921f72f03aa","Strategy Analyst","strategy_analyst"],
  ["agent-6d2bc89d-f7c3-4d76-96b1-e17cfd567716","Risk Manager","risk_manager"],
  ["agent-c63800a9-affe-4ec4-b664-c38c65b59d8f","Execution Trader","execution_trader"],
  ["agent-093b95cf-c497-44fd-97f7-176844749e4d","Portfolio Manager","portfolio_manager"]
].map(([id,name,role]) => ({ id, name, role, status:"idle", lastActivity:now() }));

function freshDb() {
  return {
    agents: defaultAgents, messages: [], events: [], tokens: [], positions: [], decisions: [],
    portfolio_config: { id:1, balance:1, initial_balance:1, max_positions:5, max_alloc:0.5, max_trade_sol:0.5, stop_loss:0.15, take_profit:0.3 },
    ledger: [], heartbeat: [], downtime: [], snapshots: [],
    experiment: { id:1, start_time:now() },
    openbot: { enabled:false, status:"disconnected", coordinatorId:process.env.OPENBOT_COORDINATOR_ID || "jarvis", lastHeartbeatAt:null, lastError:null },
    openbot_tasks: [],
    openbot_decisions: [],
    trading_paused: false
  };
}
function loadDb() {
  if (!existsSync(DB_FILE)) return freshDb();
  try {
    const saved = JSON.parse(readFileSync(DB_FILE, "utf8"));
    const base = freshDb();
    return { ...base, ...saved,
      agents: Array.isArray(saved.agents) && saved.agents.length ? saved.agents : base.agents,
      tokens: Array.isArray(saved.tokens) ? saved.tokens : [],
      positions: Array.isArray(saved.positions) ? saved.positions : [],
      decisions: Array.isArray(saved.decisions) ? saved.decisions : [],
      ledger: Array.isArray(saved.ledger) ? saved.ledger : [],
      heartbeat: Array.isArray(saved.heartbeat) ? saved.heartbeat : [],
      snapshots: Array.isArray(saved.snapshots) ? saved.snapshots : [],
      portfolio_config: { ...base.portfolio_config, ...(saved.portfolio_config || {}), max_alloc:0.5, max_trade_sol:0.5 },
      openbot: { ...base.openbot, ...(saved.openbot || {}), coordinatorId:process.env.OPENBOT_COORDINATOR_ID || saved.openbot?.coordinatorId || "jarvis" },
      openbot_tasks: Array.isArray(saved.openbot_tasks) ? saved.openbot_tasks : [],
      openbot_decisions: Array.isArray(saved.openbot_decisions) ? saved.openbot_decisions : [],
      trading_paused: Boolean(saved.trading_paused)
    };
  } catch (error) {
    console.error("Database file is invalid; refusing to overwrite it:", error.message);
    throw error;
  }
}
let db = loadDb();
function saveDb() {
  const temp = DB_FILE + ".tmp";
  writeFileSync(temp, JSON.stringify(db, null, 2), { mode: 0o600 });
  renameSync(temp, DB_FILE);
}

function update(collection, predicate, changes) {
  const records = db[collection];
  if (!Array.isArray(records)) {
    throw new TypeError(`Cannot update "${collection}": expected an array`);
  }
  const index = records.findIndex(predicate);
  if (index === -1) return false;
  const current = records[index];
  const patch = typeof changes === "function" ? changes(current) : changes;
  records[index] = { ...current, ...patch };
  return true;
}
// Agent auto-run state
const agentIntervals = new Map();
const AGENT_CYCLE_INTERVAL = 60000; // 60 seconds

// Agent communication logging
function logAgentChat(agentName, message, type = "info", relatedMint = null) {
  const chatEntry = {
    id: Date.now() + Math.floor(Math.random() * 10000),
    agent: agentName,
    message,
    type,
    relatedMint,
    timestamp: now()
  };
  db.agent_chats = db.agent_chats || [];
  db.agent_chats.push(chatEntry);
  if (db.agent_chats.length > 1000) db.agent_chats = db.agent_chats.slice(-1000);
  saveDb();
  broadcast({ type: "agent_chat", payload: chatEntry, timestamp: now() });
  return chatEntry;
}

// Broadcast agent status changes
function broadcastAgentStatus(agentId, status, currentTask = null) {
  const agent = db.agents.find(a => a.id === agentId);
  if (agent) {
    broadcast({ type: "agent_status", payload: { agentId, name: agent.name, status, currentTask }, timestamp: now() });
  }
}

// Broadcast new decision
function broadcastDecision(decision) {
  broadcast({ type: "agent_decision", payload: decision, timestamp: now() });
}

// Broadcast trade execution
function broadcastTrade(trade) {
  broadcast({ type: "trade_executed", payload: trade, timestamp: now() });
}

// Broadcast P&L update
function broadcastPnLUpdate() {
  const mark = portfolioMark();
  broadcast({
    type:"pnl_update",
    payload:{
      unrealized:mark.unrealizedPnl,
      realized:mark.realizedPnl,
      total:mark.totalPnl,
      balance:mark.availableBalance,
      marketValue:mark.marketValue,
      equity:mark.totalEquity,
      unpricedPositions:mark.unpricedPositions,
      marketDataUpdatedAt:mark.marketDataUpdatedAt,
      positions:mark.openPositions
    },
    timestamp:now()
  });
}

// Broadcast position update
function broadcastPositionUpdate(position) {
  broadcast({ type: "position_update", payload: publicPosition(position), timestamp: now() });
}

// OpenBot is the only decision-making runtime. This backend never simulates agent analysis.
function startAgentAutoRun(agentId) {
  const agent = db.agents.find(item => item.id === agentId);
  if (!agent) return false;
  db.openbot.enabled = true;
  db.openbot.status = isOpenBotConnected() ? "connected" : "awaiting_connection";
  update("agents", item => item.id === agentId, { status:"communicating", autoRun:true, currentTask:null, lastActivity:now() });
  saveDb();
  broadcastAgentStatus(agentId, "communicating", "Waiting for OpenBot runtime");
  return true;
}
function stopAgentAutoRun(agentId) {
  const agent = db.agents.find(item => item.id === agentId);
  if (!agent) return false;
  update("agents", item => item.id === agentId, { status:"idle", autoRun:false, currentTask:null, lastActivity:now() });
  saveDb();
  broadcastAgentStatus(agentId, "idle", null);
  return true;
}
function startAllAgents() {
  db.openbot.enabled = true;
  db.openbot.status = isOpenBotConnected() ? "connected" : "awaiting_connection";
  db.agents = db.agents.map(agent => ({ ...agent, status:"communicating", autoRun:true, currentTask:null, lastActivity:now() }));
  saveDb();
  logAgentChat("SYSTEM", "OpenBot control enabled. Waiting for the connected OpenBot coordinator; no local agent simulations are running.", "info");
  broadcast({ type:"hive_status", payload:{ status:db.openbot.status, runtime:"OPENBOT" }, timestamp:now() });
}
function stopAllAgents() {
  db.openbot.enabled = false;
  db.openbot.status = "paused";
  db.openbot_tasks = db.openbot_tasks.map(task => task.status === "pending" ? { ...task, status:"cancelled", completedAt:now() } : task);
  db.agents = db.agents.map(agent => ({ ...agent, status:"idle", autoRun:false, currentTask:null, lastActivity:now() }));
  saveDb();
  logAgentChat("SYSTEM", "OpenBot task dispatch paused. No agent decisions or trades will be generated locally.", "info");
  broadcast({ type:"hive_status", payload:{ status:"idle", runtime:"OPENBOT" }, timestamp:now() });
}

function isOpenBotConnected() {
  const heartbeat = Date.parse(db.openbot?.lastHeartbeatAt || "");
  return Number.isFinite(heartbeat) && Date.now() - heartbeat <= 45000;
}
function queueOpenBotAnalysis(mint) {
  const token = findToken(mint);
  if (!token) throw Object.assign(new Error("Token is not in the fresh verified market cache."), { status:404 });
  const existing = db.openbot_tasks.find(task => task.mint === mint && (
    (["pending","claimed"].includes(task.status) && Date.now() - Date.parse(task.createdAt) < 120000) ||
    (task.status==="completed" && Date.now() - Date.parse(task.completedAt || task.createdAt) < 30*60*1000)
  ));
  if (existing) return { ok:true, queued:existing.status!=="completed", duplicate:true, taskId:existing.id, status:existing.status, assignedTo:existing.assignedTo };
  const id = crypto.randomUUID();
  const task = {
    id, type:"analyze_token", status:"pending",
    assignedTo:db.openbot.coordinatorId || process.env.OPENBOT_COORDINATOR_ID || "jarvis",
    mint, tokenSnapshot:token,
    backendRiskScreen:analyseToken(token),
    portfolio:{ balance:db.portfolio_config.balance, initialBalance:db.portfolio_config.initial_balance, openPositions:openPositions().length, maxPositions:db.portfolio_config.max_positions, maxTradeSol:db.portfolio_config.max_trade_sol, tradingPaused:Boolean(db.trading_paused) },
    createdAt:now(), claimedAt:null, completedAt:null, result:null
  };
  db.openbot_tasks.push(task);
  db.openbot_tasks = db.openbot_tasks.slice(-1000);
  saveDb();
  recordEvent("openbot_task_queued", { taskId:id, mint, assignedTo:task.assignedTo });
  logAgentChat("SYSTEM", `Queued ${token.symbol} for OpenBot analysis. Awaiting real agent decisions.`, "analysis", mint);
  broadcast({ type:"openbot_task", payload:{ id, mint, status:task.status, assignedTo:task.assignedTo }, timestamp:now() });
  return { ok:true, queued:true, taskId:id, status:task.status, assignedTo:task.assignedTo };
}

// Initialize agent_chats array if not exists
if (!db.agent_chats) db.agent_chats = [];

function recordEvent(type, payload = {}) {
  db.events.push({ id:crypto.randomUUID(), type, payload, created_at:now() });
  if (db.events.length > 2000) db.events = db.events.slice(-2000);
  saveDb();
}
function addLedger(type, amount, reference = {}) {
  const entry = { id:Date.now() + Math.floor(Math.random()*1000), type, amount:round(amount), balance:round(db.portfolio_config.balance), reference, created_at:now() };
  db.ledger.push(entry);
  return entry;
}
const MARKET_DATA_MAX_AGE_MS = 8 * 60 * 1000;

function freshTokens() {
  const nowMs = Date.now();
  const cutoff = nowMs - MARKET_DATA_MAX_AGE_MS;
  return db.tokens.filter(token => {
    const updatedAt = Date.parse(token.updated_at || "");
    return Number.isFinite(updatedAt) && updatedAt >= cutoff && updatedAt <= nowMs + 30000;
  });
}

function findToken(mint) {
  return freshTokens().find(token => token.mint === mint);
}
function openPositions() { return db.positions.filter(p => p.status === "open" && p.qty > 0); }
function publicPosition(p) {
  const token = findToken(p.mint);
  const hasFreshMark = Boolean(token && num(token.priceSol) > 0);
  const price = hasFreshMark ? num(token.priceSol) : null;
  const value = hasFreshMark ? num(p.qty) * price : null;
  const cost = num(p.sol_invested) * (num(p.qty) / (num(p.original_qty) || num(p.qty) || 1));
  const pnl = hasFreshMark ? value - cost : null;
  return {
    ...p,
    symbol:token?.symbol || p.symbol || "UNKNOWN",
    current_price:price,
    market_value:value === null ? null : round(value),
    unrealized_pnl:pnl === null ? null : round(pnl),
    unrealized_pnl_pct:pnl === null || !cost ? null : round(pnl/cost*100,4),
    mark_status:hasFreshMark ? "available" : "unavailable",
    mark_updated_at:token?.updated_at || null,
    mark_source:token?.source || null
  };
}
function portfolioMark() {
  const open = openPositions().map(publicPosition);
  const priced = open.filter(p => p.mark_status === "available");
  const marketValue = priced.reduce((sum,p) => sum + num(p.market_value), 0);
  const unrealized = priced.reduce((sum,p) => sum + num(p.unrealized_pnl), 0);
  const unpricedPositions = open.length - priced.length;
  const realizedPnl = db.positions.reduce((sum,p) => sum + num(p.realized_pnl),0);
  return {
    openPositions:open,
    availableBalance:round(num(db.portfolio_config.balance)),
    marketValue:unpricedPositions ? null : round(marketValue),
    totalEquity:unpricedPositions ? null : round(num(db.portfolio_config.balance) + marketValue),
    unrealizedPnl:unpricedPositions ? null : round(unrealized),
    realizedPnl:round(realizedPnl),
    totalPnl:unpricedPositions ? null : round(realizedPnl + unrealized),
    unpricedPositions,
    pricedPositions:priced.length,
    marketDataUpdatedAt:freshTokens().reduce((latest,t) => !latest || Date.parse(t.updated_at)>Date.parse(latest) ? t.updated_at : latest,null),
    scanner:{ ...scannerStatus }
  };
}
function createSnapshot() {
  const cfg = db.portfolio_config;
  const mark = portfolioMark();
  const open = openPositions();
  const equity = mark.totalEquity;
  const previousPeak = db.snapshots.reduce((peak,s) => s.equity === null || s.equity === undefined ? peak : Math.max(peak,num(s.equity)), num(cfg.initial_balance,1));
  const peak = equity === null ? previousPeak : Math.max(previousPeak,equity);
  const snapshot = {
    id:Date.now(), ts:now(), balance:round(cfg.balance), equity,
    unrealizedPnl:mark.unrealizedPnl,
    pnl:equity === null ? null : round(equity-num(cfg.initial_balance,1)),
    drawdown:equity === null || !(peak>0) ? null : round((peak-equity)/peak,6),
    tokens:freshTokens().length, positions:open.length,
    unpricedPositions:mark.unpricedPositions
  };
  db.snapshots.push(snapshot);
  db.snapshots = db.snapshots.slice(-1000);
  saveDb();
  return snapshot;
}
function parseDexResponse(response, label) {
  if (!response.ok) throw new Error(`${label} returned HTTP ${response.status}`);
  const type = response.headers.get("content-type") || "";
  if (!type.includes("application/json")) throw new Error(`${label} returned non-JSON content (${type || "unknown content type"})`);
  return response.json();
}
async function fetchDex(url, label = "DexScreener", extraHeaders = {}) {
  const response = await fetch(url, { headers:{ accept:"application/json", "user-agent":"SolanaHive/1.0", ...extraHeaders }, signal:AbortSignal.timeout(12000) });
  return parseDexResponse(response, label);
}
let lastJupiterRequestAt = 0;
let jupiterQueue = Promise.resolve();
function fetchJupiter(url) {
  const task = jupiterQueue.then(async () => {
    // Jupiter keyless access is limited to 0.5 requests/second; keep a safe 2.1s gap.
    const wait = Math.max(0, 2100 - (Date.now() - lastJupiterRequestAt));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    lastJupiterRequestAt = Date.now();
    const headers = process.env.JUPITER_API_KEY ? { "x-api-key":process.env.JUPITER_API_KEY } : {};
    return fetchDex(url, "Jupiter", headers);
  });
  jupiterQueue = task.catch(() => {});
  return task;
}
const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
const scannerStatus = {
  status: "waiting",
  lastStartedAt: null,
  lastSuccessAt: null,
  lastFailureAt: null,
  lastError: null,
  source: null,
  scanned: 0,
  intervalMs: 180000,
  pumpPortal: { status:"connecting", connectedAt:null, lastEventAt:null, events:0, lastError:null }
};
const pumpDiscoveries = [];
const PUMP_DISCOVERY_TTL_MS = 30 * 60 * 1000;
function recordPumpDiscovery(event) {
  const mint = String(event.mint || event.tokenMint || event.ca || "").trim();
  if (!mint || mint.length < 32 || mint.length > 50) return;
  const createdAt = now();
  const existing = pumpDiscoveries.findIndex(token => token.mint === mint);
  const solUsd = cachedSolUsd();
  const virtualSol = num(event.vSolInBondingCurve);
  const virtualTokens = num(event.vTokensInBondingCurve);
  const estimatedPriceSol = virtualSol > 0 && virtualTokens > 0 ? virtualSol / virtualTokens : 0;
  const token = {
    mint,
    name:String(event.name || event.tokenName || event.symbol || "Unknown").slice(0,100),
    symbol:String(event.symbol || "UNKNOWN").slice(0,24),
    price:estimatedPriceSol > 0 && solUsd > 0 ? estimatedPriceSol * solUsd : 0,
    priceSol:estimatedPriceSol,
    solUsd,
    liquidity:null,
    volume24h:null,
    volume1h:null,
    marketCap:num(event.marketCapSol) > 0 && solUsd > 0 ? num(event.marketCapSol) * solUsd : 0,
    marketCapSol:num(event.marketCapSol),
    pairAddress:null,
    pairCreatedAt:Date.parse(event.timestamp) || Date.now(),
    updated_at:createdAt,
    source:"PumpPortal",
    discoveryStatus:"awaiting_market_data",
    marketDataStatus:"unverified",
    uri:event.uri || null,
    signature:event.signature || null,
    txns1h:{buys:0,sells:0},
    txns24h:{buys:0,sells:0}
  };
  if (existing >= 0) pumpDiscoveries[existing] = { ...pumpDiscoveries[existing], ...token };
  else pumpDiscoveries.unshift(token);
  const cutoff = Date.now() - PUMP_DISCOVERY_TTL_MS;
  for (let i=pumpDiscoveries.length-1;i>=0;i--) {
    if (Date.now() - Date.parse(pumpDiscoveries[i].updated_at) > PUMP_DISCOVERY_TTL_MS) pumpDiscoveries.splice(i,1);
  }
  if (pumpDiscoveries.length > 500) pumpDiscoveries.length = 500;
  scannerStatus.pumpPortal.lastEventAt = createdAt;
  scannerStatus.pumpPortal.events += 1;
  broadcast({ type:"token_discovered", payload:{ token, source:"PumpPortal" }, timestamp:createdAt });
  broadcast({ type:"market_update", payload:{ tokens:[token], source:"PumpPortal", discoveryOnly:true }, timestamp:createdAt });
}
let pumpPortalSocket = null;
let pumpPortalReconnectTimer = null;
let pumpPortalReconnectDelay = 3000;
function connectPumpPortal() {
  if (process.env.DISABLE_PUMPPORTAL === "1") {
    scannerStatus.pumpPortal.status = "disabled";
    return;
  }
  if (pumpPortalSocket && (pumpPortalSocket.readyState === WebSocket.OPEN || pumpPortalSocket.readyState === WebSocket.CONNECTING)) return;
  scannerStatus.pumpPortal.status = "connecting";
  const socket = new WebSocket("wss://pumpportal.fun/api/data");
  pumpPortalSocket = socket;
  socket.on("open", () => {
    pumpPortalReconnectDelay = 3000;
    scannerStatus.pumpPortal.status = "connected";
    scannerStatus.pumpPortal.connectedAt = now();
    scannerStatus.pumpPortal.lastError = null;
    socket.send(JSON.stringify({ method:"subscribeNewToken" }));
    socket.send(JSON.stringify({ method:"subscribeMigration" }));
    console.log("PumpPortal discovery stream connected (new-token and migration subscriptions)");
  });
  socket.on("message", raw => {
    try {
      const event = JSON.parse(raw.toString());
      if (event && (event.mint || event.tokenMint || event.ca)) recordPumpDiscovery(event);
    } catch (error) {
      console.warn("PumpPortal event parse failed:", error.message);
    }
  });
  socket.on("error", error => {
    scannerStatus.pumpPortal.lastError = error.message;
    if (/403|forbidden/i.test(error.message)) {
      // PumpPortal temporarily blocks clients that reconnect too aggressively.
      // Pause for an hour instead of hammering the endpoint every few seconds.
      pumpPortalReconnectDelay = 60 * 60 * 1000;
      scannerStatus.pumpPortal.status = "rate_limited";
    }
    console.warn("PumpPortal websocket error:", error.message);
  });
  socket.on("close", (code, reason) => {
    if (pumpPortalSocket === socket) pumpPortalSocket = null;
    scannerStatus.pumpPortal.status = "disconnected";
    scannerStatus.pumpPortal.lastError = `WebSocket closed (${code}): ${reason.toString().slice(0,120)}`;
    if (!pumpPortalReconnectTimer) {
      const delay = pumpPortalReconnectDelay;
      pumpPortalReconnectDelay = Math.min(60 * 60 * 1000, pumpPortalReconnectDelay * 2);
      pumpPortalReconnectTimer = setTimeout(() => {
        pumpPortalReconnectTimer = null;
        connectPumpPortal();
      }, delay);
      pumpPortalReconnectTimer.unref?.();
    }
  });
}
// Reuse the last known SOL/USD quote stored with market data. Avoid spending
// two extra provider requests on every pool scan (a major source of HTTP 429s).
let solUsdCache = {
  price: num(db.tokens.find(token => num(token.solUsd) > 0)?.solUsd),
  updatedAt: Date.now()
};
const SOL_USD_CACHE_MAX_AGE_MS = 30 * 60 * 1000;
function cachedSolUsd() {
  return solUsdCache.price > 0 && Date.now() - solUsdCache.updatedAt <= SOL_USD_CACHE_MAX_AGE_MS
    ? solUsdCache.price : 0;
}
function rememberSolUsd(price) {
  if (num(price) > 0) solUsdCache = { price:num(price), updatedAt:Date.now() };
  return num(price);
}
async function getSolUsdDex() {
  const cached = cachedSolUsd();
  if (cached > 0) return cached;
  const data = await fetchDex(`https://api.dexscreener.com/latest/dex/tokens/${WRAPPED_SOL_MINT}`);
  const pairs = (data.pairs || []).filter(p => p.chainId === "solana" && p.baseToken?.address === WRAPPED_SOL_MINT && num(p.priceUsd) > 0);
  pairs.sort((a,b) => num(b.liquidity?.usd)-num(a.liquidity?.usd));
  const price = num(pairs[0]?.priceUsd);
  if (!(price > 0)) throw new Error("Unable to resolve SOL/USD price from DexScreener");
  return rememberSolUsd(price);
}
async function getSolUsdGecko() {
  const cached = cachedSolUsd();
  if (cached > 0) return cached;
  try {
    const data = await fetchDex(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${WRAPPED_SOL_MINT}`, "GeckoTerminal");
    const attrs = data.data?.attributes || {};
    const price = num(attrs.price_usd || attrs.base_token_price_usd);
    if (price > 0) return rememberSolUsd(price);
  } catch (error) {
    console.warn("GeckoTerminal SOL price lookup failed:", error.message);
  }
  const fallback = await fetchDex("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", "CoinGecko");
  const price = num(fallback.solana?.usd);
  if (!(price > 0)) throw new Error("Unable to resolve SOL/USD reference price");
  return rememberSolUsd(price);
}
function normalizePair(p, solUsd) {
  const price = num(p.priceUsd);
  const liquidity = num(p.liquidity?.usd);
  if (p.chainId !== "solana" || !p.baseToken?.address || !(price > 0) || !(solUsd > 0)) return null;
  return {
    mint:p.baseToken.address, symbol:p.baseToken.symbol || "UNKNOWN", name:p.baseToken.name || p.baseToken.symbol || "Unknown",
    price, priceSol:price/solUsd, solUsd, liquidity, volume24h:num(p.volume?.h24), volume1h:num(p.volume?.h1), priceChange24h:num(p.priceChange?.h24),
    marketCap:num(p.marketCap || p.fdv), fdv:num(p.fdv), pairAddress:p.pairAddress || null, pairCreatedAt:p.pairCreatedAt || null,
    dexId:p.dexId || null,
    txns1h:{ buys:num(p.txns?.h1?.buys), sells:num(p.txns?.h1?.sells) },
    txns24h:{ buys:num(p.txns?.h24?.buys), sells:num(p.txns?.h24?.sells) },
    updated_at:now(), source:"DexScreener"
  };
}
async function scanDexScreener() {
  const [data, solUsd] = await Promise.all([
    fetchDex("https://api.dexscreener.com/latest/dex/search?q=SOL"),
    getSolUsdDex()
  ]);
  const pairs = Array.isArray(data.pairs) ? data.pairs : [];
  return pairs.map(p => normalizePair(p, solUsd)).filter(Boolean).filter(isNewPair);
}
async function scanJupiter() {
  const tokens = await fetchJupiter("https://api.jup.ag/tokens/v2/toptraded/24h?limit=100");
  if (!Array.isArray(tokens)) throw new Error("Jupiter token endpoint returned an unexpected response");
  const solPriceData = await fetchJupiter(`https://api.jup.ag/price/v3?ids=${WRAPPED_SOL_MINT}`);
  const solUsd = num(solPriceData?.[WRAPPED_SOL_MINT]?.usdPrice || solPriceData?.data?.[WRAPPED_SOL_MINT]?.usdPrice);
  if (!(solUsd > 0)) throw new Error("Jupiter did not return a valid SOL/USD reference price");
  return tokens.map(token => {
    const price = num(token.usdPrice);
    if (!token.id || !(price > 0)) return null;
    const stats = token.stats24h || {};
    const audit = token.audit || {};
    return {
      mint:token.id, symbol:token.symbol || "UNKNOWN", name:token.name || token.symbol || "Unknown",
      price, priceSol:price/solUsd, solUsd, liquidity:num(token.liquidity),
      volume24h:num(stats.buyVolume)+num(stats.sellVolume), priceChange24h:num(stats.priceChange),
      marketCap:num(token.mcap), fdv:num(token.fdv), holderCount:num(token.holderCount),
      organicScore:num(token.organicScore), isVerified:Boolean(token.isVerified), audit,
      pairAddress:null, dexId:"Jupiter", txns24h:{buys:num(stats.numBuys),sells:num(stats.numSells)},
      updated_at:now(), source:"Jupiter"
    };
  }).filter(Boolean);
}
function isNewPair(token) {
  const createdAt = Date.parse(token.poolCreatedAt || (token.pairCreatedAt ? new Date(Number(token.pairCreatedAt)).toISOString() : ""));
  const age = Date.now() - createdAt;
  return Number.isFinite(createdAt) && age >= 0 && age <= 24 * 60 * 60 * 1000;
}
async function scanGeckoTerminal() {
  const [data, solUsd] = await Promise.all([
    fetchDex("https://api.geckoterminal.com/api/v2/networks/solana/new_pools?include=base_token&page=1", "GeckoTerminal"),
    getSolUsdGecko()
  ]);
  const tokens = new Map((data.included || []).filter(item => item.type === "token").map(item => [item.id, item.attributes || {}]));
  return (data.data || []).map(pool => {
    const attrs = pool.attributes || {};
    const tokenId = pool.relationships?.base_token?.data?.id;
    const base = tokens.get(tokenId) || {};
    const mint = base.address || String(tokenId || "").replace(/^solana_/, "");
    const price = num(attrs.base_token_price_usd);
    if (!mint || !(price > 0) || !(solUsd > 0)) return null;
    return {
      mint, symbol:base.symbol || String(attrs.name || "UNKNOWN").split("/")[0].trim(),
      name:base.name || attrs.name || "Unknown",
      price, priceSol:price/solUsd, solUsd, liquidity:num(attrs.reserve_in_usd),
      volume1h:num(attrs.volume_usd?.h1), volume24h:num(attrs.volume_usd?.h24),
      priceChange24h:num(attrs.price_change_percentage?.h24),
      marketCap:num(attrs.market_cap_usd || attrs.fdv_usd), fdv:num(attrs.fdv_usd),
      pairAddress:attrs.address || null, poolCreatedAt:attrs.pool_created_at || null, dexId:pool.relationships?.dex?.data?.id || "GeckoTerminal",
      txns1h:{buys:num(attrs.transactions?.h1?.buys),sells:num(attrs.transactions?.h1?.sells)},
      txns24h:{buys:num(attrs.transactions?.h24?.buys),sells:num(attrs.transactions?.h24?.sells)},
      updated_at:now(), source:"GeckoTerminal"
    };
  }).filter(Boolean).filter(isNewPair);
}
async function scanTokens() {
  scannerStatus.status = "scanning";
  scannerStatus.lastStartedAt = now();
  scannerStatus.lastError = null;
  let pairs = [], source = "GeckoTerminal", primaryError = null;
  try {
    pairs = await scanGeckoTerminal();
    if (!pairs.length) throw new Error("No Solana pools created in the last 24 hours were returned by GeckoTerminal");
  } catch (error) {
    primaryError = error;
    console.warn("GeckoTerminal new-pair feed unavailable; trying DexScreener recent pairs:", error.message);
    source = "DexScreener";
    try {
      pairs = await scanDexScreener();
      if (!pairs.length) throw new Error("DexScreener returned no pairs created in the last 24 hours");
    } catch (fallbackError) {
      console.warn("DexScreener recent-pair feed unavailable; using Jupiter market-data fallback:", fallbackError.message);
      source = "Jupiter fallback (not a new-launch feed)";
      try {
        // Jupiter restores a usable, independently priced market list during
        // upstream new-pair outages. It is not represented as newly launched.
        pairs = (await scanJupiter()).filter(token =>
          num(token.price) > 0 && num(token.priceSol) > 0 && num(token.liquidity) > 0
        ).map(token => ({ ...token, source, marketDataStatus:"verified" }));
        if (!pairs.length) throw new Error("Jupiter returned no tokens with verified price and liquidity");
      } catch (jupiterError) {
        throw new Error(`All market feeds unavailable. GeckoTerminal: ${primaryError.message}. DexScreener: ${fallbackError.message}. Jupiter: ${jupiterError.message}`);
      }
    }
  }
  const best = new Map();
  for (const token of pairs) {
    if (!token) continue;
    const old = best.get(token.mint);
    if (!old || token.liquidity > old.liquidity) best.set(token.mint, token);
  }
  const scanned = [];
  for (const token of best.values()) {
    const idx = db.tokens.findIndex(t => t.mint === token.mint);
    if (idx >= 0) db.tokens[idx] = { ...db.tokens[idx], ...token };
    else db.tokens.push(token);
    scanned.push(token);
  }
  db.tokens.sort((a,b) => num(b.liquidity)-num(a.liquidity));
  db.tokens = db.tokens.slice(0, 500);
  saveDb();
  scannerStatus.status = "healthy";
  scannerStatus.lastSuccessAt = now();
  scannerStatus.lastError = null;
  scannerStatus.source = source;
  scannerStatus.scanned = scanned.length;
  console.log("Market scan completed:", { scanned:scanned.length, source });
  recordEvent("scan_completed", { scanned:scanned.length, source });
  broadcast({ type:"scan", payload:{ scanned:scanned.length, source, updatedAt:scannerStatus.lastSuccessAt }, timestamp:now() });
  broadcast({ type:"market_update", payload:{ tokens:scanned, scanner:{ ...scannerStatus } }, timestamp:now() });
  if (db.openbot.enabled) {
    const candidates=scanned.filter(isNewPair).sort((a,b)=>num(b.liquidity)-num(a.liquidity)).slice(0,5);
    for (const candidate of candidates) {
      try { queueOpenBotAnalysis(candidate.mint); }
      catch (error) { console.warn("Could not queue OpenBot analysis:",error.message); }
    }
  }
  const riskExits = evaluateRiskExits();
  if (riskExits.length) console.log("Automatic paper risk exits:", riskExits);
  createSnapshot();
  broadcastPnLUpdate();
  return scanned.length;
}

function executePaperTrade(token, source = "openbot", requestedAmount = null, decisionId = null) {
  const cfg = db.portfolio_config;
  const risk = analyseToken(token);
  const reject = reason => {
    const result = { executed:false, status:"blocked", reason, mint:token.mint, source };
    recordEvent("paper_trade_blocked", result);
    return result;
  };

  if (risk.recommendation === "REJECT") return reject("Backend hard-risk veto rejected this token");
  if (db.trading_paused) return reject("Trading kill switch is active");
  if (!(num(token.priceSol) > 0)) return reject("Missing valid SOL-denominated reference price");
  const utcDay=new Date(); utcDay.setUTCHours(0,0,0,0);
  const utcWeek=new Date(); utcWeek.setUTCHours(0,0,0,0); utcWeek.setUTCDate(utcWeek.getUTCDate()-6);
  const realizedSince=since=>db.ledger.filter(entry=>entry.type==="paper_sell" && Date.parse(entry.created_at)>=since.getTime()).reduce((sum,entry)=>sum+num(entry.reference?.realizedPnl),0);
  if (realizedSince(utcDay)<=-num(cfg.initial_balance,1)*0.02) return reject("Daily realized-loss limit reached");
  if (realizedSince(utcWeek)<=-num(cfg.initial_balance,1)*0.05) return reject("Weekly realized-loss limit reached");
  const currentExposure=openPositions().reduce((sum,p)=>sum+num(p.sol_invested)*(num(p.qty)/(num(p.original_qty)||num(p.qty)||1)),0);
  if (currentExposure>=num(cfg.initial_balance,1)*num(cfg.max_alloc,0.5)) return reject("Portfolio maximum exposure reached");
  if (openPositions().some(position => position.mint === token.mint)) return reject("An open paper position already exists for this token");
  if (openPositions().length >= num(cfg.max_positions)) return reject("Maximum open positions reached");

  const maximum = Math.min(num(cfg.balance), num(cfg.initial_balance) * num(cfg.max_alloc), num(cfg.max_trade_sol, 0.5));
  const amount = requestedAmount === null ? maximum : Math.min(num(requestedAmount), maximum);
  if (!(amount > 0)) return reject("Insufficient paper SOL balance");
  if (currentExposure + amount > num(cfg.initial_balance,1) * num(cfg.max_alloc,0.5) + 1e-12) {
    return reject("Requested order would exceed the portfolio exposure limit");
  }

  const slippageRate = 0.005;
  const feeRate = 0.0025;
  const execPrice = num(token.priceSol) * (1 + slippageRate);
  const fee = amount * feeRate;
  const qty = (amount - fee) / execPrice;
  if (!Number.isFinite(qty) || qty <= 0) return reject("Calculated paper order quantity is invalid");

  const id = Date.now() + Math.floor(Math.random() * 10000);
  const position = {
    id, mint:token.mint, symbol:token.symbol, qty, original_qty:qty,
    entry_price:execPrice, sol_invested:amount, entry_fee:fee, exit_qty:0,
    realized_pnl:0, status:"open", openbot_decision_id:decisionId, created_at:now()
  };
  cfg.balance = round(cfg.balance - amount);
  db.positions.push(position);
  addLedger("paper_buy", -amount, {
    positionId:id, mint:token.mint, qty, price:execPrice, fee, slippageRate,
    slippageCost:round(qty * (execPrice - num(token.priceSol))), openbotDecisionId:decisionId
  });
  saveDb();
  recordEvent("paper_trade_opened", { positionId:id, mint:token.mint, amount, qty, source });
  createSnapshot();
  const trade = { executed:true, status:"executed", mint:token.mint, positionId:id, amount, qty, source, position:publicPosition(position) };
  broadcastTrade({ position:publicPosition(position), action:"open", agent:"Solana Hive Paper Executor", source });
  broadcastPnLUpdate();
  return trade;
}


function executePaperExit(position, requestedQty, source = "manual") {
  const pos = db.positions.find(p => p.id === position.id && p.status === "open");
  if (!pos) return { ok:false, status:"blocked", reason:"Open position no longer exists" };
  const qty = num(requestedQty, -1);
  if (!(qty > 0) || qty > num(pos.qty) + 1e-12) {
    return { ok:false, status:"blocked", reason:"Exit quantity is invalid" };
  }
  const token = findToken(pos.mint);
  const marketPrice = num(token?.priceSol);
  if (!(marketPrice > 0)) return { ok:false, status:"blocked", reason:"No fresh SOL-denominated market price available" };

  const slippageRate = 0.005;
  const feeRate = 0.0025;
  const exitPrice = marketPrice * (1 - slippageRate);
  const gross = qty * exitPrice;
  const fee = gross * feeRate;
  const proceeds = gross - fee;
  const allocatedEntry = num(pos.sol_invested) * (qty / (num(pos.original_qty) || num(pos.qty)));
  const realized = proceeds - allocatedEntry;
  const slippageCost = qty * (marketPrice - exitPrice);

  pos.qty = round(Math.max(0, num(pos.qty) - qty));
  pos.exit_qty = round(num(pos.exit_qty) + qty);
  pos.realized_pnl = round(num(pos.realized_pnl) + realized);
  pos.exit_price = exitPrice;
  pos.exit_fee = round(num(pos.exit_fee) + fee);
  pos.updated_at = now();
  if (pos.qty <= 1e-12) {
    pos.qty = 0;
    pos.status = "closed";
    pos.closed_at = now();
  }

  db.portfolio_config.balance = round(db.portfolio_config.balance + proceeds);
  addLedger("paper_sell", proceeds, {
    positionId:pos.id, mint:pos.mint, qty, price:exitPrice, fee,
    realizedPnl:realized, slippageCost:round(slippageCost), source
  });
  saveDb();
  recordEvent(pos.status === "closed" ? "paper_position_closed" : "paper_position_reduced", {
    positionId:pos.id, mint:pos.mint, qty, proceeds, realizedPnl:realized, source
  });
  createSnapshot();
  broadcast({ type:"position_update", payload:{ position:publicPosition(pos), action:"close_or_reduce", source }, timestamp:now() });
  broadcastPnLUpdate();
  return {
    ok:true, positionId:pos.id, qty, exitPrice, proceeds, fee,
    realizedPnl:round(realized), remainingQty:pos.qty, status:pos.status,
    balance:db.portfolio_config.balance, source
  };
}

function evaluateRiskExits() {
  const cfg = db.portfolio_config;
  const stopLoss = Math.abs(num(cfg.stop_loss, 0.15));
  const takeProfit = Math.abs(num(cfg.take_profit, 0.30));
  const results = [];
  for (const pos of openPositions().slice()) {
    const token = findToken(pos.mint);
    const marketPrice = num(token?.priceSol);
    if (!(marketPrice > 0)) continue; // Never trigger an exit from stale or missing market data.
    const cost = num(pos.sol_invested) * (num(pos.qty) / (num(pos.original_qty) || num(pos.qty) || 1));
    if (!(cost > 0)) continue;
    const marketValue = num(pos.qty) * marketPrice;
    const pnlPct = (marketValue - cost) / cost;
    let reason = null;
    if (stopLoss > 0 && pnlPct <= -stopLoss) reason = "stop_loss";
    else if (takeProfit > 0 && pnlPct >= takeProfit) reason = "take_profit";
    if (!reason) continue;

    const result = executePaperExit(pos, pos.qty, reason);
    results.push({ ...result, trigger:reason, pnlPct:round(pnlPct * 100, 4) });
    if (result.ok) {
      logAgentChat("Risk Manager", `Automatic paper exit: ${reason.replace("_", " ")} triggered for ${pos.symbol || pos.mint.slice(0,8)} at ${round(pnlPct * 100, 2)}% mark-to-cost.`, "risk", pos.mint);
    }
  }
  return results;
}

function analyseToken(token) {
  const liq = num(token.liquidity);
  const ageTimestamp = Date.parse(token.poolCreatedAt || (token.pairCreatedAt ? new Date(Number(token.pairCreatedAt)).toISOString() : ""));
  const ageHours = Number.isFinite(ageTimestamp) ? Math.max(0, (Date.now() - ageTimestamp) / 3600000) : null;
  const isFreshLaunch = ageHours !== null && ageHours <= 2;
  const volume1h = num(token.volume1h);
  const volume24h = num(token.volume24h);
  const buys1h = num(token.txns1h?.buys), sells1h = num(token.txns1h?.sells);
  const buys24h = num(token.txns24h?.buys), sells24h = num(token.txns24h?.sells);
  const buys = isFreshLaunch && (buys1h + sells1h > 0) ? buys1h : buys24h;
  const sells = isFreshLaunch && (buys1h + sells1h > 0) ? sells1h : sells24h;
  const txns = buys + sells;
  const vol = isFreshLaunch && volume1h > 0 ? volume1h : volume24h;
  const change = num(token.priceChange24h);
  const fdv = num(token.fdv || token.marketCap);
  const flags = [];
  if (liq < 10000) flags.push("Liquidity below $10k");
  if (liq < 25000) flags.push("Thin liquidity");
  if (fdv > 0 && liq > 0 && fdv/liq > 100) flags.push("FDV is over 100x liquidity");
  if (change <= -50) flags.push("Severe 24h price decline");
  if (change >= 300) flags.push("Extreme 24h price spike");
  if (txns < (isFreshLaunch ? 5 : 20)) flags.push(isFreshLaunch ? "Low first-hour transaction activity" : "Low 24h transaction activity");
  if (sells > 0 && buys/sells > 5) flags.push("Buy/sell imbalance");
  if (!vol) flags.push(isFreshLaunch ? "First-hour volume not reported" : "No reported 24h volume");
  if (ageHours === null) flags.push("Pool age unavailable");
  const audit = token.audit || {};
  if (audit.isSus === true) flags.push("Provider flagged this token as suspicious");
  if (audit.mintAuthorityDisabled === false) flags.push("Mint authority is still enabled");
  if (audit.freezeAuthorityDisabled === false) flags.push("Freeze authority is still enabled");
  if (num(audit.topHoldersPercentage) >= 50) flags.push("Top holders control at least 50% of supply");
  if (num(token.organicScore) > 0 && num(token.organicScore) < 20) flags.push("Very low organic trading score");
  if (token.isVerified === false) flags.push("Not verified by Jupiter");

  let score;
  if (isFreshLaunch) {
    // Young pools must be scored on activity since launch, not on missing 24h history.
    const liquidityScore = Math.min(30, Math.log10(Math.max(liq,1)/1000 + 1) * 15);
    const volumeScore = Math.min(20, Math.log10(Math.max(vol,1)/500 + 1) * 10);
    const activityScore = Math.min(25, Math.log10(txns + 1) * 10);
    const buyPressureScore = txns > 0 ? Math.max(0, Math.min(15, (buys / txns) * 15)) : 0;
    const valuationScore = fdv > 0 && liq > 0 ? Math.max(0, 10 - Math.max(0, fdv/liq - 10)/20) : 6;
    score = liquidityScore + volumeScore + activityScore + buyPressureScore + valuationScore;
    if (liq < 10000) score -= 15;
    if (change <= -50 || change >= 300) score -= 15;
    if (fdv > 0 && liq > 0 && fdv/liq > 100) score -= 15;
    if (num(audit.topHoldersPercentage) >= 50) score -= 15;
    if (num(audit.organicScore) > 0 && num(audit.organicScore) < 20) score -= 10;
  } else {
    const liquidityScore = Math.min(25, Math.log10(Math.max(liq,1)/1000 + 1) * 12);
    const volumeScore = Math.min(20, Math.log10(Math.max(vol,1)/1000 + 1) * 10);
    const activityScore = Math.min(20, Math.log10(txns + 1) * 7);
    const momentumScore = change >= 0 ? Math.max(0, Math.min(15, 8 + change/20)) : Math.max(0, 8 + change/10);
    const valuationScore = fdv > 0 && liq > 0 ? Math.max(0, 20 - Math.max(0, fdv/liq - 10)/10) : 5;
    score = liquidityScore + volumeScore + activityScore + momentumScore + valuationScore;
    if (liq < 10000) score -= 25;
    if (change <= -50 || change >= 300) score -= 15;
    if (fdv > 0 && liq > 0 && fdv/liq > 100) score -= 15;
    if (audit.isSus === true) score -= 30;
    if (audit.mintAuthorityDisabled === false) score -= 20;
    if (audit.freezeAuthorityDisabled === false) score -= 20;
    if (num(audit.topHoldersPercentage) >= 70) score -= 20;
    if (num(token.organicScore) > 0 && num(token.organicScore) < 20) score -= 10;
    if (token.isVerified === false) score -= 3;
  }
  score = Math.round(Math.max(0,Math.min(100,score)));
  // Unknown authority/holder metadata is not treated as a confirmed exploit.
  // Explicit dangerous values remain hard vetoes.
  const critical = liq < 5000 || change <= -70 ||
    (fdv > 0 && liq > 0 && fdv/liq > 250) ||
    audit.isSus === true || audit.mintAuthorityDisabled === false ||
    audit.freezeAuthorityDisabled === false || num(audit.topHoldersPercentage) >= 70;
  const buyThreshold = isFreshLaunch ? 65 : 70;
  const recommendation = critical || score < 45 ? "REJECT" : score >= buyThreshold ? "BUY" : "HOLD";
  const confidence = Math.round(Math.min(95, 50 + Math.abs(score-50)*0.8 + (txns > 100 ? 5 : 0)));
  return {
    score, recommendation, confidence, flags,
    profile:isFreshLaunch ? "new_launch" : "established",
    ageHours:ageHours === null ? null : round(ageHours,2),
    metrics:{ liquidity:liq, volume1h, volume24h, priceChange24h:change, transactions1h:buys1h+sells1h,
      transactions24h:buys24h+sells24h, buys24h:buys, sells24h:sells, fdv,
      fdvToLiquidity:fdv && liq ? round(fdv/liq,2) : null,
      organicScore:num(token.organicScore), holderCount:num(token.holderCount),
      isVerified:token.isVerified ?? null, audit }
  };
}
function addDecision(mint, agent, findings, confidence, recommendation, analysis) {
  const decision = { id:Date.now()+Math.floor(Math.random()*10000), mint, agent, findings, confidence, recommendation, score:analysis.score, risk_flags:analysis.flags, created_at:now() };
  db.decisions.push(decision);
  if (db.decisions.length > 5000) db.decisions = db.decisions.slice(-5000);
  return decision;
}
function runAnalysis(mint) {
  return queueOpenBotAnalysis(mint);
}

function bearerMatches(req, secret) {
  if (!secret || secret.length < 32) return false;
  const header = req.headers.authorization || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(supplied), b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a,b);
}
function requireApiKey(req,res,next) {
  const apiSecret = process.env.API_SECRET;
  const bridgeSecret = req.path.startsWith("/openbot/") ? process.env.OPENBOT_BRIDGE_SECRET : null;
  if ((!apiSecret || apiSecret.length < 32) && (!bridgeSecret || bridgeSecret.length < 32)) {
    return res.status(503).json({ error:"API authentication is not configured. Set API_SECRET and OPENBOT_BRIDGE_SECRET." });
  }
  if (!bearerMatches(req, apiSecret) && !bearerMatches(req, bridgeSecret)) return res.status(401).json({ error:"Unauthorized" });
  next();
}
function requireOpenBotKey(req,res,next) {
  const secret=process.env.OPENBOT_BRIDGE_SECRET;
  if (!secret || secret.length<32) return res.status(503).json({error:"OpenBot bridge authentication is not configured."});
  if (!bearerMatches(req,secret)) return res.status(401).json({error:"Invalid OpenBot bridge credentials."});
  next();
}
app.get("/", (_req,res) => res.json({ status:"ok", service:"solana-hive-api", time:now() }));
app.get("/health", (_req,res) => res.json({
  status:"ok",
  authConfigured:Boolean(process.env.API_SECRET && process.env.API_SECRET.length>=32),
  durableStorageConfigured:process.env.DURABLE_STORAGE_CONFIRMED==="1",
  openbotBridgeConfigured:Boolean(process.env.OPENBOT_BRIDGE_SECRET && process.env.OPENBOT_BRIDGE_SECRET.length>=32),
  time:now()
}));
app.use(requireApiKey);

app.get("/agents", (_req,res) => res.json(db.agents));

app.get("/openbot/status", (_req,res) => res.json({
  enabled:Boolean(db.openbot.enabled),
  status:!db.openbot.enabled ? (db.openbot.status==="paused" ? "paused" : "disconnected") : (isOpenBotConnected() ? "connected" : "awaiting_connection"),
  coordinatorId:db.openbot.coordinatorId,
  lastHeartbeatAt:db.openbot.lastHeartbeatAt,
  pendingTasks:db.openbot_tasks.filter(task=>task.status==="pending").length,
  claimedTasks:db.openbot_tasks.filter(task=>task.status==="claimed").length,
  completedTasks:db.openbot_tasks.filter(task=>task.status==="completed").length,
  bridgeSecretConfigured:Boolean(process.env.OPENBOT_BRIDGE_SECRET && process.env.OPENBOT_BRIDGE_SECRET.length>=32),
  tradingPaused:Boolean(db.trading_paused)
}));
app.post("/openbot/heartbeat", requireOpenBotKey, (req,res) => {
  const agentId=String(req.body?.agentId || "").trim();
  if (!agentId || agentId !== String(db.openbot.coordinatorId || "jarvis")) return res.status(403).json({error:"Heartbeat agent does not match configured OpenBot coordinator."});
  const taskId=String(req.body?.taskId || "");
  if (taskId) {
    const activeTask=db.openbot_tasks.find(item=>item.id===taskId && item.assignedTo===agentId && item.status==="claimed");
    if (!activeTask) return res.status(409).json({error:"Heartbeat taskId is not an active task claimed by this coordinator."});
    activeTask.leaseExpiresAt=new Date(Date.now()+120000).toISOString();
  }
  db.openbot.lastHeartbeatAt=now();
  db.openbot.status="connected";
  db.openbot.lastError=null;
  saveDb();
  broadcast({type:"openbot_status",payload:{status:"connected",agentId,lastHeartbeatAt:db.openbot.lastHeartbeatAt,taskId:taskId||null},timestamp:now()});
  res.json({ok:true,status:"connected",serverTime:now(),leaseExtended:Boolean(taskId)});
});
app.get("/openbot/tasks/next", requireOpenBotKey, (req,res) => {
  const agentId=String(req.query.agentId || "").trim();
  if (!agentId || agentId !== String(db.openbot.coordinatorId || "jarvis")) return res.status(403).json({error:"Agent is not the configured OpenBot coordinator."});
  if (!db.openbot.enabled) return res.status(423).json({error:"OpenBot dispatch is paused."});
  for (const stale of db.openbot_tasks) {
    if (stale.status==="claimed" && Date.parse(stale.leaseExpiresAt || "")<Date.now()) {
      stale.status="pending";
      stale.claimedAt=null;
      stale.leaseExpiresAt=null;
    }
  }
  const task=db.openbot_tasks.find(item => item.assignedTo===agentId && item.status==="pending");
  if (!task) return res.json({task:null});
  task.status="claimed";
  task.claimedAt=now();
  task.leaseExpiresAt=new Date(Date.now()+120000).toISOString();
  db.agents=db.agents.map(agent=>({...agent,status:"analyzing",currentTask:`OpenBot coordinator analyzing ${task.mint.slice(0,8)}…`,lastActivity:now()}));
  db.openbot.lastHeartbeatAt=now();
  db.openbot.status="connected";
  saveDb();
  res.json({task});
});
app.post("/openbot/tasks/:id/result", requireOpenBotKey, (req,res) => {
  const task=db.openbot_tasks.find(item=>item.id===req.params.id);
  if (!task) return res.status(404).json({error:"OpenBot task not found."});
  if (task.status==="completed") return res.status(409).json({error:"Task has already been completed."});
  if (task.status!=="claimed") return res.status(409).json({error:"Task must be claimed by the OpenBot coordinator before a result can be submitted."});
  const agentId=String(req.body?.agentId || "").trim();
  if (agentId !== String(db.openbot.coordinatorId || "jarvis") || agentId !== task.assignedTo) return res.status(403).json({error:"Result must come from the assigned OpenBot coordinator."});
  const recommendation=String(req.body?.recommendation || "").toUpperCase();
  const allowed=["BUY","HOLD","REJECT"];
  if (!allowed.includes(recommendation)) return res.status(400).json({error:"recommendation must be BUY, HOLD, or REJECT."});
  const votes=Array.isArray(req.body?.votes) ? req.body.votes : [];
  const requiredRoles=["token_scout","rug_detector","technical_analyst","social_intelligence","strategy_analyst","risk_manager","execution_trader","portfolio_manager"];
  const normalizedVotes=votes.map(v=>({
    agent:String(v.agent || "").slice(0,80),
    role:String(v.role || "").toLowerCase(),
    recommendation:String(v.recommendation || "").toUpperCase(),
    confidence:Math.max(0,Math.min(100,num(v.confidence))),
    findings:String(v.findings || v.rationale || "").slice(0,4000),
    evidence:Array.isArray(v.evidence) ? v.evidence.slice(0,20).map(item=>String(item).slice(0,500)) : [],
    riskFlags:Array.isArray(v.riskFlags) ? v.riskFlags.slice(0,30).map(item=>String(item).slice(0,300)) : []
  }));
  const presentRoles=new Set(normalizedVotes.map(v=>v.role));
  const missingRoles=requiredRoles.filter(role=>!presentRoles.has(role));
  if (missingRoles.length || normalizedVotes.length!==requiredRoles.length || presentRoles.size!==requiredRoles.length) {
    return res.status(400).json({error:"OpenBot result must contain exactly one vote from each of the eight specialist roles.",missingRoles});
  }
  if (normalizedVotes.some(v=>!v.agent || !allowed.includes(v.recommendation) || !v.findings || !v.evidence.length)) {
    return res.status(400).json({error:"Each agent vote needs a name, valid recommendation, findings, and at least one evidence item (including an explicit unavailable-data note when applicable)."});
  }
  const riskVote=normalizedVotes.find(v=>v.role==="risk_manager");
  const executionVote=normalizedVotes.find(v=>v.role==="execution_trader");
  const token=findToken(task.mint);
  if (!token) return res.status(409).json({error:"Market data expired before the OpenBot decision arrived. Refresh market data and re-run analysis."});
  const decisionId=crypto.randomUUID();
  const decision={
    id:decisionId,taskId:task.id,mint:task.mint,coordinator:agentId,
    recommendation,confidence:Math.max(0,Math.min(100,num(req.body?.confidence))),
    rationale:String(req.body?.rationale || "").slice(0,5000),
    votes:normalizedVotes,source:"openbot",status:"recorded",createdAt:now()
  };
  for (const vote of normalizedVotes) {
    const row={id:Date.now()+Math.floor(Math.random()*100000),mint:task.mint,agent:vote.agent,role:vote.role,findings:vote.findings,evidence:vote.evidence,confidence:vote.confidence,recommendation:vote.recommendation,risk_flags:vote.riskFlags,source:"openbot",taskId:task.id,decisionId,created_at:now()};
    db.decisions.push(row);
    logAgentChat(vote.agent, `${vote.recommendation}: ${vote.findings.slice(0,240)}`, vote.recommendation==="REJECT"?"warning":"decision", task.mint);
  }
  let execution={executed:false,status:"not_eligible",reason:"OpenBot did not approve a BUY trade",mint:task.mint};
  const backendRisk=analyseToken(token);
  const requestedAmount=num(req.body?.proposedTradeSol,0);
  const cfg=db.portfolio_config;
  const maxAmount=Math.min(num(cfg.balance),num(cfg.initial_balance)*num(cfg.max_alloc),num(cfg.max_trade_sol,0.5));
  const hardVeto=backendRisk.recommendation==="REJECT";
  const finalConfidence=Math.max(0,Math.min(100,num(req.body?.confidence)));
  const specialistApproval=riskVote.recommendation!=="REJECT" && riskVote.confidence>=60 && executionVote.recommendation==="BUY" && executionVote.confidence>=65;
  if (recommendation==="BUY") {
    const reasons=[];
    if (!db.openbot.enabled) reasons.push("OpenBot dispatch is paused");
    if (db.trading_paused) reasons.push("Trading kill switch is active");
    if (hardVeto) reasons.push("Backend hard-risk veto: "+backendRisk.flags.join("; "));
    if (!specialistApproval) reasons.push("Risk Manager must not veto (confidence >= 60) and Execution Trader must approve (confidence >= 65)");
    if (finalConfidence<65) reasons.push("Jarvis final confidence must be at least 65");
    if (!(requestedAmount>0) || requestedAmount>maxAmount+1e-12) reasons.push("proposedTradeSol must be positive and within backend position limits");
    if (reasons.length) {
      decision.status="blocked";
      execution={executed:false,status:"blocked",reason:reasons.join("; "),mint:task.mint};
    } else {
      decision.status="approved";
      execution=executePaperTrade(token,"openbot",requestedAmount,decisionId);
      decision.status=execution.executed?"executed":"blocked";
    }
  } else {
    decision.status="recorded";
  }
  decision.execution=execution;
  db.openbot_decisions.push(decision);
  db.openbot_decisions=db.openbot_decisions.slice(-2000);
  task.status="completed";
  task.completedAt=now();
  task.result={decisionId,recommendation,status:decision.status,execution};
  db.openbot.lastHeartbeatAt=now();
  db.openbot.status="connected";
  db.agents=db.agents.map(agent=>{
    const vote=normalizedVotes.find(item=>item.role===agent.role);
    return vote ? {...agent,status:"idle",lastActivity:now(),latestFindings:vote.findings} : agent;
  });
  saveDb();
  recordEvent("openbot_decision_recorded",{taskId:task.id,decisionId,mint:task.mint,recommendation,status:decision.status,execution:execution.status});
  broadcast({type:"openbot_decision",payload:decision,timestamp:now()});
  broadcast({type:"analysis_complete",payload:{mint:task.mint,decision,execution},timestamp:now()});
  broadcastPnLUpdate();
  res.json({ok:true,decision,execution});
});
app.post("/openbot/tasks/:id/fail", requireOpenBotKey, (req,res) => {
  const task=db.openbot_tasks.find(item=>item.id===req.params.id);
  if (!task) return res.status(404).json({error:"OpenBot task not found."});
  if (String(req.body?.agentId || "")!==String(db.openbot.coordinatorId || "jarvis") || task.assignedTo!==String(req.body?.agentId || "")) return res.status(403).json({error:"Only the assigned OpenBot coordinator can fail this task."});
  task.status="failed";
  task.completedAt=now();
  task.error=String(req.body?.error || "OpenBot agent task failed").slice(0,1000);
  db.openbot.lastError=task.error;
  saveDb();
  recordEvent("openbot_task_failed",{taskId:task.id,mint:task.mint,error:task.error});
  res.json({ok:true,status:"failed"});
});

// Agent control endpoints
app.post("/agents/start", (_req,res) => { startAllAgents(); res.json({ ok:true, message:"OpenBot dispatch enabled; waiting for the local coordinator connection." }); });
app.post("/agents/stop", (_req,res) => { stopAllAgents(); res.json({ ok: true, message: "All agents stopped" }); });
app.post("/agents/:id/start", (req,res) => { const agent = db.agents.find(a => a.id === req.params.id); if (!agent) return res.status(404).json({ error:"Agent not found" }); startAgentAutoRun(req.params.id); res.json({ok:true,agent:db.agents.find(a=>a.id===req.params.id)}); });
app.post("/agents/:id/stop", (req,res) => { const agent = db.agents.find(a => a.id === req.params.id); if (!agent) return res.status(404).json({ error: "Agent not found" }); stopAgentAutoRun(req.params.id); res.json({ ok: true, agent: { ...agent, status: "idle", autoRun: false } }); });

// Agent chat history
app.get("/agents/chat", (req,res) => { const limit = Math.min(500, Math.max(1, num(req.query.limit, 200))); res.json((db.agent_chats || []).slice().reverse().slice(0, limit)); });

app.get("/tokens", (_req,res) => {
  const marketTokens = freshTokens().sort((a,b) => num(b.liquidity)-num(a.liquidity));
  const seen = new Set(marketTokens.map(token => token.mint));
  const discoveries = pumpDiscoveries.filter(token => !seen.has(token.mint));
  res.json([...marketTokens, ...discoveries].slice(0, 500));
});
app.get("/scanner/discoveries", (_req,res) => res.json(pumpDiscoveries));
app.get("/scanner/status", (_req,res) => res.json({
  ...scannerStatus,
  inProgress: scanInProgress
}));
app.get("/events", (req,res) => {
  const limit = Math.min(500, Math.max(1, num(req.query.limit, 200)));
  res.json(db.events.slice().reverse().slice(0, limit));
});
app.post("/scan", async (_req,res,next) => {
  try {
    res.json({ scanned:await scanTokens() });
  } catch(e) {
    scannerStatus.status = "error";
    scannerStatus.lastError = e.message;
    scannerStatus.lastFailureAt = now();
    recordEvent("scan_failed", { error:e.message });
    next(e);
  }
});
app.get("/decisions", (req,res) => { const limit=Math.min(500,Math.max(1,num(req.query.limit,200))); res.json(db.decisions.slice().reverse().slice(0,limit)); });
app.post("/analysis-cycle", (req,res,next) => {
  try {
    if(!req.body?.mint) return res.status(400).json({error:"mint is required"});
    const token = findToken(req.body.mint);
    if (!token) {
      const discovery = pumpDiscoveries.find(item => item.mint === req.body.mint);
      if (discovery) return res.status(409).json({error:"Token discovered but market data is not verified yet",code:"MARKET_DATA_PENDING",token:discovery});
      return res.status(404).json({error:"Token not found in the current market cache. Wait for discovery/market-data hydration or run a scan."});
    }
    res.json(runAnalysis(req.body.mint));
  } catch(e) { next(e); }
});
app.get("/score/:mint/security", (req,res) => {
  const token=findToken(req.params.mint);
  if (!token) return res.status(404).json({error:"Token not found in the fresh market cache."});
  const audit=token.audit || {};
  res.json({security:{
    status:"unavailable",
    error:"No independent RugCheck security provider is configured. Market-feed metadata is not an independent security audit.",
    checkedAt:null,
    mintAuthorityDisabled:typeof audit.mintAuthorityDisabled==="boolean"?audit.mintAuthorityDisabled:null,
    freezeAuthorityDisabled:typeof audit.freezeAuthorityDisabled==="boolean"?audit.freezeAuthorityDisabled:null,
    topHoldersPercentage:num(audit.topHoldersPercentage)||null,
    liquidityUsd:num(token.liquidity)||null,
    risks:[]
  }});
});
const chartCache=new Map();
app.get("/chart/:mint", async (req,res,next) => {
  try {
    const token=findToken(req.params.mint);
    if (!token) return res.status(404).json({error:"Token not found in the fresh market cache."});
    const timeframe=String(req.query.tf || "15m");
    const timeframes={"1m":["minute",1],"5m":["minute",5],"15m":["minute",15],"1h":["hour",1],"4h":["hour",4],"1d":["day",1]};
    if (!timeframes[timeframe]) return res.status(400).json({error:"Unsupported timeframe. Use 1m, 5m, 15m, 1h, 4h, or 1d."});
    const pool=String(token.pairAddress || "");
    if (!pool) return res.status(409).json({error:"No verified pool address is available for this token yet."});
    const key=req.params.mint+":"+timeframe;
    const cached=chartCache.get(key);
    if (cached && Date.now()-cached.cachedAt<30000) return res.json({...cached.payload,stale:false});
    const [unit,aggregate]=timeframes[timeframe];
    const url=`https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(pool)}/ohlcv/${unit}?aggregate=${aggregate}&limit=120`;
    const data=await fetchDex(url,"GeckoTerminal OHLCV");
    const rows=data?.data?.attributes?.ohlcv_list;
    if (!Array.isArray(rows)) throw new Error("GeckoTerminal returned no OHLCV candle array.");
    const candles=rows.map(row=>({time:num(row[0]),open:num(row[1]),high:num(row[2]),low:num(row[3]),close:num(row[4]),volume:num(row[5])}))
      .filter(candle=>candle.time>0&&candle.open>0&&candle.high>0&&candle.low>0&&candle.close>0)
      .sort((a,b)=>a.time-b.time);
    const payload={mint:token.mint,timeframe,candles,source:"GeckoTerminal",poolAddress:pool,updatedAt:now(),fallback:false,stale:false};
    chartCache.set(key,{cachedAt:Date.now(),payload});
    return res.json(payload);
  } catch(error) {
    const key=req.params.mint+":"+String(req.query.tf || "15m");
    const cached=chartCache.get(key);
    if (cached) return res.json({...cached.payload,stale:true,fallback:true,error:error.message});
    return next(error);
  }
});
app.get("/score/:mint", (req,res) => {
  const token=findToken(req.params.mint);
  if(token) return res.json({mint:token.mint,...analyseToken(token),marketDataStatus:"verified",timestamp:now()});
  const discovery=pumpDiscoveries.find(item=>item.mint===req.params.mint);
  if(discovery) return res.status(200).json({
    mint:discovery.mint, name:discovery.name, symbol:discovery.symbol,
    recommendation:"PENDING", score:null, liquidity:null, price:null, priceSol:null,
    marketDataStatus:"awaiting_market_data", source:"PumpPortal",
    message:"Token creation detected. Waiting for a market pool and independently verified price/liquidity data.",
    timestamp:now()
  });
  return res.status(404).json({error:"Token not found in the current market cache. Run a scan or wait for the discovery feed."});
});

app.post("/paper-trade", (_req,res) => {
  res.status(403).json({error:"Direct paper orders are disabled. Trades can only be submitted by the authenticated OpenBot decision pipeline."});
});
app.post("/partial-exit", (req,res) => {
  const positionId = num(req.body?.positionId, -1);
  const pos = db.positions.find(p => p.id === positionId && p.status === "open");
  if (!pos) return res.status(404).json({error:"Open position not found"});
  const result = executePaperExit(pos, req.body?.qty, "manual");
  if (!result.ok) return res.status(400).json({error:result.reason});
  res.json(result);
});
app.post("/risk-veto", (req,res) => { const mint=String(req.body?.mint||""); const decision={id:Date.now(),mint,agent:"Risk Manager",findings:String(req.body?.reason||"Manual risk veto"),confidence:100,recommendation:"REJECT",created_at:now()}; db.decisions.push(decision); saveDb(); res.json({vetoed:true,mint}); });

app.get("/portfolio", (_req,res) => res.json({ config:db.portfolio_config, ...portfolioMark() }));
app.get("/portfolio/config", (_req,res) => res.json(db.portfolio_config));
app.post("/kill-switch", (_req,res) => {
  db.trading_paused=true;
  db.openbot.enabled=false;
  db.openbot.status="paused";
  db.openbot_tasks=db.openbot_tasks.map(task=>task.status==="pending"?{...task,status:"cancelled",completedAt:now()}:task);
  saveDb();
  recordEvent("trading_kill_switch_activated",{at:now()});
  broadcast({type:"hive_status",payload:{status:"paused",reason:"kill_switch"},timestamp:now()});
  res.json({ok:true,tradingPaused:true});
});
app.post("/resume-paper-trading", (_req,res) => {
  db.trading_paused=false;
  saveDb();
  recordEvent("paper_trading_resumed",{at:now()});
  res.json({ok:true,tradingPaused:false,openbotEnabled:Boolean(db.openbot.enabled)});
});
app.get("/risk/status", (_req,res) => {
  const cfg=db.portfolio_config;
  const positions=openPositions();
  const openExposure=positions.reduce((sum,p)=>sum+num(p.sol_invested)*(num(p.qty)/(num(p.original_qty)||num(p.qty)||1)),0);
  const initial=num(cfg.initial_balance,1);
  const today=new Date(); today.setUTCHours(0,0,0,0);
  const weekStart=new Date(); weekStart.setUTCHours(0,0,0,0); weekStart.setUTCDate(weekStart.getUTCDate()-6);
  const realizedSince=since=>db.ledger.filter(entry=>entry.type==="paper_sell" && Date.parse(entry.created_at)>=since.getTime()).reduce((sum,entry)=>sum+num(entry.reference?.realizedPnl),0);
  const dailyNetPnl=round(realizedSince(today)), weeklyNetPnl=round(realizedSince(weekStart));
  const dailyLossLimitSol=initial*0.02, weeklyLossLimitSol=initial*0.05;
  const maxExposure=initial*num(cfg.max_alloc,0.5);
  const breachedRules=[];
  if (dailyNetPnl<=-dailyLossLimitSol) breachedRules.push("daily_loss_limit");
  if (weeklyNetPnl<=-weeklyLossLimitSol) breachedRules.push("weekly_loss_limit");
  if (openExposure>maxExposure+1e-9) breachedRules.push("max_exposure");
  const tradingPaused=Boolean(db.trading_paused);
  res.json({
    totalExposurePct:initial>0?round(openExposure/initial*100,2):0,
    positionCount:positions.length,maxPositions:num(cfg.max_positions),
    maxAllocPct:num(cfg.max_alloc)*100,stopLossPct:num(cfg.stop_loss)*100,takeProfitPct:num(cfg.take_profit)*100,
    breached:breachedRules.length>0,breachedRules,canOpenTrade:!tradingPaused&&breachedRules.length===0&&positions.length<num(cfg.max_positions)&&openExposure<maxExposure,
    tradingPaused,maxRiskPerTrade:initial*0.005,dailyLossLimitSol,dailyNetPnl,weeklyLossLimitSol,weeklyNetPnl,
    openExposure:round(openExposure),maxExposure:round(maxExposure),blockedReasons:[...(tradingPaused?["kill_switch_active"]:[]),...breachedRules]
  });
});
app.get("/positions", (_req,res) => res.json(db.positions.map(publicPosition)));
app.get("/trade-history", (_req,res) => res.json(db.positions.slice().reverse()));
app.get("/portfolio/reconciliation", (_req,res) => {
  const open=openPositions();
  const openCost=open.reduce((sum,p)=>sum+num(p.sol_invested)*(num(p.qty)/(num(p.original_qty)||num(p.qty)||1)),0);
  const marks=open.map(p=>({position:p,token:findToken(p.mint)}));
  const unpricedPositions=marks.filter(item=>!(num(item.token?.priceSol)>0)).length;
  const openValue=unpricedPositions ? null : marks.reduce((sum,item)=>sum+num(item.position.qty)*num(item.token.priceSol),0);
  const ledgerNet=db.ledger.reduce((sum,entry)=>sum+num(entry.amount),0);
  res.json({
    balance:db.portfolio_config.balance,ledger:db.ledger,openCost:round(openCost),
    openMarketValue:openValue===null?null:round(openValue),unpricedPositions,ledgerNet:round(ledgerNet),
    reconciled:Math.abs(db.portfolio_config.balance-(db.portfolio_config.initial_balance+ledgerNet))<1e-7
  });
});
app.get("/performance", (_req,res) => {
  const closed=db.positions.filter(p=>p.status==="closed");
  const wins=closed.filter(p=>num(p.realized_pnl)>0), losses=closed.filter(p=>num(p.realized_pnl)<0);
  const realized=db.positions.reduce((s,p)=>s+num(p.realized_pnl),0);
  const marks=openPositions().map(publicPosition);
  const unrealizedComplete=marks.every(p=>p.mark_status==="available");
  const unrealized=unrealizedComplete?marks.reduce((s,p)=>s+num(p.unrealized_pnl),0):null;
  const grossWins=wins.reduce((s,p)=>s+num(p.realized_pnl),0), grossLoss=Math.abs(losses.reduce((s,p)=>s+num(p.realized_pnl),0));
  const fees=db.positions.reduce((s,p)=>s+num(p.entry_fee)+num(p.exit_fee),0);
  const slippageCost=db.ledger.reduce((s,e)=>s+num(e.reference?.slippageCost),0);
  const maxDrawdown=db.snapshots.reduce((m,s)=>Math.max(m,num(s.drawdown)),0)*100;
  const totalTrades=db.positions.length;
  res.json({totalRealizedPnl:round(realized),totalUnrealizedPnl:unrealized===null?null:round(unrealized),unrealizedComplete,netROI:unrealizedComplete&&db.portfolio_config.initial_balance?round((realized+unrealized)/db.portfolio_config.initial_balance*100,3):null,winRate:closed.length?round(wins.length/closed.length*100,2):0,avgProfit:wins.length?round(grossWins/wins.length):0,avgLoss:losses.length?round(-grossLoss/losses.length):0,maxDrawdown:round(maxDrawdown,3),profitFactor:grossLoss?round(grossWins/grossLoss,3):grossWins?null:0,totalTrades,winningTrades:wins.length,losingTrades:losses.length,feesPaid:round(fees),slippageCost:round(slippageCost)});
});
app.get("/performance/agents", (_req,res) => {
  const names=[...new Set(db.decisions.map(d=>d.agent))];
  res.json(names.map(agent=>{
    const rows=db.decisions.filter(d=>d.agent===agent);
    return {
      agent,totalRecommendations:rows.length,
      buyRecommendations:rows.filter(d=>d.recommendation==="BUY").length,
      holdRecommendations:rows.filter(d=>d.recommendation==="HOLD").length,
      rejectRecommendations:rows.filter(d=>d.recommendation==="REJECT").length,
      successfulPredictions:null,failedPredictions:null,avgReturn:null,avgReturnAfterFees:null,
      accuracyByCondition:null,strategyPerformance:null,dataStatus:"not_measured"
    };
  }));
});
app.get("/performance/strategies", (_req,res) => res.json([]));
app.get("/validation/status", (_req,res) => res.json({
  start:db.experiment.start_time,
  tokens:freshTokens().length,
  now:now()
}));
app.get("/validation/report", (_req,res) => res.json({
  tokens:freshTokens().length,
  decisions:db.decisions.length,
  positions:db.positions.length,
  generatedAt:now()
}));
app.post("/heartbeat", (_req,res) => { db.heartbeat.push({ts:now()}); db.heartbeat=db.heartbeat.slice(-1000); saveDb(); res.json({ok:true}); });
app.get("/heartbeat", (_req,res) => { const last=db.heartbeat.at(-1); res.json({lastHeartbeat:last?.ts || null}); });
app.get("/uptime", (_req,res) => { const start=new Date(db.experiment.start_time); res.json({uptimeMs:Date.now()-start.getTime(),start:db.experiment.start_time,now:now()}); });
app.get("/snapshots", (_req,res) => res.json(db.snapshots.slice().reverse().slice(0,500)));
app.post("/snapshot", (_req,res) => res.json({ok:true,snapshot:createSnapshot()}));
app.use((err,req,res,_next) => { console.error("API error",req.method,req.path,err.message); res.status(err.status || 502).json({error:err.message || "Internal server error"}); });

const PORT=process.env.PORT || 4000;
const server=app.listen(PORT,()=>{
  console.log(`SOLANA HIVE API listening on ${PORT}`);
  console.log("API authentication configured:",Boolean(process.env.API_SECRET && process.env.API_SECRET.length>=32));
});
// WebSocket server for real-time agent/frontend communication
const wss = new WebSocketServer({ server, path: "/ws" });
connectPumpPortal();

const wsClients = new Set();

wss.on("connection", (ws, req) => {
  // Authenticate via query param or header
  const url = new URL(req.url, `http://${req.headers.host}`);
  const token = url.searchParams.get("token") || req.headers["sec-websocket-protocol"];
  const secret = process.env.API_SECRET;
  
  if (!secret || secret.length < 32 || token !== secret) {
    ws.close(4001, "Unauthorized");
    return;
  }
  
  wsClients.add(ws);
  console.log("WebSocket client connected, total:", wsClients.size);
  
  // Send welcome message with current state
  ws.send(JSON.stringify({
    type: "welcome",
    payload: {
      agents: db.agents,
      tokens: freshTokens().length,
      positions: openPositions().length,
      balance: db.portfolio_config.balance,
      time: now()
    },
    timestamp: now()
  }));
  
  ws.on("close", () => {
    wsClients.delete(ws);
    console.log("WebSocket client disconnected, total:", wsClients.size);
  });
  
  ws.on("error", (err) => {
    console.error("WebSocket error:", err.message);
    wsClients.delete(ws);
  });
});

function broadcast(message) {
  const data = JSON.stringify(message);
  for (const ws of wsClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  }
}



// Initialize agent_chats array if not exists
if (!db.agent_chats) db.agent_chats = [];
let scanInProgress=false;
async function scheduledScan() {
  if (scanInProgress) return;
  scanInProgress = true;
  try {
    await scanTokens();
  } catch (e) {
    scannerStatus.status = "error";
    scannerStatus.lastError = e.message;
    scannerStatus.lastFailureAt = now();
    console.error("Scheduled market scan failed:", e.message);
    recordEvent("scan_failed", { error:e.message });
  } finally {
    scanInProgress = false;
  }
}
if (process.env.DISABLE_SCHEDULED_SCAN !== "1") {
  setTimeout(scheduledScan,5000);
  setInterval(scheduledScan,180000);
}
export { db, broadcast };
