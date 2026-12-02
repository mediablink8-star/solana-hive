import express from "express";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { evaluateRiskState, sizePaperTrade } from "./risk.js";
import { estimatePaperFill } from "./execution.js";
import { normalizeRugCheckReport } from "./security.js";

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
function hasDurableStorage() {
  const dataDir = String(process.env.DATA_DIR || "").replaceAll(String.fromCharCode(92), "/");
  return process.env.PERSISTENT_STORAGE_CONFIRMED === "true" && dataDir.startsWith("/var/data");
}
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
    portfolio_config: { id:1, balance:1, initial_balance:1, max_positions:5, max_alloc:0.1, stop_loss:0.15, take_profit:0.3, trading_paused:false },
    ledger: [], heartbeat: [], downtime: [], snapshots: [], price_history: [],
    experiment: { id:1, start_time:now() }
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
      price_history: Array.isArray(saved.price_history) ? saved.price_history : [],
      portfolio_config: { ...base.portfolio_config, ...(saved.portfolio_config || {}) }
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
  const positions = openPositions();
  const unrealized = positions.reduce((s, p) => s + publicPosition(p).unrealized_pnl, 0);
  const realized = db.positions.reduce((s, p) => s + num(p.realized_pnl), 0);
  broadcast({ 
    type: "pnl_update", 
    payload: { 
      unrealized: round(unrealized), 
      realized: round(realized), 
      total: round(unrealized + realized),
      positions: positions.map(publicPosition),
      balance: db.portfolio_config.balance
    }, 
    timestamp: now() 
  });
}

// Broadcast position update
function broadcastPositionUpdate(position) {
  broadcast({ type: "position_update", payload: publicPosition(position), timestamp: now() });
}

// Run agent analysis cycle for a specific agent on a token
async function runAgentCycle(agent, token) {
  try {
    // Update agent status
    update("agents", a => a.id === agent.id, { status: "analyzing", currentTask: `Analyzing ${token.symbol}`, lastActivity: now() });
    broadcastAgentStatus(agent.id, "analyzing", `Analyzing ${token.symbol}`);
    
    // Log agent starting analysis
    logAgentChat(agent.name, `Starting analysis of ${token.symbol} (${token.mint.slice(0,8)}...)`, "analysis", token.mint);
    
    // Simulate analysis delay
    await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1500));
    
    // Generate decision based on agent role
    const baseConfidence = 0.5 + Math.random() * 0.4;
    let recommendation = "HOLD";
    let findings = "";
    
    switch (agent.role) {
      case "token_scout":
        recommendation = token.liquidity > 50000 ? "BUY" : "HOLD";
        findings = `Market discovery: ${token.symbol} has $${token.liquidity.toLocaleString()} liquidity, ${token.volume24h ? '$' + token.volume24h.toLocaleString() : 'N/A'} 24h volume. ${recommendation === 'BUY' ? 'Strong candidate for further analysis.' : 'Liquidity below threshold for new positions.'}`;
        break;
      case "rug_detector":
        recommendation = token.liquidity < 10000 || (token.priceChange24h && token.priceChange24h < -50) ? "REJECT" : "HOLD";
        findings = `Security screen: Liquidity $${token.liquidity.toLocaleString()}, 24h change ${token.priceChange24h ? token.priceChange24h.toFixed(2) + '%' : 'N/A'}. ${recommendation === 'REJECT' ? '⚠️ Risk flags detected - recommend rejection.' : 'No critical risk flags in basic market data.'}`;
        break;
      case "technical_analyst":
        recommendation = token.priceChange24h && token.priceChange24h > 5 && token.liquidity > 20000 ? "BUY" : "HOLD";
        findings = `Technical snapshot: 24h price change ${token.priceChange24h ? token.priceChange24h.toFixed(2) + '%' : 'N/A'}, volume/liquidity ratio ${token.volume24h && token.liquidity ? (token.volume24h/token.liquidity).toFixed(2) : 'N/A'}. ${recommendation === 'BUY' ? 'Positive momentum with sufficient liquidity.' : 'Insufficient technical signal for entry.'}`;
        break;
      case "social_intelligence":
        recommendation = "HOLD";
        findings = `Social sentiment: No on-chain social data available from current providers. Holder count: ${token.holderCount ? token.holderCount.toLocaleString() : 'unknown'}. Unable to assess narrative strength.`;
        break;
      case "strategy_analyst":
        const score = Math.min(100, Math.round((token.liquidity / 100000) * 30 + (token.volume24h ? Math.min(token.volume24h / token.liquidity * 50, 50) : 0) + (token.priceChange24h && token.priceChange24h > 0 ? 20 : 0)));
        recommendation = score >= 70 ? "BUY" : score >= 45 ? "HOLD" : "REJECT";
        findings = `Strategy score: ${score}/100. Liquidity weight: ${Math.round((token.liquidity / 100000) * 30)}, Volume momentum: ${token.volume24h ? Math.round(Math.min(token.volume24h / token.liquidity * 50, 50)) : 0}, Price action: ${token.priceChange24h && token.priceChange24h > 0 ? 20 : 0}. ${recommendation === 'BUY' ? 'Meets entry criteria.' : recommendation === 'HOLD' ? 'Marginal - monitor for improvement.' : 'Below entry threshold.'}`;
        break;
      case "risk_manager":
        const riskFlags = [];
        if (token.liquidity < 10000) riskFlags.push("Critical: Liquidity below $10k");
        if (token.priceChange24h && token.priceChange24h < -50) riskFlags.push("Critical: 24h drop > 50%");
        if (token.fdv && token.liquidity && token.fdv / token.liquidity > 250) riskFlags.push("Warning: FDV/Liquidity ratio > 250x");
        recommendation = riskFlags.length > 0 ? "REJECT" : "HOLD";
        findings = `Risk assessment: ${riskFlags.length > 0 ? riskFlags.join('; ') : 'All basic risk checks passed.'}. Position sizing: max ${Math.round(db.portfolio_config.max_alloc * 100)}% per trade, max ${db.portfolio_config.max_positions} concurrent positions.`;
        break;
      case "execution_trader":
        // Check if we should execute a trade
        const openCount = openPositions().length;
        const recentBuyDecisions = db.decisions.filter(d => d.recommendation === "BUY" && d.created_at > Date.now() - 300000).length;
        if (openCount < db.portfolio_config.max_positions && recentBuyDecisions >= 3 && token.liquidity > 20000) {
          recommendation = "BUY";
          findings = `Execution signal: ${recentBuyDecisions} recent BUY recommendations, ${openCount}/${db.portfolio_config.max_positions} positions open. Attempting paper trade entry for ${token.symbol}.`;
        } else {
          recommendation = "HOLD";
          findings = `Execution standby: ${openCount}/${db.portfolio_config.max_positions} positions open, ${recentBuyDecisions} recent BUY signals. ${openCount >= db.portfolio_config.max_positions ? 'Position limit reached.' : recentBuyDecisions < 3 ? 'Insufficient consensus.' : 'Liquidity check.'}`;
        }
        break;
      case "portfolio_manager":
        recommendation = "HOLD";
        const totalUnrealized = openPositions().reduce((s, p) => s + publicPosition(p).unrealized_pnl, 0);
        findings = `Portfolio oversight: ${openPositions().length} active positions, unrealized P&L: ${totalUnrealized >= 0 ? '+' : ''}${totalUnrealized.toFixed(4)} SOL. Balance: ${db.portfolio_config.balance.toFixed(4)} SOL. ${totalUnrealized < -db.portfolio_config.balance * 0.1 ? '⚠️ Drawdown approaching risk limit.' : 'Within risk parameters.'}`;
        break;
    }
    
    const confidence = baseConfidence + (recommendation !== "HOLD" ? 0.1 : 0);
    
    // Create decision
    const decision = {
      id: Date.now() + Math.floor(Math.random() * 10000),
      mint: token.mint,
      agent: agent.name,
      findings,
      confidence: Math.round(confidence * 100) / 100,
      recommendation,
      created_at: now()
    };
    
    db.decisions.push(decision);
    if (db.decisions.length > 5000) db.decisions = db.decisions.slice(-5000);
    
    // Update agent status
    update("agents", a => a.id === agent.id, { 
      status: "idle", 
      currentTask: null, 
      latestFindings: findings,
      lastActivity: now() 
    });
    broadcastAgentStatus(agent.id, "idle", null);
    
    // Log decision
    logAgentChat(agent.name, `${recommendation} - ${findings.slice(0,100)}...`, "decision", token.mint);
    
    // Broadcast decision
    broadcastDecision(decision);
    
    // If Execution Trader recommends BUY, attempt paper trade
    if (agent.role === "execution_trader" && recommendation === "BUY") {
      const openCount = openPositions().length;
      if (openCount < db.portfolio_config.max_positions) {
        logAgentChat(agent.name, `Executing paper trade for ${token.symbol}...`, "trade", token.mint);
        update("agents", a => a.id === agent.id, { status: "executing", currentTask: `Executing trade for ${token.symbol}`, lastActivity: now() });
        broadcastAgentStatus(agent.id, "executing", `Executing trade for ${token.symbol}`);
        
        // Simulate trade execution
        await new Promise(resolve => setTimeout(resolve, 500));
        
        const amount = Math.min(db.portfolio_config.balance * db.portfolio_config.max_alloc, db.portfolio_config.balance * 0.1);
        const slippageRate = 0.005, feeRate = 0.0025;
        const execPrice = token.priceSol * (1 + slippageRate);
        const fee = amount * feeRate;
        const qty = (amount - fee) / execPrice;
        
        if (qty > 0 && amount <= db.portfolio_config.balance) {
          const positionId = Date.now() + Math.floor(Math.random() * 10000);
          const pos = {
            id: positionId,
            mint: token.mint,
            symbol: token.symbol,
            qty,
            original_qty: qty,
            entry_price: execPrice,
            sol_invested: amount,
            entry_fee: fee,
            exit_qty: 0,
            realized_pnl: 0,
            status: "open",
            created_at: now()
          };
          
          db.positions.push(pos);
          db.portfolio_config.balance = round(db.portfolio_config.balance - amount);
          addLedger("paper_buy", -amount, { positionId, mint: token.mint, qty, price: execPrice, fee, slippageRate, slippageCost: round(qty * (execPrice - token.priceSol)) });
          saveDb();
          recordEvent("paper_trade_opened", { positionId, mint: token.mint, amount, qty });
          createSnapshot();
          
          logAgentChat(agent.name, `✅ Paper trade executed: ${qty.toFixed(4)} ${token.symbol} at ${execPrice.toFixed(6)} SOL (${amount.toFixed(4)} SOL invested)`, "trade", token.mint);
          broadcastTrade({ position: publicPosition(pos), action: "open", agent: agent.name });
          broadcastPnLUpdate();
        }
        
        update("agents", a => a.id === agent.id, { status: "idle", currentTask: null, lastActivity: now() });
        broadcastAgentStatus(agent.id, "idle", null);
      }
    }
    
    saveDb();
    return decision;
  } catch (e) {
    console.error(`Agent cycle error for ${agent.name}:`, e.message);
    logAgentChat(agent.name, `Error during analysis: ${e.message}`, "error", token?.mint);
    update("agents", a => a.id === agent.id, { status: "idle", currentTask: null, lastActivity: now() });
    broadcastAgentStatus(agent.id, "idle", null);
    saveDb();
  }
}

// Start agent auto-run
function startAgentAutoRun(agentId) {
  const agent = db.agents.find(a => a.id === agentId);
  if (!agent) return false;
  if (agentIntervals.has(agentId)) return true;
  
  update("agents", a => a.id === agentId, { status: "active", autoRun: true, lastActivity: now() });
  broadcastAgentStatus(agentId, "active");
  logAgentChat(agent.name, "🟢 Auto-analysis started (60s cycles)", "info");
  
  const intervalId = setInterval(async () => {
    const tokens = freshTokens().filter(t => t.liquidity > 10000);
    if (tokens.length === 0) return;
    
    // Pick a random token for this cycle
    const token = tokens[Math.floor(Math.random() * tokens.length)];
    await runAgentCycle(agent, token);
  }, AGENT_CYCLE_INTERVAL);
  
  agentIntervals.set(agentId, intervalId);
  return true;
}

// Stop agent auto-run
function stopAgentAutoRun(agentId) {
  const intervalId = agentIntervals.get(agentId);
  if (intervalId) {
    clearInterval(intervalId);
    agentIntervals.delete(agentId);
  }
  const agent = db.agents.find(a => a.id === agentId);
  if (agent) {
    update("agents", a => a.id === agentId, { status: "idle", autoRun: false, currentTask: null, lastActivity: now() });
    broadcastAgentStatus(agentId, "idle");
    logAgentChat(agent.name, "🔴 Auto-analysis stopped", "info");
  }
  return true;
}

// Start all agents
function startAllAgents() {
  db.agents.forEach(agent => startAgentAutoRun(agent.id));
  logAgentChat("SYSTEM", "🚀 All agents started - hive is active", "info");
  broadcast({ type: "hive_status", payload: { status: "active" }, timestamp: now() });
}

// Stop all agents
function stopAllAgents() {
  db.agents.forEach(agent => stopAgentAutoRun(agent.id));
  logAgentChat("SYSTEM", "🛑 All agents stopped - hive is idle", "info");
  broadcast({ type: "hive_status", payload: { status: "idle" }, timestamp: now() });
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
const MARKET_DATA_MAX_AGE_MS = 3 * 60 * 1000;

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
const RUGCHECK_CACHE_MS = 10 * 60 * 1000;
const RUGCHECK_FAILURE_CACHE_MS = 60 * 1000;
const rugcheckInflight = new Map();
let rugcheckQueue = Promise.resolve();
let lastRugcheckRequestAt = 0;

function requestRugCheckReport(mint) {
  const task = rugcheckQueue.then(async () => {
    const wait = Math.max(0, 1050 - (Date.now() - lastRugcheckRequestAt));
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    lastRugcheckRequestAt = Date.now();
    const headers = { accept:"application/json", "user-agent":"SolanaHive/1.0" };
    if (process.env.RUGCHECK_API_KEY) headers["X-API-KEY"] = process.env.RUGCHECK_API_KEY;
    const url = "https://api.rugcheck.xyz/v1/tokens/" + encodeURIComponent(mint) + "/report";
    const response = await fetch(url, { headers, signal:AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error("RugCheck returned HTTP " + response.status);
    const report = await response.json();
    if (!report || typeof report !== "object" || (report.mint && report.mint !== mint)) {
      throw new Error("RugCheck returned an invalid or mismatched token report");
    }
    return report;
  });
  rugcheckQueue = task.catch(() => {});
  return task;
}

async function enrichTokenSecurity(token) {
  const existing = token.rugcheck;
  const checkedAt = Date.parse(existing?.lastAttemptAt || existing?.checkedAt || "");
  const age = Date.now() - checkedAt;
  const ttl = existing?.status === "ok" ? RUGCHECK_CACHE_MS : RUGCHECK_FAILURE_CACHE_MS;
  if (Number.isFinite(checkedAt) && age >= 0 && age < ttl) return existing;
  if (rugcheckInflight.has(token.mint)) return rugcheckInflight.get(token.mint);
  const task = (async () => {
    try {
      const report = await requestRugCheckReport(token.mint);
      token.rugcheck = normalizeRugCheckReport(report, now());
    } catch (error) {
      const message = error instanceof Error ? error.message : "RugCheck request failed";
      const lastGoodReport = existing && (existing.status === "ok" || existing.status === "stale");
      token.rugcheck = lastGoodReport
        ? { ...existing, status:"stale", lastError:message, lastAttemptAt:now() }
        : { status:"unavailable", source:"RugCheck", checkedAt:now(), lastAttemptAt:now(), error:message };
    }
    saveDb();
    return token.rugcheck;
  })();
  rugcheckInflight.set(token.mint, task);
  try { return await task; }
  finally { rugcheckInflight.delete(token.mint); }
}

function openPositions() { return db.positions.filter(p => p.status === "open" && p.qty > 0); }
function publicPosition(p) {
  const token = findToken(p.mint);
  const updatedAt = Date.parse(token?.updated_at || "");
  const hasFreshMark = Boolean(token && num(token.priceSol) > 0 && Number.isFinite(updatedAt) && updatedAt >= Date.now() - 3 * 60 * 1000 && updatedAt <= Date.now() + 30000);
  const price = hasFreshMark ? Number(token.priceSol) : null;
  const value = hasFreshMark ? p.qty * price : null;
  const cost = num(p.sol_invested) * (p.qty / (p.original_qty || p.qty || 1));
  const pnl = value === null ? null : value - cost;
  return {
    ...p, symbol:token?.symbol || p.symbol || "UNKNOWN",
    current_price:price, market_value:value === null ? null : round(value),
    unrealized_pnl:pnl === null ? null : round(pnl),
    unrealized_pnl_pct:pnl === null ? null : cost ? round(pnl/cost*100,4) : 0,
    mark_status:hasFreshMark ? "fresh" : "unavailable",
  };
}
function createSnapshot() {
  const cfg = db.portfolio_config;
  const open = openPositions();
  const marked = open.map(position => ({ position, token:findToken(position.mint) }));
  const unpricedPositions = marked.filter(({token}) => !token || !(num(token.priceSol) > 0)).length;
  const marketValue = marked.reduce((sum,{position,token}) => sum + (token && num(token.priceSol) > 0 ? num(position.qty) * num(token.priceSol) : 0), 0);
  const cost = open.reduce((sum,p) => sum + num(p.sol_invested) * (num(p.qty)/(num(p.original_qty)||num(p.qty)||1)), 0);
  const equity = unpricedPositions ? null : round(num(cfg.balance) + marketValue);
  const previousPeak = db.snapshots.reduce((peak,s) => Number.isFinite(Number(s.equity)) ? Math.max(peak,Number(s.equity)) : peak, num(cfg.initial_balance,1));
  const peak = equity === null ? previousPeak : Math.max(previousPeak,equity);
  const snapshot = {
    id:Date.now(), ts:now(), balance:round(cfg.balance), equity,
    unrealizedPnl:unpricedPositions ? null : round(marketValue-cost),
    pnl:equity === null ? null : round(equity-num(cfg.initial_balance,1)),
    drawdown:equity === null ? null : peak>0 ? round((peak-equity)/peak,6) : 0,
    tokens:freshTokens().length, storageConfirmed:hasDurableStorage(),
    positions:open.length, unpricedPositions,
  };
  db.snapshots.push(snapshot);
  db.snapshots = db.snapshots.slice(-1000);
  saveDb();
  return snapshot;
}
function parseDexResponse(response, label) {
  if (!response.ok) {
    const error = new Error(`${label} returned HTTP ${response.status}`);
    error.status = response.status;
    error.retryAfter = response.headers.get("retry-after");
    throw error;
  }
  const type = response.headers.get("content-type") || "";
  if (!type.includes("application/json")) throw new Error(`${label} returned non-JSON content (${type || "unknown content type"})`);
  return response.json();
}
const providerCache = new Map();
const providerInflight = new Map();
const providerCooldowns = new Map();
function providerKey(label) {
  if (label.startsWith("GeckoTerminal")) return "GeckoTerminal";
  if (label.startsWith("Jupiter")) return "Jupiter";
  if (label.startsWith("DexScreener")) return "DexScreener";
  return label;
}
function providerCacheTtl(label) {
  if (label.includes("OHLCV")) return 60_000;
  if (label.includes("token pools")) return 10 * 60_000;
  if (label.startsWith("GeckoTerminal")) return 5 * 60_000;
  if (label.startsWith("Jupiter")) return 150_000;
  if (label.startsWith("DexScreener")) return 150_000;
  return 30_000;
}
function providerRetryDelay(error) {
  const header = error?.retryAfter;
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(10 * 60_000, Math.max(30_000, seconds * 1000));
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.min(10 * 60_000, Math.max(30_000, date - Date.now()));
  }
  return error?.status === 429 ? 120_000 : 30_000;
}
async function fetchDex(url, label = "DexScreener", extraHeaders = {}) {
  const key = providerKey(label);
  const cached = providerCache.get(url);
  if (cached && Date.now() - cached.at < providerCacheTtl(label)) return cached.data;
  if (providerInflight.has(url)) return providerInflight.get(url);
  const cooldownUntil = providerCooldowns.get(key) || 0;
  if (Date.now() < cooldownUntil) {
    if (cached && !label.includes("OHLCV")) {
      console.warn(key + " cooling down; serving stale cached response for " + label);
      return cached.data;
    }
    const error = new Error(key + " is cooling down after provider rate limiting");
    error.status = 429;
    error.retryAfter = String(Math.ceil((cooldownUntil - Date.now()) / 1000));
    throw error;
  }
  const task = (async () => {
    try {
      const response = await fetch(url, {
        headers:{ accept:"application/json", "user-agent":"SolanaHive/1.0", ...extraHeaders },
        signal:AbortSignal.timeout(12000)
      });
      const data = await parseDexResponse(response, label);
      providerCache.set(url, { at:Date.now(), data });
      providerCooldowns.delete(key);
      return data;
    } catch (error) {
      if (error.status === 429 || error.status >= 500) {
        providerCooldowns.set(key, Date.now() + providerRetryDelay(error));
        if (cached && !label.includes("OHLCV")) {
          console.warn(key + " returned HTTP " + error.status + "; serving stale cached response for " + label);
          return cached.data;
        }
      }
      throw error;
    } finally {
      providerInflight.delete(url);
    }
  })();
  providerInflight.set(url, task);
  return task;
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
  intervalMs: 120000
};
async function getSolUsdDex() {
  const data = await fetchDex(`https://api.dexscreener.com/latest/dex/tokens/${WRAPPED_SOL_MINT}`);
  const pairs = (data.pairs || []).filter(p => p.chainId === "solana" && p.baseToken?.address === WRAPPED_SOL_MINT && num(p.priceUsd) > 0);
  pairs.sort((a,b) => num(b.liquidity?.usd)-num(a.liquidity?.usd));
  const price = num(pairs[0]?.priceUsd);
  if (!(price > 0)) throw new Error("Unable to resolve SOL/USD price from DexScreener");
  return price;
}
async function getSolUsdGecko() {
  try {
    const data = await fetchDex(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${WRAPPED_SOL_MINT}`, "GeckoTerminal");
    const attrs = data.data?.attributes || {};
    const price = num(attrs.price_usd || attrs.base_token_price_usd);
    if (price > 0) return price;
  } catch (error) {
    console.warn("GeckoTerminal SOL price lookup failed:", error.message);
  }
  const fallback = await fetchDex("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", "CoinGecko");
  const price = num(fallback.solana?.usd);
  if (!(price > 0)) throw new Error("Unable to resolve SOL/USD reference price");
  return price;
}
function normalizePair(p, solUsd) {
  const price = num(p.priceUsd);
  const liquidity = num(p.liquidity?.usd);
  if (p.chainId !== "solana" || !p.baseToken?.address || !(price > 0) || !(solUsd > 0)) return null;
  return {
    mint:p.baseToken.address, symbol:p.baseToken.symbol || "UNKNOWN", name:p.baseToken.name || p.baseToken.symbol || "Unknown",
    price, priceSol:price/solUsd, solUsd, liquidity, volume24h:num(p.volume?.h24), priceChange24h:num(p.priceChange?.h24),
    marketCap:num(p.marketCap || p.fdv), fdv:num(p.fdv), pairAddress:p.pairAddress || null,
    dexId:p.dexId || null, txns24h:{ buys:num(p.txns?.h24?.buys), sells:num(p.txns?.h24?.sells) },
    updated_at:now(), source:"DexScreener"
  };
}
async function scanDexScreener() {
  const [data, solUsd] = await Promise.all([
    fetchDex("https://api.dexscreener.com/latest/dex/search?q=solana"),
    getSolUsdDex()
  ]);
  const pairs = Array.isArray(data.pairs) ? data.pairs : [];
  return pairs.map(p => normalizePair(p, solUsd)).filter(Boolean);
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
      price, priceSol:price/solUsd, solUsd, liquidity:num(attrs.reserve_in_usd), volume24h:num(attrs.volume_usd?.h24),
      priceChange24h:num(attrs.price_change_percentage?.h24),
      marketCap:num(attrs.market_cap_usd || attrs.fdv_usd), fdv:num(attrs.fdv_usd),
      pairAddress:attrs.address || null, dexId:pool.relationships?.dex?.data?.id || "GeckoTerminal",
      txns24h:{buys:num(attrs.transactions?.h24?.buys),sells:num(attrs.transactions?.h24?.sells)},
      updated_at:now(), source:"GeckoTerminal"
    };
  }).filter(Boolean);
}
function executePaperExit(pos, qty, marketPrice, reason = "manual_exit") {
  if (!pos || pos.status !== "open" || !(qty > 0) || qty > pos.qty + 1e-12 || !(marketPrice > 0)) return null;
  const token = findToken(pos.mint);
  const fill = estimatePaperFill({ side:"sell", quantity:qty, marketPriceSol:marketPrice, liquidityUsd:token?.liquidity, solUsd:token?.solUsd });
  if (!fill.accepted) return null;
  const exitPrice = fill.executionPriceSol;
  const gross = qty * exitPrice, fee = fill.feeSol, proceeds = gross - fee;
  const allocatedEntry = pos.sol_invested * (qty / (pos.original_qty || pos.qty));
  const realized = proceeds - allocatedEntry;
  const slippageCost = qty * (marketPrice - exitPrice);
  pos.qty = round(Math.max(0, pos.qty - qty));
  pos.exit_qty = round(num(pos.exit_qty) + qty);
  pos.realized_pnl = round(num(pos.realized_pnl) + realized);
  pos.exit_price = exitPrice;
  pos.exit_fee = round(num(pos.exit_fee) + fee);
  pos.updated_at = now();
  if (pos.qty <= 1e-12) { pos.qty = 0; pos.status = "closed"; pos.closed_at = now(); }
  db.portfolio_config.balance = round(db.portfolio_config.balance + proceeds);
  addLedger("paper_sell", proceeds, { positionId:pos.id, mint:pos.mint, qty, price:exitPrice, fee, realizedPnl:realized, slippageCost:round(slippageCost), priceImpactRate:fill.priceImpactRate, reason });
  saveDb();
  recordEvent(reason === "stop_loss" || reason === "take_profit" ? "paper_auto_exit" : "paper_position_reduced", { positionId:pos.id, mint:pos.mint, qty, proceeds, realizedPnl:realized, reason });
  createSnapshot();
  return { ok:true, positionId:pos.id, qty, exitPrice, proceeds, fee, realizedPnl:round(realized), remainingQty:pos.qty, status:pos.status, balance:db.portfolio_config.balance, reason, execution:fill };
}
function manageOpenPositions() {
  const stopLoss = Math.max(0, num(db.portfolio_config.stop_loss, 0.15));
  const takeProfit = Math.max(0, num(db.portfolio_config.take_profit, 0.30));
  if (!stopLoss && !takeProfit) return;
  for (const pos of openPositions()) {
    const price = num(findToken(pos.mint)?.priceSol);
    if (!(price > 0)) continue;
    if (stopLoss > 0 && price <= pos.entry_price * (1 - stopLoss)) executePaperExit(pos, pos.qty, price, "stop_loss");
    else if (takeProfit > 0 && price >= pos.entry_price * (1 + takeProfit)) executePaperExit(pos, pos.qty, price, "take_profit");
  }
}

async function scanTokens() {
  scannerStatus.status = "scanning";
  scannerStatus.lastStartedAt = now();
  scannerStatus.lastError = null;
  let pairs = [], source = "Jupiter", primaryError = null, secondaryError = null;
  try {
    pairs = await scanJupiter();
    if (!pairs.length) throw new Error("Jupiter returned no usable Solana tokens");
  } catch (error) {
    primaryError = error;
    console.warn("Jupiter unavailable; trying DexScreener:", error.message);
    source = "DexScreener";
    try {
      pairs = await scanDexScreener();
      if (!pairs.length) throw new Error("DexScreener returned no usable Solana pairs");
    } catch (dexError) {
      secondaryError = dexError;
      console.warn("DexScreener unavailable; trying GeckoTerminal:", dexError.message);
      source = "GeckoTerminal";
      try {
        pairs = await scanGeckoTerminal();
        if (!pairs.length) throw new Error("GeckoTerminal returned no usable Solana pools");
      } catch (fallbackError) {
        throw new Error(`Market data providers unavailable. Jupiter: ${primaryError.message}. DexScreener: ${secondaryError.message}. GeckoTerminal: ${fallbackError.message}`);
      }
    }
  }
  // Independently ingest the provider's newest Solana pools. The main
  // Jupiter/DexScreener feed is useful for liquidity and trading activity,
  // but it is not a new-pair feed by itself.
  try {
    const newPools = await scanGeckoTerminal();
    if (newPools.length) {
      pairs.push(...newPools);
      console.log("New Solana pools discovered:", newPools.length);
    }
  } catch (discoveryError) {
    console.warn("GeckoTerminal new-pool discovery unavailable:", discoveryError.message);
  }

  const best = new Map();
  for (const token of pairs) {
    if (!token) continue;
    const old = best.get(token.mint);
    if (!old || token.liquidity > old.liquidity) best.set(token.mint, token);
  }
  const scanned = [];
  const discovered = [];
  for (const token of best.values()) {
    const idx = db.tokens.findIndex(t => t.mint === token.mint);
    if (idx >= 0) {
      const existing = db.tokens[idx];
      db.tokens[idx] = {
        ...existing,
        ...token,
        first_seen_at: existing.first_seen_at || existing.updated_at || now(),
      };
    } else {
      const detectedAt = now();
      const discoveredToken = { ...token, first_seen_at: detectedAt, detected_at: detectedAt };
      db.tokens.push(discoveredToken);
      discovered.push(discoveredToken);
    }
    scanned.push(token);
    const observedPrice = num(token.price);
    if (observedPrice > 0) db.price_history.push({
      mint:token.mint, time:Math.floor(Date.now()/1000), price:observedPrice,
      source:token.source || source
    });
  }
  db.price_history = db.price_history.slice(-50000);
  db.tokens.sort((a,b) => num(b.liquidity)-num(a.liquidity));
  db.tokens = db.tokens.slice(0, 500);
  saveDb();
  manageOpenPositions();
  scannerStatus.status = "healthy";
  scannerStatus.lastSuccessAt = now();
  scannerStatus.lastError = null;
  scannerStatus.source = source;
  scannerStatus.scanned = scanned.length;
  console.log("Market scan completed:", { scanned:scanned.length, newlyDiscovered:discovered.length, source });
  for (const token of discovered) {
    recordEvent("token_discovered", {
      mint: token.mint,
      symbol: token.symbol,
      name: token.name,
      price: token.price,
      liquidity: token.liquidity,
      volume24h: token.volume24h,
      pairAddress: token.pairAddress || null,
      dexId: token.dexId || source,
      detected_at: token.detected_at,
      source,
    });
  }
  recordEvent("scan_completed", { scanned:scanned.length, newlyDiscovered:discovered.length, source });
  broadcast({ type:"scan", payload:{ scanned:scanned.length, source }, timestamp:now() });
  createSnapshot();
  return scanned.length;
}

function analyseToken(token) {
  const liq = num(token.liquidity), vol = num(token.volume24h), change = num(token.priceChange24h);
  const buys = num(token.txns24h?.buys), sells = num(token.txns24h?.sells), txns = buys+sells;
  const fdv = num(token.fdv || token.marketCap);
  const flags = [];
  if (liq < 10000) flags.push("Liquidity below $10k");
  if (liq < 25000) flags.push("Thin liquidity");
  if (fdv > 0 && liq > 0 && fdv/liq > 100) flags.push("FDV is over 100x liquidity");
  if (change <= -50) flags.push("Severe 24h price decline");
  if (change >= 300) flags.push("Extreme 24h price spike");
  if (txns < 20) flags.push("Low 24h transaction activity");
  if (sells > 0 && buys/sells > 5) flags.push("Buy/sell imbalance");
  if (!vol) flags.push("No reported 24h volume");
  const rugcheck = token.rugcheck?.status === "ok" ? token.rugcheck : null;
  const audit = { ...(token.audit || {}),
    mintAuthorityDisabled:(token.audit || {}).mintAuthorityDisabled ?? rugcheck?.mintAuthorityDisabled,
    freezeAuthorityDisabled:(token.audit || {}).freezeAuthorityDisabled ?? rugcheck?.freezeAuthorityDisabled,
    topHoldersPercentage:(token.audit || {}).topHoldersPercentage ?? rugcheck?.topHoldersPercentage,
  };
  const auditCoverage = {
    mintAuthorityKnown:typeof audit.mintAuthorityDisabled === "boolean",
    freezeAuthorityKnown:typeof audit.freezeAuthorityDisabled === "boolean",
    holderConcentrationKnown:audit.topHoldersPercentage !== undefined && audit.topHoldersPercentage !== null && Number.isFinite(Number(audit.topHoldersPercentage))
  };
  if (!auditCoverage.mintAuthorityKnown) flags.push("Mint authority status unavailable");
  if (!auditCoverage.freezeAuthorityKnown) flags.push("Freeze authority status unavailable");
  if (!auditCoverage.holderConcentrationKnown) flags.push("Holder concentration data unavailable");
  if (audit.isSus === true) flags.push("Jupiter flagged this token as suspicious");
  if (audit.mintAuthorityDisabled === false) flags.push("Mint authority is still enabled");
  if (audit.freezeAuthorityDisabled === false) flags.push("Freeze authority is still enabled");
  if (num(audit.topHoldersPercentage) >= 50) flags.push("Top holders control at least 50% of supply");
  const rugcheckRisks = Array.isArray(rugcheck?.risks) ? rugcheck.risks : [];
  const rugcheckDangerCount = rugcheckRisks.filter(risk => String(risk.level).toLowerCase() === "danger").length;
  for (const risk of rugcheckRisks) {
    const level = String(risk.level || "").toLowerCase();
    if (level === "danger") flags.push("RugCheck danger: " + risk.name);
    else if (level === "warn") flags.push("RugCheck warning: " + risk.name);
  }
  const extensionNames = Array.isArray(rugcheck?.tokenExtensions) ? rugcheck.tokenExtensions : [];
  const normalizedExtensions = extensionNames.map(name => String(name).toLowerCase().replace(/[^a-z]/g, ""));
  const tokenProgram = String(rugcheck?.tokenProgram || "");
  const token2022 = tokenProgram === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" || tokenProgram.toLowerCase().includes("token-2022");
  const extensionReviewRequired = token2022 && normalizedExtensions.length > 0;
  const dangerousExtension = normalizedExtensions.some(name => ["permanentdelegate", "nontransferable", "transferhook"].includes(name));
  if (extensionReviewRequired) flags.push("Token-2022 extensions require manual review: " + extensionNames.join(", "));
  if (rugcheck?.tokenMetaMutable === true) flags.push("Token metadata is mutable");
  if (num(rugcheck?.insiderNetworksDetected) > 0) flags.push("RugCheck detected " + num(rugcheck.insiderNetworksDetected) + " active insider accounts");
  if (rugcheck?.normalizedScore !== null && rugcheck?.normalizedScore !== undefined && rugcheck.normalizedScore >= 40) flags.push("RugCheck risk score elevated (" + rugcheck.normalizedScore + "/100)");
  if (num(token.organicScore) > 0 && num(token.organicScore) < 20) flags.push("Very low organic trading score");
  if (token.isVerified === false) flags.push("Not verified by Jupiter");

  const liquidityScore = Math.min(25, Math.log10(Math.max(liq,1)/1000 + 1) * 12);
  const volumeScore = Math.min(20, Math.log10(Math.max(vol,1)/1000 + 1) * 10);
  const activityScore = Math.min(20, Math.log10(txns + 1) * 7);
  const momentumScore = change >= 0 ? Math.max(0, Math.min(15, 8 + change/20)) : Math.max(0, 8 + change/10);
  const valuationScore = fdv > 0 && liq > 0 ? Math.max(0, 20 - Math.max(0, fdv/liq - 10)/10) : 5;
  let score = Math.max(0, Math.min(100, liquidityScore+volumeScore+activityScore+momentumScore+valuationScore));
  if (liq < 10000) score -= 25;
  if (change <= -50 || change >= 300) score -= 15;
  if (fdv > 0 && liq > 0 && fdv/liq > 100) score -= 15;
  if (audit.isSus === true) score -= 30;
  if (audit.mintAuthorityDisabled === false) score -= 20;
  if (audit.freezeAuthorityDisabled === false) score -= 20;
  if (num(audit.topHoldersPercentage) >= 70) score -= 20;
  if (num(token.organicScore) > 0 && num(token.organicScore) < 20) score -= 10;
  if (token.isVerified === false) score -= 3;
  if (rugcheck?.normalizedScore !== null && rugcheck?.normalizedScore !== undefined) score -= Math.round(rugcheck.normalizedScore * 0.3);
  if (rugcheckDangerCount) score -= Math.min(20, rugcheckDangerCount * 10);
  if (extensionReviewRequired) score -= 10;
  if (rugcheck?.tokenMetaMutable === true) score -= 5;
  score = Math.round(Math.max(0,Math.min(100,score)));
  const critical = liq < 5000 || change <= -70 || (fdv > 0 && liq > 0 && fdv/liq > 250) || audit.isSus === true || audit.mintAuthorityDisabled === false || audit.freezeAuthorityDisabled === false || num(audit.topHoldersPercentage) >= 70 || num(rugcheck?.normalizedScore) >= 70 || rugcheckDangerCount > 0 || dangerousExtension;
  const auditComplete = auditCoverage.mintAuthorityKnown && auditCoverage.freezeAuthorityKnown && auditCoverage.holderConcentrationKnown;
  const recommendation = critical || score < 45 ? "REJECT" : score >= 70 && flags.length <= 1 && auditComplete && Boolean(rugcheck) && !extensionReviewRequired ? "BUY" : "HOLD";
  const confidence = Math.round(Math.max(5, Math.min(95, 50 + Math.abs(score-50)*0.8 + (txns > 100 ? 5 : 0) - Object.values(auditCoverage).filter(known => !known).length * 12)));
  return { score, recommendation, confidence, flags, metrics:{ liquidity:liq, volume24h:vol, priceChange24h:change, transactions24h:txns, buys24h:buys, sells24h:sells, fdv, fdvToLiquidity:fdv && liq ? round(fdv/liq,2) : null, organicScore:num(token.organicScore), holderCount:num(rugcheck?.holderCount, num(token.holderCount)), isVerified:token.isVerified ?? null, auditCoverage, audit, rugcheck:token.rugcheck || {status:"not_checked"} } };
}
function addDecision(mint, agent, findings, confidence, recommendation, analysis) {
  const decision = { id:Date.now()+Math.floor(Math.random()*10000), mint, agent, findings, confidence, recommendation, score:analysis.score, risk_flags:analysis.flags, created_at:now() };
  db.decisions.push(decision);
  if (db.decisions.length > 5000) db.decisions = db.decisions.slice(-5000);
  return decision;
}
async function runAnalysis(mint) {
  const token = findToken(mint);
  if (!token) throw Object.assign(new Error("Token not found. Run a scan first."), { status:404 });
  await enrichTokenSecurity(token);
  const a = analyseToken(token);
  const txns = a.metrics.transactions24h;
  const entries = [
    ["Token Scout", `Market discovery: liquidity $${Math.round(a.metrics.liquidity).toLocaleString()}, 24h volume $${Math.round(a.metrics.volume24h).toLocaleString()}, ${txns} transactions.`, a.score >= 50 ? "BUY" : "REJECT"],
    ["Rug Detector", `Market-data risk screen only; it does not verify LP locks, mint/freeze authorities, or holder concentration. ${a.flags.length ? `Flags: ${a.flags.join("; ")}.` : "No configured liquidity, valuation, or volatility flags detected."}`, a.flags.some(f => /below \$10k|Severe|over 100x|Extreme/.test(f)) ? "REJECT" : "HOLD"],
    ["Technical Analyst", `24h market snapshot only (no OHLCV indicator feed): price change ${a.metrics.priceChange24h.toFixed(2)}%; buy/sell count ${a.metrics.buys24h}/${a.metrics.sells24h}.`, a.metrics.priceChange24h > 0 && a.score >= 60 ? "BUY" : "HOLD"],
    ["Social Intelligence", "Social sentiment and holder concentration are not available from the connected market-data feed; no sentiment claim is made.", "HOLD"],
    ["Strategy Analyst", `Deterministic liquidity-volume-momentum score ${a.score}/100.`, a.recommendation],
    ["Risk Manager", a.flags.length ? `Risk review: ${a.flags.join("; ")}.` : "Risk checks passed configured thresholds.", a.recommendation === "REJECT" ? "REJECT" : "HOLD"],
    ["Execution Trader", "Execution is paper-only. No on-chain transaction or wallet signing is enabled.", "HOLD"],
    ["Portfolio Manager", `Portfolio limit: ${db.portfolio_config.max_positions} open positions; per-trade allocation cap ${Math.round(db.portfolio_config.max_alloc*100)}%.`, "HOLD"]
  ];
  const created = entries.map(([agent,findings,recommendation]) => addDecision(mint,agent,findings,a.confidence,recommendation,a));
  db.agents = db.agents.map(agent => ({ ...agent, status:"idle", lastActivity:now(), latestFindings:created.find(d=>d.agent===agent.name)?.findings || agent.latestFindings }));
  saveDb();
  recordEvent("analysis_completed", { mint, score:a.score, recommendation:a.recommendation });
  broadcast({ type:"analysis_complete", payload:{ mint, ...a }, timestamp:now() });
  return { ok:true, mint, analysisMode:"deterministic_rule_based_screen", externalAgentsUsed:false, ...a, agents:created.length, decisions:created };
}

function requireApiKey(req,res,next) {
  const secret = process.env.API_SECRET;
  if (!secret || secret.length < 32) return res.status(503).json({ error:"API authentication is not configured. Set API_SECRET on the backend." });
  const header = req.headers.authorization || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(supplied), b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return res.status(401).json({ error:"Unauthorized" });
  next();
}
app.get("/", (_req,res) => res.json({ status:"ok", service:"solana-hive-api", time:now() }));
app.get("/health", (_req,res) => res.json({ status:"ok", authConfigured:Boolean(process.env.API_SECRET && process.env.API_SECRET.length>=32), time:now() }));
app.use(requireApiKey);
app.get("/system/readiness", (_req,res) => res.json({
  paperTradingOnly:true,
  liveExecutionEnabled:false,
  agentRuntime:"deterministic_rule_based_screen",
  externalAgentBridgeConfigured:false,
  durableStorageConfirmed:hasDurableStorage(),
  storageMode:hasDurableStorage() ? "render_persistent_disk" : "ephemeral_or_unconfirmed",
  providerScanIntervalMs:scannerStatus.intervalMs,
  generatedAt:now()
}));

const chartCache = new Map();
const chartPoolCache = new Map();
const chartInflight = new Map();
let geckoChartCooldownUntil = 0;
const chartTimeframes = {
  "1m": { timeframe:"minute", aggregate:1 },
  "5m": { timeframe:"minute", aggregate:5 },
  "15m": { timeframe:"minute", aggregate:15 },
  "1h": { timeframe:"hour", aggregate:1 },
  "4h": { timeframe:"hour", aggregate:4 },
  "1d": { timeframe:"day", aggregate:1 }
};
function geckoRetryDelay(error) {
  const header = error?.retryAfter;
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(10 * 60 * 1000, Math.max(30_000, seconds * 1000));
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.min(10 * 60 * 1000, Math.max(30_000, date - Date.now()));
  }
  return 60_000;
}
function buildObservedPriceCandles(mint, timeframe, selected) {
  const durationSeconds = selected.timeframe === "minute" ? selected.aggregate * 60
    : selected.timeframe === "hour" ? selected.aggregate * 3600 : selected.aggregate * 86400;
  const cutoff = Math.floor(Date.now()/1000) - durationSeconds * 200;
  const observations = db.price_history.filter(point => point.mint === mint && point.time >= cutoff && point.price > 0)
    .sort((a,b) => a.time-b.time);
  const buckets = new Map();
  for (const point of observations) {
    const bucket = Math.floor(point.time/durationSeconds)*durationSeconds;
    const candle = buckets.get(bucket);
    if (!candle) buckets.set(bucket,{time:bucket,open:point.price,high:point.price,low:point.price,close:point.price,volume:0});
    else { candle.high=Math.max(candle.high,point.price); candle.low=Math.min(candle.low,point.price); candle.close=point.price; }
  }
  return [...buckets.values()].sort((a,b)=>a.time-b.time);
}
function observedChartResponse(mint,timeframe,selected) {
  const candles=buildObservedPriceCandles(mint,timeframe,selected);
  if (!candles.length) return null;
  return { mint, poolAddress:null, poolName:null, timeframe,
    source:"Solana Hive observed market prices", fallback:true, stale:true,
    updatedAt:new Date(candles[candles.length-1].time*1000).toISOString(), candles };
}
function chartResponse(data, stale = false) {
  return { ...data, stale, updatedAt:data.updatedAt };
}
app.get("/chart/:mint", async (req,res,next) => {
  const mint=String(req.params.mint || "");
  const timeframe=String(req.query.timeframe || "5m");
  const selected=chartTimeframes[timeframe];
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return res.status(400).json({error:"A valid Solana mint address is required"});
  if (!selected) return res.status(400).json({error:"Unsupported chart timeframe"});

  const cacheKey=mint+":"+timeframe;
  const cached=chartCache.get(cacheKey);
  const age=cached ? Date.now()-cached.at : Infinity;
  // A chart remains useful for a short period. Avoid asking GeckoTerminal for
  // the same candles on every modal refresh or timeframe re-render.
  if (cached && age < 60_000) return res.json(chartResponse(cached.data, age > 15_000));

  // GeckoTerminal applies a shared IP rate limit. Respect Retry-After and serve
  // the last valid snapshot instead of turning a transient 429 into a broken UI.
  if (Date.now() < geckoChartCooldownUntil) {
    if (cached && age < 30 * 60_000) return res.json(chartResponse(cached.data, true));
    const observed=observedChartResponse(mint,timeframe,selected);
    if (observed) return res.json(observed);
    return res.status(503).set("Retry-After", String(Math.ceil((geckoChartCooldownUntil-Date.now())/1000))).json({
      error:"Chart provider is rate-limiting requests. Please retry shortly.",
      retryAfterSeconds:Math.ceil((geckoChartCooldownUntil-Date.now())/1000)
    });
  }

  if (chartInflight.has(cacheKey)) {
    try { return res.json(await chartInflight.get(cacheKey)); } catch(error) { return next(error); }
  }

  const task=(async () => {
    try {
      // Pool metadata changes much less often than candles. Resolve it once per
      // mint and reuse it across timeframes.
      let selectedPool=chartPoolCache.get(mint);
      if (!selectedPool || Date.now()-selectedPool.at > 10 * 60_000) {
        const poolResponse=await fetchDex(
          `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
          "GeckoTerminal token pools"
        );
        const pools=Array.isArray(poolResponse.data) ? poolResponse.data : [];
        const tokenPools=pools.map(item => {
          const baseId=String(item.relationships?.base_token?.data?.id || "").replace(/^solana_/, "");
          const quoteId=String(item.relationships?.quote_token?.data?.id || "").replace(/^solana_/, "");
          const tokenSide=baseId===mint ? "base" : quoteId===mint ? "quote" : null;
          return { item, tokenSide };
        }).filter(entry => entry.tokenSide && entry.item?.attributes?.address);
        const best=tokenPools.sort((a,b)=>num(b.item.attributes?.reserve_in_usd)-num(a.item.attributes?.reserve_in_usd))[0];
        if (!best) {
          const error=new Error("No indexed liquidity pool with a resolvable token side was found for this mint yet");
          error.status=404;
          throw error;
        }
        selectedPool={ item:best.item, tokenSide:best.tokenSide, at:Date.now() };
        chartPoolCache.set(mint,selectedPool);
      }
      const pool=selectedPool.item;
      const poolAddress=pool.attributes.address;
      const url=`https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${selected.timeframe}?aggregate=${selected.aggregate}&limit=200&currency=usd&token=${selectedPool.tokenSide}`;
      const history=await fetchDex(url,"GeckoTerminal OHLCV");
      const rows=history.data?.attributes?.ohlcv_list;
      if (!Array.isArray(rows)) throw new Error("GeckoTerminal returned an unexpected OHLCV response");
      const candles=rows.map(row=>({
        time:Number(row[0]), open:Number(row[1]), high:Number(row[2]),
        low:Number(row[3]), close:Number(row[4]), volume:Number(row[5])
      })).filter(row=>Number.isFinite(row.time)&&row.time>0&&[row.open,row.high,row.low,row.close,row.volume].every(Number.isFinite))
        .sort((a,b)=>a.time-b.time);
      const data={
        mint, poolAddress, poolName:pool.attributes.name || null,
        timeframe, source:"GeckoTerminal", updatedAt:now(), candles
      };
      chartCache.set(cacheKey,{at:Date.now(),data});
      return chartResponse(data,false);
    } catch(error) {
      if (error.status === 429) {
        geckoChartCooldownUntil=Date.now()+geckoRetryDelay(error);
        console.warn("GeckoTerminal chart rate limit; cooling down for",Math.ceil((geckoChartCooldownUntil-Date.now())/1000),"seconds");
        if (cached && age < 30 * 60_000) return chartResponse(cached.data,true);
        const observed=observedChartResponse(mint,timeframe,selected);
        if (observed) return observed;
        const limited=new Error("GeckoTerminal is rate-limiting chart requests. Please wait before retrying.");
        limited.status=503;
        limited.retryAfter=String(Math.ceil((geckoChartCooldownUntil-Date.now())/1000));
        throw limited;
      }
      if (cached && age < 30 * 60_000 && error.status !== 404) {
        console.warn("Serving cached chart snapshot after provider error:",error.message);
        return chartResponse(cached.data,true);
      }
      throw error;
    } finally {
      chartInflight.delete(cacheKey);
    }
  })();
  chartInflight.set(cacheKey,task);
  try {
    const data=await task;
    return res.json(data);
  } catch(error) {
    if (error.status === 503 && error.retryAfter) res.set("Retry-After",error.retryAfter);
    return res.status(error.status || 502).json({error:error.message || "Unable to load token chart"});
  }
});
app.get("/agents", (_req,res) => res.json(db.agents));

// Agent control endpoints
app.post("/agents/start", (_req,res) => { startAllAgents(); res.json({ ok: true, message: "All agents started" }); });
app.post("/agents/stop", (_req,res) => { stopAllAgents(); res.json({ ok: true, message: "All agents stopped" }); });
app.post("/agents/:id/start", (req,res) => { const agent = db.agents.find(a => a.id === req.params.id); if (!agent) return res.status(404).json({ error: "Agent not found" }); startAgentAutoRun(req.params.id); res.json({ ok: true, agent: { ...agent, status: "active", autoRun: true } }); });
app.post("/agents/:id/stop", (req,res) => { const agent = db.agents.find(a => a.id === req.params.id); if (!agent) return res.status(404).json({ error: "Agent not found" }); stopAgentAutoRun(req.params.id); res.json({ ok: true, agent: { ...agent, status: "idle", autoRun: false } }); });

// Agent chat history
app.get("/agents/chat", (req,res) => { const limit = Math.min(500, Math.max(1, num(req.query.limit, 200))); res.json((db.agent_chats || []).slice().reverse().slice(0, limit)); });

app.get("/tokens", (_req,res) => res.json(
  freshTokens().sort((a,b) => num(b.liquidity)-num(a.liquidity))
));
app.get("/scanner/status", (_req,res) => res.json({
  ...scannerStatus,
  inProgress: scanInProgress
}));
app.get("/events", (req,res) => {
  const limit = Math.min(500, Math.max(1, num(req.query.limit, 200)));
  res.json(db.events.slice().reverse().slice(0, limit));
});
app.post("/scan", async (_req,res,next) => {
  if (scanInProgress) return res.status(409).json({ error:"A market scan is already running" });
  scanInProgress = true;
  try {
    res.json({ scanned:await scanTokens() });
  } catch(e) {
    scannerStatus.status = "error";
    scannerStatus.lastError = e.message;
    scannerStatus.lastFailureAt = now();
    recordEvent("scan_failed", { error:e.message });
    next(e);
  } finally {
    scanInProgress = false;
  }
});
app.get("/decisions", (req,res) => { const limit=Math.min(500,Math.max(1,num(req.query.limit,200))); res.json(db.decisions.slice().reverse().slice(0,limit)); });
app.post("/analysis-cycle", async (req,res,next) => { try { if(!req.body?.mint) return res.status(400).json({error:"mint is required"}); res.json(await runAnalysis(req.body.mint)); } catch(e) { next(e); } });
app.get("/score/:mint", (req,res) => { const token=findToken(req.params.mint); if(!token) return res.status(404).json({error:"Token not found"}); res.json({mint:token.mint,...analyseToken(token),timestamp:now()}); });
app.get("/token-security/:mint", async (req,res,next) => {
  try {
    const token = findToken(req.params.mint);
    if (!token) return res.status(404).json({ error:"Token not found" });
    const security = await enrichTokenSecurity(token);
    res.json({ mint:token.mint, security, analysis:analyseToken(token) });
  } catch (error) { next(error); }
});

app.post("/paper-trade", async (req,res,next) => {
  try {
    const mint=String(req.body?.mint || ""), token=findToken(mint), cfg=db.portfolio_config;
    const requested=num(req.body?.solAmount, cfg.balance*cfg.max_alloc);
    if(!token) return res.status(404).json({error:"Token not found"});
    if(!(token.priceSol>0)) return res.status(400).json({error:"Token is missing a valid SOL-denominated reference price. Run a fresh market scan."});
    if(!Number.isFinite(requested) || requested<=0) return res.status(400).json({error:"solAmount must be positive"});
    const security = await enrichTokenSecurity(token);
    if (security?.status !== "ok") return res.status(503).json({error:"Current RugCheck report is unavailable; new paper entries are blocked",security});
    const risk=analyseToken(token);
    if (risk.recommendation !== "BUY") return res.status(400).json({error:"Paper trade requires an explicit BUY recommendation after security review",risk});
    const sizing=sizePaperTrade({ requested, portfolio:cfg, positions:db.positions, ledger:db.ledger, tokens:freshTokens(), storageConfirmed:hasDurableStorage() });
    if (!sizing.canOpenTrade) return res.status(423).json({error:"Paper trade blocked by portfolio risk controls",risk:sizing});
    const amount=sizing.amount;
    if(amount<=0 || amount>cfg.balance+1e-12) return res.status(400).json({error:"No available paper allocation under current risk limits",risk:sizing});
    const fill=estimatePaperFill({side:"buy",amountSol:amount,marketPriceSol:token.priceSol,liquidityUsd:token.liquidity,solUsd:token.solUsd});
    if(!fill.accepted) return res.status(400).json({error:"Paper execution rejected by liquidity model",execution:fill});
    const fee=fill.feeSol, qty=fill.quantity, execPrice=fill.executionPriceSol;
    const slippageCost=qty*(execPrice-token.priceSol);
    if(!Number.isFinite(qty) || qty<=0) return res.status(400).json({error:"Invalid calculated order quantity"});
    const id=Date.now()+Math.floor(Math.random()*10000);
    const pos={id,mint,symbol:token.symbol,qty,original_qty:qty,entry_price:execPrice,sol_invested:amount,entry_fee:fee,exit_qty:0,realized_pnl:0,status:"open",created_at:now()};
    cfg.balance=round(cfg.balance-amount);
    db.positions.push(pos);
    addLedger("paper_buy",-amount,{positionId:id,mint,qty,price:execPrice,fee,slippageRate:fill.totalSlippageRate,priceImpactRate:fill.priceImpactRate,slippageCost:round(slippageCost),executionModel:fill.model});
    saveDb();
    recordEvent("paper_trade_opened",{positionId:id,mint,amount,qty,execution:fill});
    createSnapshot();
    broadcast({type:"trade_executed",payload:{position:publicPosition(pos)},timestamp:now()});
    res.status(201).json({ok:true,mint,positionId:id,qty,execPrice,fee,slippage:fill.totalSlippageRate,position:publicPosition(pos),balance:cfg.balance,risk:sizing,execution:fill});
  } catch (error) { next(error); }
});

app.post("/partial-exit", (req,res) => {
  const positionId=num(req.body?.positionId,-1), qty=num(req.body?.qty,-1);
  const pos=db.positions.find(p=>p.id===positionId && p.status==="open");
  if(!pos) return res.status(404).json({error:"Open position not found"});
  if(!Number.isFinite(qty) || qty<=0 || qty>pos.qty+1e-12) return res.status(400).json({error:"Exit quantity must be greater than zero and no larger than remaining position quantity"});
  const marketPrice=num(findToken(pos.mint)?.priceSol);
  if(!(marketPrice>0)) return res.status(409).json({error:"No valid SOL-denominated market price available for this token"});
  const result=executePaperExit(pos,qty,marketPrice,"manual_partial_exit");
  if (!result) return res.status(409).json({error:"Paper exit rejected because fresh liquidity or SOL/USD execution data is unavailable"});
  res.json(result);
});
app.post("/risk-veto", (req,res) => { const mint=String(req.body?.mint||""); const decision={id:Date.now(),mint,agent:"Risk Manager",findings:String(req.body?.reason||"Manual risk veto"),confidence:100,recommendation:"REJECT",created_at:now()}; db.decisions.push(decision); saveDb(); res.json({vetoed:true,mint}); });

app.get("/risk/status", (_req,res) => res.json(evaluateRiskState({
  portfolio:db.portfolio_config, positions:db.positions, ledger:db.ledger, tokens:freshTokens(), storageConfirmed:hasDurableStorage()
})));
app.post("/kill-switch", (req,res) => {
  db.portfolio_config.trading_paused = true;
  saveDb();
  recordEvent("trading_kill_switch", { reason:String(req.body?.reason || "Manual emergency pause") });
  res.json({ ok:true, tradingPaused:true, risk:evaluateRiskState({ portfolio:db.portfolio_config, positions:db.positions, ledger:db.ledger, tokens:freshTokens(), storageConfirmed:hasDurableStorage() }) });
});
app.post("/resume-trading", (req,res) => {
  if (req.body?.confirmation !== "RESUME PAPER TRADING") return res.status(400).json({ error:"Explicit confirmation required: RESUME PAPER TRADING" });
  db.portfolio_config.trading_paused = false;
  saveDb();
  recordEvent("trading_resumed", { mode:"paper" });
  res.json({ ok:true, tradingPaused:false, risk:evaluateRiskState({ portfolio:db.portfolio_config, positions:db.positions, ledger:db.ledger, tokens:freshTokens(), storageConfirmed:hasDurableStorage() }) });
});
app.get("/portfolio", (_req,res) => res.json({config:db.portfolio_config,openPositions:openPositions().map(publicPosition)}));
app.get("/positions", (_req,res) => res.json(db.positions.map(publicPosition)));
app.get("/trade-history", (_req,res) => res.json(db.positions.slice().reverse()));
app.get("/portfolio/reconciliation", (_req,res) => {
  const open = openPositions().map(publicPosition);
  const openCost = open.reduce((sum,p) => sum + num(p.sol_invested) * (num(p.qty)/(num(p.original_qty)||num(p.qty)||1)), 0);
  const unpricedPositions = open.filter(position => position.mark_status === "unavailable").length;
  const openValue = unpricedPositions ? null : open.reduce((sum,p) => sum + num(p.market_value), 0);
  const ledgerNet = db.ledger.reduce((sum,e) => sum + num(e.amount), 0);
  res.json({
    balance:db.portfolio_config.balance, ledger:db.ledger,
    openCost:round(openCost), openMarketValue:openValue === null ? null : round(openValue),
    unpricedPositions, marketValueComplete:unpricedPositions === 0,
    ledgerNet:round(ledgerNet),
    reconciled:Math.abs(db.portfolio_config.balance-(db.portfolio_config.initial_balance+ledgerNet))<1e-7
  });
});
app.get("/performance", (_req,res) => {
  const closed=db.positions.filter(p=>p.status==="closed");
  const wins=closed.filter(p=>num(p.realized_pnl)>0), losses=closed.filter(p=>num(p.realized_pnl)<0);
  const realized=db.positions.reduce((sum,p)=>sum+num(p.realized_pnl),0);
  const marked=openPositions().map(publicPosition);
  const unpricedPositions=marked.filter(position=>position.mark_status==="unavailable").length;
  const unrealizedComplete=unpricedPositions===0;
  const unrealized=unrealizedComplete?marked.reduce((sum,p)=>sum+num(p.unrealized_pnl),0):null;
  const grossWins=wins.reduce((sum,p)=>sum+num(p.realized_pnl),0), grossLoss=Math.abs(losses.reduce((sum,p)=>sum+num(p.realized_pnl),0));
  const fees=db.positions.reduce((sum,p)=>sum+num(p.entry_fee)+num(p.exit_fee),0);
  const slippageCost=db.ledger.reduce((sum,e)=>sum+num(e.reference?.slippageCost),0);
  const maxDrawdown=db.snapshots.reduce((max,s)=>Math.max(max,num(s.drawdown)),0)*100;
  const totalTrades=db.positions.length;
  res.json({
    totalRealizedPnl:round(realized), totalUnrealizedPnl:unrealized===null?null:round(unrealized),
    netROI:unrealized===null?null:db.portfolio_config.initial_balance?round((realized+unrealized)/db.portfolio_config.initial_balance*100,3):0,
    unrealizedComplete, unpricedPositions,
    winRate:closed.length?round(wins.length/closed.length*100,2):0,
    avgProfit:wins.length?round(grossWins/wins.length):0,
    avgLoss:losses.length?round(-grossLoss/losses.length):0,
    maxDrawdown:round(maxDrawdown,3), profitFactor:grossLoss?round(grossWins/grossLoss,3):grossWins?null:0,
    totalTrades, winningTrades:wins.length, losingTrades:losses.length,
    feesPaid:round(fees), slippageCost:round(slippageCost)
  });
});
app.get("/performance/agents", (_req,res) => {
  const names=[...new Set(db.decisions.map(d=>d.agent))];
  res.json(names.map(agent=>{const rows=db.decisions.filter(d=>d.agent===agent);return {agent,totalRecommendations:rows.length,buyRecommendations:rows.filter(d=>d.recommendation==="BUY").length,holdRecommendations:rows.filter(d=>d.recommendation==="HOLD").length,rejectRecommendations:rows.filter(d=>d.recommendation==="REJECT").length,successfulPredictions:null,failedPredictions:null,avgReturn:null,avgReturnAfterFees:null,performanceVerified:false,metricStatus:"not_measured",accuracyByCondition:{},strategyPerformance:{}};}));
});
app.get("/performance/strategies", (_req,res) => res.json([]));
app.get("/validation/status", (_req,res) => res.json({
  start:db.experiment.start_time,
  tokens:freshTokens(), storageConfirmed:hasDurableStorage().length,
  now:now()
}));
app.get("/validation/report", (_req,res) => res.json({
  tokens:freshTokens(), storageConfirmed:hasDurableStorage().length,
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

const wsTickets = new Map();

app.post("/ws-ticket", (_req,res) => {
  const issuedAt = Date.now();
  for (const [ticket, expiresAt] of wsTickets) {
    if (expiresAt <= issuedAt) wsTickets.delete(ticket);
  }
  const ticket = crypto.randomBytes(32).toString("base64url");
  wsTickets.set(ticket, issuedAt + 30_000);
  res.json({ ticket, expiresIn: 30 });
});

const PORT=process.env.PORT || 4000;
const server=app.listen(PORT,()=>{
  console.log(`SOLANA HIVE API listening on ${PORT}`);
  console.log("API authentication configured:",Boolean(process.env.API_SECRET && process.env.API_SECRET.length>=32));
});
// WebSocket server for real-time agent/frontend communication
const WebSocket = require("ws");
const wss = new WebSocket.Server({ server, path: "/ws" });

const wsClients = new Set();

wss.on("connection", (ws, req) => {
  // Accept a short-lived, single-use ticket issued by the API-key-protected
  // /ws-ticket endpoint. The long-lived API_SECRET never reaches the browser.
  const url = new URL(req.url, `http://${req.headers.host}`);
  const ticket = url.searchParams.get("ticket");
  const expiresAt = ticket ? wsTickets.get(ticket) : undefined;
  if (!expiresAt || expiresAt <= Date.now()) {
    if (ticket) wsTickets.delete(ticket);
    ws.close(4001, "Unauthorized or expired ticket");
    return;
  }
  wsTickets.delete(ticket);
  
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

// Agent communication logging
function logAgentChat(agentName, message, type = "info", relatedMint = null) {
  const chatEntry = {
    id: Date.now() + Math.floor(Math.random() * 10000),
    agent: agentName,
    message,
    type, // info, warning, error, decision, trade, analysis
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
  const positions = openPositions();
  const unrealized = positions.reduce((s, p) => s + publicPosition(p).unrealized_pnl, 0);
  const realized = db.positions.reduce((s, p) => s + num(p.realized_pnl), 0);
  broadcast({ 
    type: "pnl_update", 
    payload: { 
      unrealized: round(unrealized), 
      realized: round(realized), 
      total: round(unrealized + realized),
      positions: positions.map(publicPosition),
      balance: db.portfolio_config.balance
    }, 
    timestamp: now() 
  });
}

// Broadcast position update
function broadcastPositionUpdate(position) {
  broadcast({ type: "position_update", payload: publicPosition(position), timestamp: now() });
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
  setInterval(scheduledScan,120000);
}
export { db, broadcast };
