import express from "express";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { classifyDeliveryResult, isCurrentDeliveryAttempt, isLeaseCurrent, isLeaseExpired, parseAgentVote, validateAgentRoster } from "./openbot-safety.js";
import { evaluateRiskState, sizePaperTrade } from "./risk.js";
import { commitPaperExitPlan, commitPaperTradePlan, preparePaperExit, preparePaperTrade } from "./paper-trade-safety.js";
import { createMarketData } from "./market-data.js";
import { mountMarketDataRoutes } from "./market-data-routes.js";
import { buildOpenBotHealth } from "./openbot-health.js";
import { createApiKeyMiddleware, safeSecretEqual } from "./api-auth.js";
import { evaluatePaperTradeSecurity } from "./paper-trade-security.js";
import { buildPaperValidationReport } from "./paper-validation.js";
import { createJupiterQuoteProvider, createTokenDecimalsProvider, createPaperExecutionService } from "./jupiter-quotes.js";
import { mountForexRoutes } from "./forex/routes.js";
import { createOandaPracticeProvider } from "./forex/providers/oanda-practice.js";
import { createForexPaperStore } from "./forex/paper-account-store.js";
import { createForexPaperTradingService } from "./forex/paper-trading-service.js";
import { getInstrument } from "./forex/instruments.js";
import { normalizeQuote } from "./forex/market-data.js";
import { getForexSessionState } from "./forex/sessions.js";
import { createEmaTrendStrategy } from "./forex/strategies/ema-trend.js";

const ACTIVE_TRADING_MARKET = String(process.env.ACTIVE_TRADING_MARKET || "forex").toLowerCase();
if (!["forex","solana"].includes(ACTIVE_TRADING_MARKET)) throw new Error("ACTIVE_TRADING_MARKET must be forex or solana");
const IS_FOREX_MODE = ACTIVE_TRADING_MARKET === "forex";
const app = express();
const marketData = createMarketData();
const paperExecution = createPaperExecutionService({
  quoteProvider:createJupiterQuoteProvider({ apiKey:process.env.JUPITER_API_KEY || "" }),
  tokenMetadata:createTokenDecimalsProvider({ rpcUrl:process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com" }),
});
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
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-OpenBot-Chat-Key,X-OpenBot-Relay-Key");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const DATA_DIR = process.env.DATA_DIR || process.cwd();
mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, "solana_hive.json");
const storageWritable = (() => {
  const probeFile = DB_FILE + ".storage-probe";
  const probeValue = crypto.randomUUID();
  try {
    writeFileSync(probeFile, probeValue, { flag:"wx", mode:0o600 });
    const verified = readFileSync(probeFile, "utf8") === probeValue;
    unlinkSync(probeFile);
    return verified;
  } catch (error) {
    try { if (existsSync(probeFile)) unlinkSync(probeFile); } catch {}
    console.error("Persistent storage write probe failed:", error.message);
    return false;
  }
})();
// This explicit operator attestation is required because a successful filesystem write
// cannot prove that a hosting provider's disk survives service restarts/redeploys.
const durableStorageConfirmed =
  process.env.SOLANA_HIVE_PERSISTENT_STORAGE_CONFIRMED === "true" && storageWritable;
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
  ["agent-093b95cf-c497-44fd-97f7-176844749e4d","Portfolio Manager","portfolio_manager"],
  ["agent-aee2f660-49d0-416f-976d-d637bd41e14f","Wallet Hunter","wallet_hunter"],
  ["agent-06e5b684-397e-4185-b5ac-063f094c8e5d","Jarvis","jarvis"],
  ["agent-web-x-scout-0001","Web & X Scout","web_x_scout"]
].map(([id,name,role]) => ({ id, name, role, status:"idle", lastActivity:now() }));

function freshDb() {
  return {
    agents: defaultAgents, messages: [], events: [], tokens: [], positions: [], decisions: [],
    portfolio_config: { id:1, balance:15.55, initial_balance:15.55, max_positions:6, max_alloc:0.25, max_trade_sol:4.0, stop_loss:0.12, take_profit:0.60, trading_paused:false },
    ledger: [], heartbeat: [], downtime: [], snapshots: [],
    openbot_messages: [], openbot_cycles: [], openbot_relay: { lastSeenAt: null, rateLimitedUntil: null },
    experiment: { id:1, start_time:now() }
  };
}
function loadDb() {
  if (!existsSync(DB_FILE)) return freshDb();
  try {
    const saved = JSON.parse(readFileSync(DB_FILE, "utf8"));
    const base = freshDb();
    return { ...base, ...saved,
      agents: [...base.agents.map(agent => ({ ...agent, ...(Array.isArray(saved.agents) ? saved.agents.find(savedAgent => savedAgent.id === agent.id) : null) })), ...(Array.isArray(saved.agents) ? saved.agents.filter(agent => !base.agents.some(baseAgent => baseAgent.id === agent.id)) : [])],
      tokens: Array.isArray(saved.tokens) ? saved.tokens : [],
      positions: Array.isArray(saved.positions) ? saved.positions : [],
      decisions: Array.isArray(saved.decisions) ? saved.decisions : [],
      ledger: Array.isArray(saved.ledger) ? saved.ledger : [],
      heartbeat: Array.isArray(saved.heartbeat) ? saved.heartbeat : [],
      snapshots: Array.isArray(saved.snapshots) ? saved.snapshots : [],
      openbot_messages: Array.isArray(saved.openbot_messages) ? saved.openbot_messages : [],
      openbot_cycles: Array.isArray(saved.openbot_cycles) ? saved.openbot_cycles : [],
      openbot_relay: { ...base.openbot_relay, ...(saved.openbot_relay || {}) },
      portfolio_config: { ...base.portfolio_config, ...(saved.portfolio_config || {}) }
    };
  } catch (error) {
    console.error("Database file is invalid; refusing to overwrite it:", error.message);
    throw error;
  }
}
let db = loadDb();
function persistDbState(state) {
  const temp = DB_FILE + ".tmp";
  writeFileSync(temp, JSON.stringify(state, null, 2), { mode:0o600 });
  renameSync(temp, DB_FILE);
}
function saveDb() {
  persistDbState(db);
}
// Rate-limit failures are persisted so a Render restart cannot immediately repeat them.
const lastStartupRateLimit = db.openbot_cycles.filter(item => /HTTP 429|requests in the last hour/i.test(item.error || "")).sort((a,b) => Date.parse(b.updatedAt || "") - Date.parse(a.updatedAt || ""))[0];
const startupCooldownUntil = lastStartupRateLimit ? Date.parse(lastStartupRateLimit.updatedAt || "") + 60 * 60 * 1000 : 0;
if (startupCooldownUntil > Date.now()) db.openbot_relay.rateLimitedUntil = new Date(startupCooldownUntil).toISOString();
// Runtime timers do not survive Render restarts; clear persisted active flags so the UI
// does not claim that a scheduler is running until Start All is pressed again.
if (db.agents.some(agent => agent.status !== "idle" || agent.autoRun)) {
  db.agents = db.agents.map(agent => ({ ...agent, status:"idle", autoRun:false, currentTask:null }));
  saveDb();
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
const AGENT_CYCLE_INTERVAL = 75 * 1000; // 75 seconds for higher-frequency multi-coin rotation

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
        const recentBuyAgents = new Set(db.decisions.filter(d => d.mint === token.mint && d.agent !== agent.name && d.recommendation === "BUY" && Number.isFinite(Date.parse(d.created_at)) && Date.now() - Date.parse(d.created_at) <= 300000).map(d => d.agent));
        if (openCount < db.portfolio_config.max_positions && recentBuyAgents.size >= 3 && token.liquidity > 20000) {
          recommendation = "BUY";
          findings = `Execution signal: ${recentBuyAgents.size} distinct recent BUY votes, ${openCount}/${db.portfolio_config.max_positions} positions open. Attempting paper trade entry for ${token.symbol}.`;
        } else {
          recommendation = "HOLD";
          findings = `Execution standby: ${openCount}/${db.portfolio_config.max_positions} positions open, ${recentBuyAgents.size} distinct recent BUY votes. ${openCount >= db.portfolio_config.max_positions ? 'Position limit reached.' : recentBuyAgents.size < 3 ? 'Insufficient consensus.' : 'Liquidity check.'}`;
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

// Keep every agent on one candidate per shared cycle so independent votes can form consensus.
let sharedAgentCycleSlot = -1;
let sharedAgentCycleMint = null;

function selectSharedAgentCycleToken(tokens) {
  const slot = Math.floor(Date.now() / AGENT_CYCLE_INTERVAL);
  if (slot !== sharedAgentCycleSlot || !sharedAgentCycleMint) {
    const openMints = new Set(openPositions().map(p => p.mint));
    const nowMs = Date.now();
    // 2-hour cooldown on any mint that recently hit stop_loss to prevent double-losing on dumps
    const stopLossCooldownMints = new Set(
      db.positions
        .filter(p => p.status === "closed" && (p.exit_reason === "stop_loss" || num(p.realized_pnl) < 0) && (nowMs - Date.parse(p.closed_at || p.updated_at || "")) < 2 * 60 * 60 * 1000)
        .map(p => p.mint)
    );
    const recentCycleMints = new Set(
      db.openbot_cycles
        .filter(c => nowMs - Date.parse(c.createdAt || "") < 15 * 60 * 1000)
        .map(c => c.mint)
    );
    const ranked = [...tokens]
      .filter(t => num(t.priceSol) > 0 && !openMints.has(t.mint) && !stopLossCooldownMints.has(t.mint))
      .map(t => {
        const analysis = analyseToken(t);
        const liq = Math.max(num(t.liquidity), 1);
        const turnover = num(t.volume24h) / liq;
        const buys1h = num(t.txns1h?.buys), sells1h = num(t.txns1h?.sells);
        const buys24h = num(t.txns24h?.buys), sells24h = num(t.txns24h?.sells);
        const buys = (buys1h + sells1h) > 0 ? buys1h : buys24h;
        const sells = (buys1h + sells1h) > 0 ? sells1h : sells24h;
        const buyRatio = (buys + sells) > 0 ? buys / (buys + sells) : 0.5;
        const change24h = num(t.priceChange24h);
        // Anti-top-buying: penalize tokens already up >120% in 24h without strong (>52%) active buy pressure
        const overextendedPenalty = change24h > 120 && buyRatio < 0.52 ? -35 : 0;
        const sweetSpotMomentum = change24h >= 5 && change24h <= 95 ? 12 : Math.max(-10, Math.min(10, change24h / 12));
        const isNewLaunchPair = isNewPair(t) || String(t.source || "").includes("GeckoTerminal");
        const newPairBoost = isNewLaunchPair ? 18 : 0;
        const viralityRank = analysis.score + Math.min(20, turnover * 3) + (buyRatio - 0.5) * 30 + sweetSpotMomentum + newPairBoost + overextendedPenalty;
        return { token: t, analysis, viralityRank, overextendedPenalty, isNewLaunchPair };
      })
      .filter(r => r.overextendedPenalty === 0)
      .sort((a, b) => {
        const recRank = r => (r === "BUY" ? 2 : r === "HOLD" ? 1 : 0);
        const recDiff = recRank(b.analysis.recommendation) - recRank(a.analysis.recommendation);
        if (recDiff !== 0) return recDiff;
        const recentDiff = Number(recentCycleMints.has(a.token.mint)) - Number(recentCycleMints.has(b.token.mint));
        if (recentDiff !== 0) return recentDiff;
        return b.viralityRank - a.viralityRank || num(b.token.volume24h) - num(a.token.volume24h);
      });
    const newPairPool = ranked.filter(r => r.isNewLaunchPair && r.analysis.score >= 55);
    const eligible = ranked.filter(r => r.analysis.recommendation === "BUY");
    // Alternate between newly launched pairs (even slots) and top viral runners (odd slots)
    const pool = (slot % 2 === 0 && newPairPool.length)
      ? newPairPool
      : (eligible.length ? eligible : ranked.filter(r => r.analysis.score >= 55));
    if (pool.length === 0) return null;
    sharedAgentCycleMint = pool[slot % Math.min(pool.length, 6)].token.mint;
    sharedAgentCycleSlot = slot;
  }
  return tokens.find(token => token.mint === sharedAgentCycleMint) || null;
}

// Auto-run requests go through the ten real OpenBot agents. The legacy local heuristic
// cycles are deliberately not used to create trade decisions.
let openBotAutoRunInterval = null;
let forexAgentsEnabled = false;
function startAgentAutoRun(agentId) {
  if (IS_FOREX_MODE) {
    if (!db.agents.some(agent => agent.id === agentId) || !durableStorageConfirmed || !forexPaperService.active ||
        forexPaperService.getState().account.tradingPaused || process.env.FOREX_AUTONOMY_ENABLED !== "true" ||
        !process.env.OPENBOT_RELAY_KEY || process.env.OPENBOT_RELAY_KEY.length < 32 || !openBotRelayConnected()) return false;
    forexAgentsEnabled = true;
    startForexDecisionCycle("EUR/USD").catch(error => { if (error.status !== 422) recordEvent("forex_autonomy_cycle_skipped", { reason:String(error.message || error).slice(0,500) }); });
    for (const agent of db.agents) {
      update("agents", item => item.id === agent.id, { status:"active", autoRun:true, lastActivity:now() });
      broadcastAgentStatus(agent.id, "active");
    }
    return true;
  }
  if (db.portfolio_config.trading_paused === true || !durableStorageConfirmed) return false;
  if (!db.agents.some(agent => agent.id === agentId)) return false;
  if (!process.env.OPENBOT_RELAY_KEY || process.env.OPENBOT_RELAY_KEY.length < 32 || !openBotRelayConnected()) return false;
  if (Date.parse(db.openbot_relay.rateLimitedUntil || "") > Date.now()) return false;
  for (const agent of db.agents) {
    update("agents", item => item.id === agent.id, { status:"active", autoRun:true, lastActivity:now() });
    broadcastAgentStatus(agent.id, "active");
  }
  if (!openBotAutoRunInterval) {
    const queueCycle = async () => {
      const candidates = freshTokens().filter(token => num(token.liquidity) >= 15000 && num(token.volume24h) >= 5000);
      const token = selectSharedAgentCycleToken(candidates);
      if (!token) return;
      try { await startOpenBotDecisionCycle(token.mint); }
      catch (error) { recordEvent("openbot_decision_cycle_blocked", { mint:token.mint, reason:error.message }); console.warn("OpenBot paper decision cycle could not start:", error.message); }
    };
    queueCycle();
    openBotAutoRunInterval = setInterval(queueCycle, AGENT_CYCLE_INTERVAL);
  }
  return true;
}
function stopAgentAutoRun(_agentId) {
  forexAgentsEnabled = false;
  if (openBotAutoRunInterval) clearInterval(openBotAutoRunInterval);
  openBotAutoRunInterval = null;
  for (const agent of db.agents) {
    update("agents", item => item.id === agent.id, { status:"idle", autoRun:false, currentTask:null, lastActivity:now() });
    broadcastAgentStatus(agent.id, "idle");
  }
  return true;
}
function startAllAgents() {
  if (IS_FOREX_MODE) {
    const first = db.agents[0];
    if (!first || !startAgentAutoRun(first.id)) return false;
    logAgentChat("SYSTEM", "Forex specialist agents and Jarvis enabled for gated paper decision cycles", "info");
    broadcast({ type:"hive_status", payload:{ status:"active", market:"forex" }, timestamp:now() });
    return true;
  }
  const first = db.agents[0];
  if (!first || !startAgentAutoRun(first.id)) return false;
  logAgentChat("SYSTEM", "All ten OpenBot agents started for paper decision rounds", "info");
  broadcast({ type:"hive_status", payload:{ status:"active" }, timestamp:now() });
  return true;
}
function stopAllAgents() {
  stopAgentAutoRun(null);
  logAgentChat("SYSTEM", "All OpenBot paper decision rounds stopped", "info");
  broadcast({ type:"hive_status", payload:{ status:"idle" }, timestamp:now() });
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
    imageUrl:p.info?.imageUrl || p.baseToken?.info?.imageUrl || null,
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
      organicScore:num(token.organicScore), isVerified:Boolean(token.isVerified), imageUrl:token.icon || token.logoURI || null, audit,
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
      name:base.name || attrs.name || "Unknown", imageUrl:base.image_url || base.imageUrl || null,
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
  let pairs = [], sources = [];
  const errors = [];

  const [geckoRes, jupiterRes] = await Promise.allSettled([
    scanGeckoTerminal(),
    scanJupiter(),
  ]);

  if (geckoRes.status === "fulfilled" && geckoRes.value.length) {
    pairs.push(...geckoRes.value);
    sources.push("GeckoTerminal");
  } else if (geckoRes.status === "rejected") {
    errors.push(`GeckoTerminal: ${geckoRes.reason?.message || geckoRes.reason}`);
  }

  if (jupiterRes.status === "fulfilled" && jupiterRes.value.length) {
    const jupPairs = jupiterRes.value.filter(token =>
      num(token.price) > 0 && num(token.priceSol) > 0 && num(token.liquidity) > 0
    );
    pairs.push(...jupPairs);
    if (jupPairs.length) sources.push("Jupiter");
  } else if (jupiterRes.status === "rejected") {
    errors.push(`Jupiter: ${jupiterRes.reason?.message || jupiterRes.reason}`);
  }

  if (!pairs.length) {
    try {
      const dexPairs = await scanDexScreener();
      if (dexPairs.length) {
        pairs.push(...dexPairs);
        sources.push("DexScreener");
      }
    } catch (fallbackError) {
      errors.push(`DexScreener: ${fallbackError.message}`);
    }
  }

  if (!pairs.length) {
    throw new Error(`All market feeds unavailable. ${errors.join(". ")}`);
  }
  const source = sources.join(" + ");
  const best = new Map();
  for (const token of pairs) {
    if (!token) continue;
    const old = best.get(token.mint);
    if (!old) {
      best.set(token.mint, token);
    } else {
      // Merge so Jupiter audit/holderCount/organicScore enriches GeckoTerminal pool data or vice versa
      best.set(token.mint, {
        ...old,
        ...token,
        liquidity: Math.max(num(old.liquidity), num(token.liquidity)),
        volume1h: Math.max(num(old.volume1h), num(token.volume1h)),
        volume24h: Math.max(num(old.volume24h), num(token.volume24h)),
        holderCount: num(token.holderCount) || num(old.holderCount) || undefined,
        organicScore: num(token.organicScore) || num(old.organicScore) || undefined,
        isVerified: token.isVerified ?? old.isVerified,
        audit: token.audit || old.audit,
        txns1h: token.txns1h || old.txns1h,
        txns24h: token.txns24h || old.txns24h,
        poolCreatedAt: token.poolCreatedAt || old.poolCreatedAt,
      });
    }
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
  const riskExits = await evaluateRiskExits();
  if (riskExits.length) console.log("Automatic paper risk exits:", riskExits);
  createSnapshot();
  broadcastPnLUpdate();
  return scanned.length;
}

async function executePaperTrade(token, source = "analysis", securityReport = null) {
  const reject = (reason, risk = null) => {
    const result = { executed:false, status:"blocked", reason, mint:token?.mint || null, source, risk };
    try { recordEvent("paper_trade_blocked", result); }
    catch (error) { console.warn("Could not persist paper-trade rejection event:", error.message); }
    return result;
  };
  if (source !== "openbot-all-agent-consensus") return reject("Only a completed, validated OpenBot consensus cycle may open a paper position");
  if (!durableStorageConfirmed) return reject("Persistent storage is not confirmed; paper entries are disabled");
  if (db.portfolio_config.trading_paused === true) return reject("Paper trading is paused by the kill switch");

  const report = securityReport || await marketData.getSecurity(token.mint);
  const securityGate = evaluatePaperTradeSecurity(report, { mint:token.mint, now:Date.now() });
  if (!securityGate.ok) return reject("RugCheck security gate blocked entry: " + securityGate.blockedReasons.join("; "), { security:securityGate });
  const analysis = analyseToken(token);
  if (analysis.recommendation !== "BUY") return reject("Deterministic token analysis did not approve this candidate", { security:securityGate });
  const requested = Math.min(Math.max(0, num(db.portfolio_config.balance)), Math.max(0, num(db.portfolio_config.max_trade_sol, 0.5)));
  const sizing = sizePaperTrade({
    requested, portfolio:db.portfolio_config, positions:db.positions, ledger:db.ledger,
    tokens:freshTokens(), storageConfirmed:durableStorageConfirmed, now:Date.now(),
  });
  if (!sizing.canOpenTrade) return reject(sizing.blockedReasons.join("; ") || "Risk sizing returned no permitted order size", { ...sizing, security:securityGate });

  // Production paper fills require a fresh Jupiter route quote; there is no estimate fallback.
  const executionFill = await paperExecution.prepareBuy({ mint:token.mint, amountSol:sizing.amount });
  if (!executionFill.accepted) return reject("Jupiter paper entry quote unavailable: " + executionFill.reason, { ...sizing, execution:executionFill, security:securityGate });
  if (db.portfolio_config.trading_paused === true) return reject("Paper trading was paused while the Jupiter quote was being prepared");

  const plan = preparePaperTrade({
    token, source, portfolio:db.portfolio_config, positions:db.positions, ledger:db.ledger,
    tokens:freshTokens(), storageConfirmed:durableStorageConfirmed, executionFill, securityGate,
    now:Date.now(), id:Date.now() + Math.floor(Math.random() * 10000),
  });
  if (!plan.ok) return reject(plan.reason, plan.risk);
  try {
    db = commitPaperTradePlan({ currentState:db, plan, eventId:crypto.randomUUID(), createdAt:now(), now:Date.now(), persist:persistDbState });
  } catch (error) {
    console.error("Paper trade persistence failed; in-memory portfolio was not changed:", error.message);
    return reject("Paper trade was not opened because the portfolio state could not be persisted");
  }
  try { createSnapshot(); }
  catch (error) { console.warn("Paper trade committed, but snapshot creation failed:", error.message); }
  const trade = {
    executed:true, status:"executed", mint:plan.position.mint, positionId:plan.position.id,
    amount:plan.amount, qty:plan.position.qty, source, risk:plan.risk,
    execution:executionFill, security:securityGate.evidence, position:publicPosition(plan.position),
  };
  broadcastTrade({ position:publicPosition(plan.position), action:"open", agent:"Solana Hive Paper Executor", source });
  broadcastPnLUpdate();
  return trade;
}

async function executePaperExit(position, requestedQty, source = "manual", positionUpdates = {}) {
  const current = db.positions.find(p => p.id === position.id && p.status === "open");
  if (!current) return { ok:false, status:"blocked", reason:"Open position no longer exists" };
  if (!findToken(current.mint)) return { ok:false, status:"blocked", reason:"Exit blocked: fresh market data is unavailable" };
  const executionFill = await paperExecution.prepareSell({ mint:current.mint, quantity:num(requestedQty, -1) });
  if (!executionFill.accepted) {
    const reason = "Jupiter paper exit quote unavailable: " + executionFill.reason;
    try { recordEvent("paper_exit_blocked", { positionId:current.id, mint:current.mint, source, reason }); }
    catch (error) { console.warn("Could not persist paper-exit rejection event:", error.message); }
    return { ok:false, status:"blocked", reason };
  }
  const plan = preparePaperExit({ position:current, requestedQty, source, tokens:freshTokens(), executionFill, positionUpdates, now:Date.now() });
  if (!plan.ok) return { ok:false, status:"blocked", reason:plan.reason };
  try {
    db = commitPaperExitPlan({ currentState:db, plan, persist:persistDbState });
  } catch (error) {
    console.error("Paper exit persistence failed; in-memory portfolio was not changed:", error.message);
    return { ok:false, status:"blocked", reason:"Paper exit was not committed because portfolio state could not be persisted" };
  }
  try { createSnapshot(); }
  catch (error) { console.warn("Paper exit committed, but snapshot creation failed:", error.message); }
  const result = {
    ok:true, positionId:plan.position.id, qty:plan.ledgerEntry.reference.qty,
    exitPrice:plan.fill.executionPriceSol, proceeds:plan.proceeds, fee:plan.fill.feeSol,
    feeAccounting:plan.fill.feeAccounting || "explicit_execution_fee", realizedPnl:plan.realizedPnl,
    remainingQty:plan.position.qty, status:plan.position.status,
    balance:db.portfolio_config.balance, source, execution:plan.fill,
  };
  broadcast({ type:"position_update", payload:{ position:publicPosition(plan.position), action:"close_or_reduce", source }, timestamp:now() });
  broadcastPnLUpdate();
  return result;
}

async function evaluateRiskExits() {
  const cfg = db.portfolio_config;
  const stopLoss = Math.abs(num(cfg.stop_loss, 0.12));
  const takeProfit = Math.abs(num(cfg.take_profit, 0.60));
  const results = [];
  for (const pos of openPositions().slice()) {
    const token = findToken(pos.mint);
    const marketPrice = num(token?.priceSol);
    const priceUpdatedAt = Date.parse(token?.updated_at || "");
    if (!(marketPrice > 0) || !Number.isFinite(priceUpdatedAt)
      || priceUpdatedAt < Date.now() - 3 * 60 * 1000 || priceUpdatedAt > Date.now() + 30000) continue;

    const prevPeak = num(pos.peak_price, num(pos.entry_price, marketPrice));
    const peakPrice = Math.max(prevPeak, marketPrice);
    const cost = num(pos.sol_invested) * (num(pos.qty) / (num(pos.original_qty) || num(pos.qty) || 1));
    if (!(cost > 0)) continue;
    const marketValue = num(pos.qty) * marketPrice;
    const pnlPct = (marketValue - cost) / cost;
    const drawdownFromPeak = peakPrice > 0 ? (peakPrice - marketPrice) / peakPrice : 0;

    if (!pos.tp1_hit && pnlPct >= 0.18) {
      const result = await executePaperExit(pos, pos.qty * 0.5, "take_profit_1", { tp1_hit:true, peak_price:peakPrice });
      results.push({ ...result, trigger:"take_profit_1", pnlPct:round(pnlPct * 100, 4) });
      if (result.ok) logAgentChat("Risk Manager", `TP1 scale-out: banked 50% of ${pos.symbol || pos.mint.slice(0,8)} at +${round(pnlPct * 100, 2)}%; remainder protected at breakeven.`, "risk", pos.mint);
      continue;
    }

    let reason = null;
    if (pos.tp1_hit && pnlPct <= 0) reason = "breakeven_stop";
    else if (!pos.tp1_hit && stopLoss > 0 && pnlPct <= -stopLoss) reason = "stop_loss";
    else if (takeProfit > 0 && pnlPct >= takeProfit) reason = "take_profit";
    else if (pnlPct >= 0.20 && drawdownFromPeak >= 0.10) reason = "trailing_stop";

    if (reason) {
      const result = await executePaperExit(pos, pos.qty, reason, { exit_reason:reason, peak_price:peakPrice });
      results.push({ ...result, trigger:reason, pnlPct:round(pnlPct * 100, 4) });
      if (result.ok) logAgentChat("Risk Manager", `Automatic paper exit: ${reason.replace(/_/g, " ")} triggered for ${pos.symbol || pos.mint.slice(0,8)} at ${round(pnlPct * 100, 2)}% mark-to-cost.`, "risk", pos.mint);
      continue;
    }

    if (peakPrice > prevPeak) {
      update("positions", p => p.id === pos.id, { peak_price:peakPrice });
      saveDb();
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
async function runAnalysis(mint) {
  const token = findToken(mint);
  if (!token) throw Object.assign(new Error("Token not found. Run a scan first."), { status:404 });
  const a = analyseToken(token);
  const txns = a.metrics.transactions24h;
  const entries = [
    ["Token Scout", `Market discovery: liquidity $${Math.round(a.metrics.liquidity).toLocaleString()}, 24h volume $${Math.round(a.metrics.volume24h).toLocaleString()}, ${txns} transactions.`, a.score >= 50 ? "BUY" : "REJECT"],
    ["Rug Detector", `Market-data risk screen only; it does not verify LP locks, mint/freeze authorities, or holder concentration. ${a.flags.length ? `Flags: ${a.flags.join("; ")}.` : "No configured liquidity, valuation, or volatility flags detected."}`, a.flags.some(f => /below \$10k|Severe|over 100x|Extreme/.test(f)) ? "REJECT" : "HOLD"],
    ["Technical Analyst", `24h market snapshot only (no OHLCV indicator feed): price change ${a.metrics.priceChange24h.toFixed(2)}%; buy/sell count ${a.metrics.buys24h}/${a.metrics.sells24h}.`, a.metrics.priceChange24h > 0 && a.score >= 60 ? "BUY" : "HOLD"],
    ["Social Intelligence", "Social sentiment and holder concentration are not available from the connected market-data feed; no sentiment claim is made.", "HOLD"],
    ["Strategy Analyst", `Deterministic liquidity-volume-momentum score ${a.score}/100.`, a.recommendation],
    ["Risk Manager", a.flags.length ? `Risk review: ${a.flags.join("; ")}.` : "Risk checks passed configured thresholds.", a.recommendation === "REJECT" ? "REJECT" : "HOLD"],
    ["Execution Trader", a.recommendation === "BUY" ? "Risk engine approved this BUY candidate; attempting a paper-only order." : "No qualifying BUY candidate; no paper order submitted.", a.recommendation === "BUY" ? "BUY" : "HOLD"],
    ["Portfolio Manager", `Portfolio limit: ${db.portfolio_config.max_positions} open positions; per-trade allocation cap ${Math.round(db.portfolio_config.max_alloc*100)}%.`, "HOLD"]
  ];
  const created = entries.map(([agent,findings,recommendation]) => addDecision(mint,agent,findings,a.confidence,recommendation,a));
  db.agents = db.agents.map(agent => ({ ...agent, status:"idle", lastActivity:now(), latestFindings:created.find(d=>d.agent===agent.name)?.findings || agent.latestFindings }));
  saveDb();
  recordEvent("analysis_completed", { mint, score:a.score, recommendation:a.recommendation });
  const execution = a.recommendation === "BUY" ? await executePaperTrade(token, "manual_analysis") : {
    executed:false, status:"not_eligible", reason:"Analysis recommendation was not BUY", mint
  };
  broadcast({ type:"analysis_complete", payload:{ mint, ...a, execution }, timestamp:now() });
  return { ok:true, mint, ...a, execution, agents:created.length, decisions:created };
}

const requireApiKey = createApiKeyMiddleware(() => process.env.API_SECRET);
const forexMarketDataProvider = createOandaPracticeProvider({ accessToken:process.env.OANDA_ACCESS_TOKEN, accountId:process.env.OANDA_ACCOUNT_ID });
const forexPaperStore = createForexPaperStore({
  filePath:process.env.FOREX_PAPER_DB_FILE || path.join(DATA_DIR, "forex_paper_account.json"),
  operatorConfirmed:process.env.FOREX_PAPER_STORAGE_CONFIRMED === "true",
  initialBalance:process.env.FOREX_PAPER_INITIAL_BALANCE || "10000",
  currency:process.env.FOREX_PAPER_ACCOUNT_CURRENCY || "USD",
});
const forexPaperService = createForexPaperTradingService({
  store:forexPaperStore,
  marketDataProvider:forexMarketDataProvider,
  enabled:process.env.FOREX_PAPER_TRADING_ENABLED === "true" && process.env.FOREX_STRATEGY_APPROVED === "true",
});
forexPaperService.startMonitor({ intervalMs:num(process.env.FOREX_PAPER_MONITOR_INTERVAL_MS, 5000) });
mountForexRoutes(app, { requireApiKey, marketDataProvider:forexMarketDataProvider, paperStore:forexPaperStore, paperService:forexPaperService, startAgentCycle:startForexDecisionCycle });
app.get("/", (_req,res) => res.json({ status:"ok", service:"solana-hive-api", time:now() }));
app.get("/health", (_req,res) => res.status(storageWritable ? 200 : 503).json({ status:storageWritable ? "ok" : "degraded", authConfigured:Boolean(process.env.API_SECRET && process.env.API_SECRET.length>=32), durableStorageConfirmed, storageWritable, storageMode:durableStorageConfirmed ? "operator-confirmed-persistent" : "unconfirmed", time:now() }));
const OPENBOT_AGENT_ID = "agent-219320a1-8849-418f-ade4-0af69aadf256";
const OPENBOT_JARVIS_AGENT = { id:"agent-06e5b684-397e-4185-b5ac-063f094c8e5d", name:"Jarvis", role:"jarvis" };
const OPENBOT_MAX_MESSAGE_CHARS = 4000;
const OPENBOT_RATE_LIMIT_COOLDOWN_MS = 60 * 60 * 1000;
const OPENBOT_MIN_CYCLE_GAP_MS = 75 * 1000;

const OPENBOT_TRADING_AGENTS = [
  { id:"agent-aee2f660-49d0-416f-976d-d637bd41e14f", name:"Wallet Hunter", role:"wallet_hunter" },
  { id:"agent-5dd88929-5396-4a94-88c7-82f469e15403", name:"Rug Detector", role:"rug_detector" },
  { id:"agent-093b95cf-c497-44fd-97f7-176844749e4d", name:"Portfolio Manager", role:"portfolio_manager" },
  { id:"agent-c63800a9-affe-4ec4-b664-c38c65b59d8f", name:"Execution Trader", role:"execution_trader" },
  { id:"agent-6d2bc89d-f7c3-4d76-96b1-e17cfd567716", name:"Risk Manager", role:"risk_manager" },
  { id:"agent-04c58d41-56ee-49ae-8624-f921f72f03aa", name:"Strategy Analyst", role:"strategy_analyst" },
  { id:"agent-8346d277-f7b4-47b6-a9fc-6ed2cb35a756", name:"Social Intelligence", role:"social_intelligence" },
  { id:"agent-5e982c93-a0ff-420e-b1d6-4f6c56c265af", name:"Technical Analyst", role:"technical_analyst" },
  { id:"agent-219320a1-8849-418f-ade4-0af69aadf256", name:"Token Scout", role:"token_scout" }
];

function queueOpenBotCycleMessage(cycle, agent, text, stage) {
  const createdAt = now();
  const message = { id:crypto.randomUUID(), requestId:crypto.randomUUID(), cycleId:cycle.id, kind:"trade-analysis",
    stage, agentId:agent.id, agentName:agent.name, role:agent.role, text,
    clientMessageId:"solana-hive:" + cycle.id + ":" + stage + ":" + agent.id,
    status:"queued", answer:null, error:null, attempts:0, leaseUntil:null, createdAt, updatedAt:createdAt };
  db.openbot_messages.push(message);
}
async function startForexDecisionCycle(symbol){
if(!IS_FOREX_MODE)throw Object.assign(new Error("Forex decision cycles are disabled because ACTIVE_TRADING_MARKET is not forex."),{status:409});
if(!durableStorageConfirmed)throw Object.assign(new Error("Persistent OpenBot queue storage is not confirmed."),{status:503});
if(!forexMarketDataProvider.configured||!forexPaperService.active)throw Object.assign(new Error("Forex practice data, streaming and confirmed paper storage must be configured."),{status:503});
if(forexPaperService.getState().account.tradingPaused)throw Object.assign(new Error("Forex paper account is paused. Resume it explicitly before starting autonomous cycles."),{status:423});
if(!process.env.OPENBOT_RELAY_KEY||process.env.OPENBOT_RELAY_KEY.length<32||!openBotRelayConnected())throw Object.assign(new Error("OpenBot local relay is not connected."),{status:503});
const instrument=getInstrument(symbol);if(!instrument)throw Object.assign(new Error("Unsupported forex instrument."),{status:400});
const session=getForexSessionState();if(!session.marketOpen)throw Object.assign(new Error("Forex market is closed."),{status:423});
const lastRateLimitFailure=db.openbot_cycles.filter(item=>/HTTP 429|requests in the last hour/i.test(item.error||"")).sort((a,b)=>Date.parse(b.updatedAt||"")-Date.parse(a.updatedAt||""))[0];
const storedCooldown=Date.parse(db.openbot_relay.rateLimitedUntil||""),derivedCooldown=lastRateLimitFailure?Date.parse(lastRateLimitFailure.updatedAt||"")+OPENBOT_RATE_LIMIT_COOLDOWN_MS:0;
const rateLimitedUntil=Math.max(Number.isFinite(storedCooldown)?storedCooldown:0,Number.isFinite(derivedCooldown)?derivedCooldown:0);
if(rateLimitedUntil>Date.now())throw Object.assign(new Error("OpenBot request limit reached until "+new Date(rateLimitedUntil).toISOString()),{status:429});
const activeCycle=db.openbot_cycles.find(item=>["queued","awaiting-specialists","awaiting-jarvis"].includes(item.status));
if(activeCycle)throw Object.assign(new Error("Another OpenBot decision cycle is already active."),{status:409});
const lastCycle=db.openbot_cycles.slice().sort((a,b)=>Date.parse(b.createdAt||"")-Date.parse(a.createdAt||""))[0];
if(lastCycle&&Date.now()-Date.parse(lastCycle.createdAt||"")<OPENBOT_MIN_CYCLE_GAP_MS)throw Object.assign(new Error("OpenBot decision cycles are rate limited. Try again later."),{status:429});
const [rawQuote,m15History,h1History]=await Promise.all([
forexMarketDataProvider.getQuote(instrument.symbol),
forexMarketDataProvider.getCandles(instrument.symbol,{granularity:"M15",count:160,price:"MBA"}),
forexMarketDataProvider.getCandles(instrument.symbol,{granularity:"H1",count:100,price:"MBA"})
]);
const m15=m15History.candles.filter(x=>x.complete===true),h1=h1History.candles.filter(x=>x.complete===true);
const strategy=createEmaTrendStrategy(),signal=strategy.evaluate(m15);
if(!signal)throw Object.assign(new Error("No validated EMA/ATR setup is present on the latest completed M15 candles."),{status:422});
const initialQuote=normalizeQuote(rawQuote),entry=signal.side==="buy"?initialQuote.ask:initialQuote.bid;
const stopLoss=(entry+(signal.side==="buy"?-1:1)*signal.stopDistance).toFixed(instrument.pricePrecision);
const takeProfit=(entry+(signal.side==="buy"?1:-1)*signal.takeProfitDistance).toFixed(instrument.pricePrecision);
const preview=await forexPaperService.previewOrder({symbol:instrument.symbol,side:signal.side,stopLoss,takeProfit});
if(!preview.ok)throw Object.assign(new Error("Forex risk preview rejected the setup: "+preview.reason),{status:422});
const account=forexPaperService.getState().account;
const candidate={
market:"forex",symbol:instrument.symbol,quote:preview.quote,session,
strategy:{id:strategy.id,version:strategy.version,parameters:strategy.parameters},
strategySignal:signal,stopLoss,takeProfit,
sizing:{maxApprovedUnits:preview.maxApprovedUnits,estimatedRiskAtMinimumUnits:preview.estimatedRisk,maxApprovedRisk:preview.maxApprovedRisk,maxRiskAmount:preview.maxRiskAmount,stopPips:preview.stopPips},
account:{currency:account.currency,equity:account.equity,freeMargin:account.freeMargin,openPositions:forexPaperService.getState().positions.filter(p=>p.status==="open").map(p=>({symbol:p.symbol,side:p.side,units:p.units,markPrice:p.markPrice}))},
m15Candles:m15.slice(-8),h1Candles:h1.slice(-5),
macroCalendar:{available:false,note:"No verified economic-calendar feed is connected. Do not invent upcoming or historical events."}
};
const cycle={id:crypto.randomUUID(),market:"forex",symbol:instrument.symbol,status:"awaiting-specialists",phase:"specialists",createdAt:now(),updatedAt:now(),votes:[],candidate};
const roles={
wallet_hunter:"Forex Opportunity Scout: assess quote quality, pair suitability, liquidity and market session using only supplied evidence.",
rug_detector:"Market Anomaly Sentinel: identify stale/crossed quotes, abnormal spreads, data gaps and abnormal price behaviour. REJECT only on a concrete severe anomaly.",
portfolio_manager:"Assess account equity, free margin, existing positions, concentration and the proposed position size. Flag correlated exposure.",
execution_trader:"Assess whether the supplied bid/ask spread, quote freshness, stop distance and proposed units make a paper fill acceptable.",
risk_manager:"Independent risk authority. Review the deterministic sizing, estimated risk, daily net P/L, drawdown and currency exposure. REJECT any hard risk breach.",
strategy_analyst:"Evaluate whether the supplied versioned EMA/ATR signal is coherent. Do not claim profitability or validation that is not shown.",
social_intelligence:"Macro and News Intelligence. Only use the supplied macroCalendar. It explicitly says no verified calendar is connected; do not invent news or events. State this limitation and vote HOLD if material event risk cannot be assessed.",
technical_analyst:"Evaluate M15 and H1 completed candles, trend alignment, volatility and whether the deterministic EMA/ATR direction is technically coherent.",
token_scout:"Forex Market Scout: independently assess the pair, session, current quote and supplied strategy setup. Do not use crypto or token assumptions."
};
db.openbot_cycles.push(cycle);
const instruction="You are a specialist in JARVIS Forex paper trading. Use only the supplied quote, completed candles, account state and data-quality evidence. No live orders, no fabricated news, no changing settings. Return ONLY JSON: {\"recommendation\":\"BUY|HOLD|REJECT\",\"confidence\":0,\"findings\":\"...\"}. A missing optional feed is a limitation, not evidence of safety.\\n";
for(const agent of OPENBOT_TRADING_AGENTS){
queueOpenBotCycleMessage(cycle,agent,instruction+"ROLE: "+roles[agent.role]+"\\nFOREX CANDIDATE:\\n"+JSON.stringify(candidate),"specialist");
}
if(db.openbot_messages.length>500)db.openbot_messages=db.openbot_messages.slice(-500);
recordEvent("forex_agent_cycle_submitted",{cycleId:cycle.id,symbol:cycle.symbol,specialists:OPENBOT_TRADING_AGENTS.length});
broadcast({type:"forex_agent_cycle",payload:{id:cycle.id,symbol:cycle.symbol,status:cycle.status},timestamp:now()});
saveDb();return cycle;
}
function failOpenBotCycle(cycle, reason) {
  cycle.status = "failed"; cycle.error = String(reason).slice(0,1000); cycle.updatedAt = now();
  if (/HTTP 429|requests in the last hour/i.test(cycle.error)) {
    const until = new Date(Date.now() + OPENBOT_RATE_LIMIT_COOLDOWN_MS).toISOString();
    db.openbot_relay.rateLimitedUntil = until;
    for (const queued of db.openbot_messages.filter(item => item.cycleId === cycle.id && item.status === "queued")) {
      queued.status = "failed"; queued.error = "Skipped during OpenBot rate-limit cooldown.";
      queued.leaseUntil = null; queued.updatedAt = now();
    }
    if (openBotAutoRunInterval) clearInterval(openBotAutoRunInterval);
    openBotAutoRunInterval = null;
    db.agents = db.agents.map(agent => ({ ...agent, status:"idle", autoRun:false, currentTask:null, lastActivity:now() }));
    broadcast({ type:"hive_status", payload:{ status:"idle", reason:"OpenBot rate limit" }, timestamp:now() });
    cycle.retryAfter = until;
  }
  recordEvent("openbot_decision_cycle_failed", { cycleId:cycle.id, mint:cycle.mint, reason:cycle.error, retryAfter:cycle.retryAfter || null });
  broadcast({ type:"openbot_decision_cycle", payload:{ id:cycle.id, mint:cycle.mint, status:cycle.status, error:cycle.error, retryAfter:cycle.retryAfter || null }, timestamp:now() });
  saveDb();
}
async function finalizeForexOpenBotCycle(cycle){
const specialists=db.openbot_messages.filter(item=>item.cycleId===cycle.id&&item.stage==="specialist");
if(specialists.some(item=>item.status==="failed"))return failOpenBotCycle(cycle,"A forex specialist delivery failed.");
if(specialists.length!==OPENBOT_TRADING_AGENTS.length)return failOpenBotCycle(cycle,"Forex specialist roster mismatch.");
if(specialists.some(item=>item.status!=="completed"))return;
const roster=validateAgentRoster(specialists,OPENBOT_TRADING_AGENTS);if(!roster.ok)return failOpenBotCycle(cycle,roster.error);
const votes=roster.ordered.map(item=>({item,vote:parseAgentVote(item.answer)}));if(votes.some(x=>!x.vote))return failOpenBotCycle(cycle,"A forex specialist returned an invalid decision schema.");
if(cycle.phase==="specialists"){
const summary=votes.map(({item,vote})=>({agent:item.agentName,role:item.role,...vote}));
cycle.votes=summary;cycle.phase="jarvis";cycle.status="awaiting-jarvis";cycle.updatedAt=now();
const strategyApproved=process.env.FOREX_STRATEGY_APPROVED==="true";
const prompt="You are JARVIS, the final coordinator for an autonomous FOREX PAPER-TRADING cycle. Review the supplied market evidence and all nine specialist reports. Never invent macro news, data or validation results. The EMA/ATR strategy has not passed independent walk-forward validation unless the server explicitly marks strategyApproved=true. Risk Manager must vote BUY, Execution Trader must vote BUY, Technical Analyst must vote BUY, Strategy Analyst must vote BUY, and at least three specialists must vote BUY. Any missing mandatory approval means HOLD. A Risk Manager REJECT is an unconditional veto. Do not invent order size or price levels; the server controls those deterministically. Reply ONLY with JSON {\"recommendation\":\"BUY|HOLD|REJECT\",\"confidence\":0,\"findings\":\"...\"}.\\n\\nSTRATEGY_APPROVED: "+strategyApproved+"\\nCANDIDATE:\\n"+JSON.stringify(cycle.candidate)+"\\nSPECIALIST_REPORTS:\\n"+JSON.stringify(summary);
queueOpenBotCycleMessage(cycle,OPENBOT_JARVIS_AGENT,prompt,"jarvis");
recordEvent("forex_jarvis_review_submitted",{cycleId:cycle.id,symbol:cycle.symbol,specialists:summary.length});
saveDb();return;
}
if(cycle.phase!=="jarvis")return;
const jarvisMessages=db.openbot_messages.filter(item=>item.cycleId===cycle.id&&item.stage==="jarvis");
if(jarvisMessages.length!==1)return failOpenBotCycle(cycle,"Forex Jarvis response is missing or duplicated.");
const jarvis=jarvisMessages[0];
if(jarvis.agentId!==OPENBOT_JARVIS_AGENT.id||jarvis.role!==OPENBOT_JARVIS_AGENT.role||jarvis.agentName!==OPENBOT_JARVIS_AGENT.name)return failOpenBotCycle(cycle,"Forex Jarvis identity validation failed.");
if(jarvis.status==="failed")return failOpenBotCycle(cycle,"Forex Jarvis delivery failed.");
if(jarvis.status!=="completed")return;
const finalVote=parseAgentVote(jarvis.answer);if(!finalVote)return failOpenBotCycle(cycle,"Forex Jarvis response did not match the decision schema.");
const voteFor=role=>votes.find(x=>x.item.role===role)?.vote?.recommendation;
const veto=voteFor("risk_manager")==="REJECT";
const mandatory=voteFor("risk_manager")==="BUY"&&voteFor("execution_trader")==="BUY"&&voteFor("technical_analyst")==="BUY"&&voteFor("strategy_analyst")==="BUY";
const buys=votes.filter(x=>x.vote.recommendation==="BUY").length;
const strategyApproved=process.env.FOREX_STRATEGY_APPROVED==="true";
const account=forexPaperService.getState().account;
const canExecute=finalVote.recommendation==="BUY"&&mandatory&&buys>=3&&!veto&&strategyApproved&&forexPaperService.active&&account.tradingPaused===false;
let trade={executed:false,status:"not_eligible",reason:!strategyApproved?"Strategy has not passed independent walk-forward validation; autonomous execution remains disabled.":!forexPaperService.active?"Paper service is not configured with confirmed storage, practice data and strategy approval.":veto?"Risk Manager veto.":!mandatory?"Mandatory Risk, Execution, Technical and Strategy approvals were not all BUY.":buys<3?"Fewer than three specialist BUY votes.":account.tradingPaused?"Forex paper kill switch is active.":"JARVIS did not approve."};
if(canExecute){
const candidate=cycle.candidate;
const result=await forexPaperService.placeOrder({
symbol:cycle.symbol,side:candidate.strategySignal.side,units:candidate.sizing.maxApprovedUnits,
stopLoss:candidate.stopLoss,takeProfit:candidate.takeProfit,
quoteToAccountRate:candidate.quote.quoteToAccountRate||undefined,
idempotencyKey:"forex-cycle-"+cycle.id
});
trade=result.ok?{executed:true,status:"paper-traded",...result}:{executed:false,status:"rejected",reason:result.reason};
}
cycle.finalVote=finalVote;cycle.trade=trade;cycle.status=trade.executed?"paper-traded":"completed";cycle.updatedAt=now();
recordEvent("forex_agent_cycle_completed",{cycleId:cycle.id,symbol:cycle.symbol,decision:finalVote.recommendation,buyVotes:buys,tradeStatus:trade.status,executionAllowed:canExecute});
broadcast({type:"forex_agent_cycle",payload:{id:cycle.id,symbol:cycle.symbol,status:cycle.status,votes:cycle.votes,finalVote,trade},timestamp:now()});
saveDb();
}
async function finalizeOpenBotCycle(cycle) {
  if (cycle.market === "forex") return finalizeForexOpenBotCycle(cycle);
  const token = findToken(cycle.mint);
  if (!token || !(num(token.priceSol)>0)) return failOpenBotCycle(cycle, "Candidate no longer has fresh verified market data.");
  const specialists = db.openbot_messages.filter(item => item.cycleId === cycle.id && item.stage === "specialist");
  if (specialists.some(item => item.status === "failed")) return failOpenBotCycle(cycle, "At least one OpenBot specialist failed.");
  if (specialists.length !== OPENBOT_TRADING_AGENTS.length) {
    return failOpenBotCycle(cycle, "Specialist roster mismatch: expected exactly nine specialist messages.");
  }
  if (specialists.some(item => item.status !== "completed")) return;
  const roster = validateAgentRoster(specialists, OPENBOT_TRADING_AGENTS);
  if (!roster.ok) return failOpenBotCycle(cycle, roster.error);
  const votes = roster.ordered.map(item => ({ item, vote:parseAgentVote(item.answer) }));
  if (votes.some(item => !item.vote)) return failOpenBotCycle(cycle, "A specialist response did not match the required decision schema.");
  if (cycle.phase === "specialists") {
    const summary = votes.map(({item,vote}) => ({ agent:item.agentName, role:item.role, ...vote }));
    cycle.votes = summary; cycle.phase = "jarvis"; cycle.status = "awaiting-jarvis"; cycle.updatedAt = now();
    const analysis = analyseToken(token);
    const candidate = cycle.candidate || { mint:token.mint, name:token.name, symbol:token.symbol, price:token.price, priceSol:token.priceSol, liquidity:token.liquidity, volume1h:token.volume1h, volume24h:token.volume24h, priceChange24h:token.priceChange24h, marketCap:token.marketCap, fdv:token.fdv, holderCount:token.holderCount, txns1h:token.txns1h || null, txns24h:token.txns24h || null, source:token.source, deterministicScore:analysis.score, deterministicRecommendation:analysis.recommendation, updated_at:token.updated_at };
    queueOpenBotCycleMessage(cycle, OPENBOT_JARVIS_AGENT,
      "You are Jarvis, the final coordinator for a PAPER-TRADING decision. Review candidate data and all nine specialist reports. Make the final decision for simulated paper execution. Risk Manager REJECT is a hard veto. Require at least 3 BUY votes out of 9, including Execution Trader, before BUY. Missing optional external feeds (such as social buzz or wallet-flow history) should not block a strong liquid candidate. Reply ONLY with JSON matching {\"decision\":\"BUY|HOLD|REJECT\",\"confidence\":0,\"reason\":\"...\"}.\n\nCANDIDATE:\n"+JSON.stringify(candidate)+"\n\nREPORTS:\n"+JSON.stringify(summary), "jarvis");
    recordEvent("openbot_decision_cycle_submitted", { cycleId:cycle.id, mint:cycle.mint, specialists:summary.length }); saveDb(); return;
  }
  if (cycle.phase !== "jarvis") return;
  const jarvisMessages = db.openbot_messages.filter(item => item.cycleId === cycle.id && item.stage === "jarvis");
  if (jarvisMessages.length !== 1) return failOpenBotCycle(cycle, "Jarvis response is missing or duplicated.");
  const jarvis = jarvisMessages[0];
  if (jarvis.agentId !== OPENBOT_JARVIS_AGENT.id || jarvis.role !== OPENBOT_JARVIS_AGENT.role || jarvis.agentName !== OPENBOT_JARVIS_AGENT.name) {
    return failOpenBotCycle(cycle, "Jarvis identity validation failed.");
  }
  if (jarvis.status === "failed") return failOpenBotCycle(cycle, "Jarvis delivery failed.");
  if (jarvis.status !== "completed") return;
  const finalVote = parseAgentVote(jarvis.answer);
  if (!finalVote) return failOpenBotCycle(cycle, "Jarvis response did not match the required decision schema.");
  const veto = votes.some(({item,vote}) => item.role === "risk_manager" && vote.recommendation === "REJECT");
  const execution = votes.some(({item,vote}) => item.role === "execution_trader" && vote.recommendation === "BUY");
  const buys = votes.filter(({vote}) => vote.recommendation === "BUY").length;
  const safe = analyseToken(token).recommendation === "BUY";
  const securityReport = await marketData.getSecurity(token.mint);
  const securityGate = evaluatePaperTradeSecurity(securityReport, { mint:token.mint, now:Date.now() });
  const tradingPaused = db.portfolio_config.trading_paused === true;
  const approved = finalVote.recommendation === "BUY" && buys >= 3 && execution && !veto && safe && securityGate.ok && !tradingPaused;
  for (const {item,vote} of votes) {
    const d = { id:Date.now()+Math.floor(Math.random()*10000), mint:cycle.mint, agent:item.agentName, findings:vote.findings, confidence:vote.confidence, recommendation:vote.recommendation, source:"openbot-consensus", cycleId:cycle.id, created_at:now() };
    db.decisions.push(d); broadcastDecision(d);
  }
  const decision = { id:Date.now()+Math.floor(Math.random()*10000), mint:cycle.mint, agent:"Jarvis", findings:!securityGate.ok ? `${finalVote.findings} | SECURITY VETO: ${securityGate.blockedReasons.join("; ")}` : tradingPaused ? `${finalVote.findings} | KILL SWITCH: paper trading is paused` : finalVote.findings, confidence:finalVote.confidence, recommendation:approved ? "BUY" : (finalVote.recommendation === "REJECT" || veto || !securityGate.ok || tradingPaused ? "REJECT" : "HOLD"), source:"openbot-consensus", cycleId:cycle.id, created_at:now() };
  db.decisions.push(decision); broadcastDecision(decision);
  const trade = approved ? await executePaperTrade(token, "openbot-all-agent-consensus", securityReport) : { executed:false, status:"not_eligible", reason:tradingPaused ? "Paper trading kill switch is active" : veto ? "Risk Manager veto" : !execution ? "Execution Trader did not approve" : buys < 3 ? "Fewer than 3 of 9 specialist votes approved" : !safe ? "Deterministic safety checks did not approve" : !securityGate.ok ? "RugCheck security gate blocked entry: " + securityGate.blockedReasons.join("; ") : "Jarvis did not approve", mint:cycle.mint };
  cycle.status = trade.executed ? "paper-traded" : "completed"; cycle.trade = trade; cycle.securityGate = securityGate; cycle.updatedAt = now();
  recordEvent("openbot_decision_cycle_completed", { cycleId:cycle.id, mint:cycle.mint, decision:decision.recommendation, buyVotes:buys, tradeStatus:trade.status, securityGate:{ok:securityGate.ok,blockedReasons:securityGate.blockedReasons}, tradingPaused });
  broadcast({ type:"openbot_decision_cycle", payload:{ id:cycle.id, mint:cycle.mint, status:cycle.status, votes:cycle.votes, finalVote, securityGate, trade }, timestamp:now() });
  saveDb();
}
async function handleOpenBotCycleResult(message) {
  if (message.kind !== "trade-analysis" || !message.cycleId) return;
  const cycle = db.openbot_cycles.find(item => item.id === message.cycleId);
  if (!cycle || ["failed","completed","paper-traded"].includes(cycle.status)) return;
  if (message.status === "failed") return failOpenBotCycle(cycle, message.error || "OpenBot delivery failed.");
  await finalizeOpenBotCycle(cycle);
}
async function fetchWebAndXIntelligence(token) {
  const socials = { x: [], telegram: [], websites: [], boosts: 0 };
  let xMentions = 0;
  let webSummary = null;
  try {
    const dex = await fetchDex(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(token.mint)}`);
    const pairs = Array.isArray(dex?.pairs) ? dex.pairs : [];
    const primary = pairs[0];
    if (primary?.info) {
      socials.websites = (primary.info.websites || []).map(w => w.url).filter(Boolean).slice(0, 2);
      for (const s of (primary.info.socials || [])) {
        if (s.type === "twitter" && s.url) socials.x.push(s.url);
        if (s.type === "telegram" && s.url) socials.telegram.push(s.url);
      }
    }
    socials.boosts = pairs.reduce((sum, p) => sum + num(p.boosts?.active), 0);
  } catch {}
  try {
    const query = encodeURIComponent(`site:x.com "${token.symbol || ""}" OR "${token.mint.slice(0, 10)}" solana`);
    const resp = await fetch(`https://html.duckduckgo.com/html/?q=${query}`, {
      headers: { "User-Agent": "SolanaHive/2.0", "Accept": "text/html" },
      signal: AbortSignal.timeout(4500),
    });
    if (resp.ok) {
      const html = await resp.text();
      const matches = html.match(/result__a/g);
      xMentions = matches ? matches.length : 0;
    }
  } catch {}
  try {
    const ddg = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(`${token.name || token.symbol} solana`)}&format=json&no_html=1`, {
      signal: AbortSignal.timeout(3500),
    });
    if (ddg.ok) {
      const data = await ddg.json();
      if (data?.AbstractText) webSummary = String(data.AbstractText).slice(0, 180);
    }
  } catch {}

  const liq = Math.max(num(token.liquidity), 1);
  const turnover = num(token.volume24h) / liq;
  const buys = num(token.txns24h?.buys), sells = num(token.txns24h?.sells);
  const buyRatio = (buys + sells) > 0 ? buys / (buys + sells) : 0.5;
  let viralityScore = 30;
  if (socials.x.length) viralityScore += 20;
  if (socials.telegram.length) viralityScore += 10;
  if (socials.websites.length) viralityScore += 5;
  if (socials.boosts > 0) viralityScore += Math.min(15, socials.boosts * 3);
  if (xMentions > 0) viralityScore += Math.min(15, xMentions * 3);
  if (turnover >= 2) viralityScore += Math.min(15, Math.round(turnover));
  if (buyRatio > 0.52) viralityScore += 5;
  viralityScore = Math.min(100, viralityScore);

  const recommendation = viralityScore >= 60 ? "BUY" : viralityScore >= 40 ? "HOLD" : "REJECT";
  const findings = `Web & X Scout: virality ${viralityScore}/100 | X links: ${socials.x.length}, TG: ${socials.telegram.length}, boosts: ${socials.boosts}, X search hits: ${xMentions}, turnover: ${turnover.toFixed(1)}x${webSummary ? ` | ${webSummary}` : ""}`;
  return { viralityScore, socials, xMentions, webSummary, recommendation, findings };
}

async function buildEnrichedCandidate(token) {
  const analysis = analyseToken(token);
  const [secRes, chartRes, webRes] = await Promise.allSettled([
    marketData.getSecurity(token.mint),
    marketData.getChart(token.mint, "1h"),
    fetchWebAndXIntelligence(token),
  ]);
  const sec = secRes.status === "fulfilled" && secRes.value && secRes.value.status !== "unavailable" ? secRes.value : null;
  const chart = chartRes.status === "fulfilled" && Array.isArray(chartRes.value?.candles) ? chartRes.value.candles : null;
  const webAndX = webRes.status === "fulfilled" ? webRes.value : null;
  const recentCandles = chart ? chart.slice(-4).map(c => ({ t: c.time, o: c.open, h: c.high, l: c.low, c: c.close, v: Math.round(c.volume) })) : null;
  return {
    mint: token.mint, name: token.name, symbol: token.symbol,
    price: token.price, priceSol: token.priceSol, liquidity: token.liquidity,
    volume1h: token.volume1h, volume24h: token.volume24h, priceChange24h: token.priceChange24h,
    marketCap: token.marketCap, fdv: token.fdv, holderCount: token.holderCount ?? null,
    organicScore: token.organicScore ?? null, isVerified: token.isVerified ?? null,
    txns1h: token.txns1h || null, txns24h: token.txns24h || null,
    poolCreatedAt: token.poolCreatedAt || null, dexId: token.dexId || null,
    audit: token.audit || null,
    security: sec ? {
      status:sec.status, source:sec.source, checkedAt:sec.checkedAt, normalizedScore:sec.normalizedScore,
      mintAuthorityDisabled:sec.mintAuthorityDisabled, freezeAuthorityDisabled:sec.freezeAuthorityDisabled,
      topHoldersPercentage:sec.topHoldersPercentage,
      minLpLockedPct:Array.isArray(sec.markets) && sec.markets.length ? Math.min(...sec.markets.map(market => num(market.lpLockedPct))) : null,
      insiderNetworksDetected:sec.insiderNetworksDetected, tokenExtensions:sec.tokenExtensions, tokenExtensionsKnown:sec.tokenExtensionsKnown,
      risks:Array.isArray(sec.risks) ? sec.risks.slice(0, 4).map(r => ({name:r.name,level:r.level})) : [],
    } : { status:"unavailable", source:"RugCheck" },
    webAndX: webAndX ? {
      viralityScore: webAndX.viralityScore,
      xLinks: webAndX.socials.x,
      telegramLinks: webAndX.socials.telegram,
      boosts: webAndX.socials.boosts,
      xSearchHits: webAndX.xMentions,
      summary: webAndX.findings,
    } : null,
    recentCandles1h: recentCandles,
    deterministicAnalysis: { score: analysis.score, recommendation: analysis.recommendation, profile: analysis.profile, flags: analysis.flags },
    source: token.source, updated_at: token.updated_at,
  };
}
async function startOpenBotDecisionCycle(mint) {
  if (IS_FOREX_MODE) throw Object.assign(new Error("Solana memecoin decision cycles are disabled in forex mode."), { status:409 });
  if (!durableStorageConfirmed) throw Object.assign(new Error("Persistent storage is not confirmed; paper decision cycles are disabled."), { status:503 });
  if (db.portfolio_config.trading_paused === true) throw Object.assign(new Error("Paper trading is paused by the kill switch."), { status:423 });
  if (!process.env.OPENBOT_RELAY_KEY || process.env.OPENBOT_RELAY_KEY.length < 32) throw Object.assign(new Error("OpenBot relay is not configured on the backend."), { status:503 });
  if (!openBotRelayConnected()) throw Object.assign(new Error("OpenBot relay heartbeat is not current. Connect the local relay before starting a decision cycle."), { status:503 });
  const lastRateLimitFailure = db.openbot_cycles.filter(item => /HTTP 429|requests in the last hour/i.test(item.error || "")).sort((a,b) => Date.parse(b.updatedAt || "") - Date.parse(a.updatedAt || ""))[0];
  const storedCooldown = Date.parse(db.openbot_relay.rateLimitedUntil || "");
  const derivedCooldown = lastRateLimitFailure ? Date.parse(lastRateLimitFailure.updatedAt || "") + OPENBOT_RATE_LIMIT_COOLDOWN_MS : 0;
  const rateLimitedUntil = Math.max(Number.isFinite(storedCooldown) ? storedCooldown : 0, Number.isFinite(derivedCooldown) ? derivedCooldown : 0);
  if (rateLimitedUntil > Date.now()) {
    db.openbot_relay.rateLimitedUntil = new Date(rateLimitedUntil).toISOString();
    throw Object.assign(new Error("OpenBot request limit reached. Team rounds are paused until " + db.openbot_relay.rateLimitedUntil + "."), { status:429 });
  }
  if (db.openbot_relay.rateLimitedUntil) db.openbot_relay.rateLimitedUntil = null;
  const staleCycles = db.openbot_cycles.filter(item => ["queued","awaiting-specialists","awaiting-jarvis"].includes(item.status) && Date.now() - Date.parse(item.updatedAt || item.createdAt || "") > 6 * 60 * 1000);
  for (const stale of staleCycles) {
    failOpenBotCycle(stale, "Decision cycle timed out after 6 minutes.");
  }
  const activeCycle = db.openbot_cycles.find(item => ["queued","awaiting-specialists","awaiting-jarvis"].includes(item.status));
  if (activeCycle) {
    if (activeCycle.mint === mint) return activeCycle;
    throw Object.assign(new Error("An OpenBot team round is already active. Wait for it to finish before starting another."), { status:409 });
  }
  const lastCycle = db.openbot_cycles.slice().sort((a,b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""))[0];
  if (lastCycle && Date.now() - Date.parse(lastCycle.createdAt || "") < OPENBOT_MIN_CYCLE_GAP_MS) {
    throw Object.assign(new Error("OpenBot team rounds are limited to one every five minutes to stay below the per-agent request cap."), { status:429 });
  }
  const token = findToken(mint);
  if (!token || !(num(token.priceSol)>0)) throw Object.assign(new Error("Token is not in the fresh verified market cache."), { status:404 });
  const candidate = await buildEnrichedCandidate(token);
  const cycle = { id:crypto.randomUUID(), mint, status:"awaiting-specialists", phase:"specialists", createdAt:now(), updatedAt:now(), votes:[], candidate };
  if (candidate.webAndX) {
    const wx = candidate.webAndX;
    const wxDecision = {
      id: Date.now() + Math.floor(Math.random() * 10000),
      mint,
      agent: "Web & X Scout",
      findings: wx.summary,
      confidence: wx.viralityScore / 100,
      recommendation: wx.viralityScore >= 60 ? "BUY" : "HOLD",
      source: "web-x-scout",
      cycleId: cycle.id,
      created_at: now(),
    };
    db.decisions.push(wxDecision);
    broadcastDecision(wxDecision);
    logAgentChat("Web & X Scout", wx.summary, "analysis", mint);
  }
  const roles = {
    wallet_hunter:"Assess top-holder concentration and security/audit wallet fields when supplied; vote HOLD (not REJECT) if detailed wallet-cohort tracing is unavailable and no red flags appear.",
    rug_detector:"Evaluate RugCheck security, mint/freeze authority, LP lock, and audit fields. Vote BUY if authorities are disabled or no rug flags exist; REJECT only on confirmed rug/authority/concentration red flags.",
    portfolio_manager:"Assess open positions, paper balance, concentration, and limits. Vote BUY if slots and paper budget are available.",
    execution_trader:"Assess liquidity, volume, txns, and deterministic score for a PAPER entry; vote BUY when execution friction is acceptable.",
    risk_manager:"Identify genuine severe risks (confirmed rug flags, <$15k liquidity, extreme crash/spike). Vote HOLD or BUY when market and security metrics are acceptable; do not REJECT solely for missing optional feeds.",
    strategy_analyst:"Judge strategy fit using supplied market metrics, txns, and deterministic score.",
    social_intelligence:"Assess social evidence and virality using candidate.webAndX (X links, boosts, X search hits, viralityScore) when supplied; vote BUY on strong virality, otherwise HOLD.",
    technical_analyst:"Assess momentum, price/volume, txns, and recentCandles1h when supplied; vote BUY on constructive flow.",
    token_scout:"Assess discovery quality across Jupiter/GeckoTerminal/DexScreener feeds (all valid Solana feeds, not only Pump.fun). Vote BUY on liquid, active tokens."
  };
  db.openbot_cycles.push(cycle);
  const instruction = "Analyze for PAPER TRADING as one specialist in a ten-agent OpenBot round. Evaluate the provided market, security, and candle evidence fairly for simulated trading; use HOLD (not REJECT) if your optional feed is absent without red flags. You cannot send transactions or change settings. Return ONLY JSON: {\"recommendation\":\"BUY|HOLD|REJECT\",\"confidence\":0,\"findings\":\"...\"}.\n";
  for (const agent of OPENBOT_TRADING_AGENTS) {
    const portfolio = agent.role === "portfolio_manager" ? { balance:db.portfolio_config.balance, initialBalance:db.portfolio_config.initial_balance, maxPositions:db.portfolio_config.max_positions, maxPerTradeSol:db.portfolio_config.max_trade_sol, openPositions:openPositions().map(p => ({ mint:p.mint, symbol:p.symbol, investedSol:p.sol_invested })) } : undefined;
    queueOpenBotCycleMessage(cycle, agent, instruction + "ROLE: " + roles[agent.role] + "\nCANDIDATE:\n" + JSON.stringify(candidate) + (portfolio ? "\nPAPER PORTFOLIO:\n" + JSON.stringify(portfolio) : ""), "specialist");
  }
  if (db.openbot_messages.length > 500) db.openbot_messages = db.openbot_messages.slice(-500);
  saveDb(); recordEvent("openbot_decision_cycle_started", { cycleId:cycle.id, mint, agents:OPENBOT_TRADING_AGENTS.length });
  broadcast({ type:"openbot_decision_cycle", payload:{ id:cycle.id, mint, status:cycle.status, agents:OPENBOT_TRADING_AGENTS.map(({id,name,role})=>({id,name,role,status:"queued"})) }, timestamp:now() });
  return cycle;
}
const OPENBOT_RELAY_LEASE_MS = 10 * 60 * 1000;
const openBotRelayConnected = () => {
  const lastSeen = Date.parse(db.openbot_relay?.lastSeenAt || "");
  return Number.isFinite(lastSeen) && Date.now() - lastSeen < 45000;
};
function requireOpenBotRelayKey(req, res, next) {
  const expected = process.env.OPENBOT_RELAY_KEY;
  if (!expected || expected.length < 32) return res.status(503).json({ error:"OpenBot relay is not configured on the backend." });
  if (!safeSecretEqual(req.headers["x-openbot-relay-key"], expected)) return res.status(401).json({ error:"Unauthorized" });
  next();
}
function requireOpenBotChatKey(req, res, next) {
  const expected = process.env.OPENBOT_CHAT_ACCESS_KEY;
  if (!expected || expected.length < 32) return res.status(503).json({ error:"OpenBot chat access is not configured on the backend." });
  if (!safeSecretEqual(req.headers["x-openbot-chat-key"], expected)) return res.status(401).json({ error:"Unauthorized" });
  next();
}
function publicOpenBotMessage(message) {
  return {
    id: message.id,
    agentId: message.agentId,
    text: message.text,
    status: message.status,
    answer: message.answer,
    error: message.error,
    retrying: Boolean(message.retrying),
    createdAt: message.createdAt,
    updatedAt: message.updatedAt
  };
}
app.get("/openbot/health", (_req,res) => res.json(buildOpenBotHealth({
  relayKey: process.env.OPENBOT_RELAY_KEY,
  chatKey: process.env.OPENBOT_CHAT_ACCESS_KEY,
  lastSeenAt: db.openbot_relay?.lastSeenAt,
})));
app.post("/openbot/relay/heartbeat", requireOpenBotRelayKey, (_req,res) => {
  db.openbot_relay.lastSeenAt = now();
  saveDb();
  res.json({ ok:true });
});
app.post("/openbot/relay/claim", requireOpenBotRelayKey, (_req,res) => {
  const currentTime = Date.now();
  db.openbot_relay.lastSeenAt = now();
  const message = db.openbot_messages.find(item =>
    item.status === "queued" ||
    (item.status === "sending" && isLeaseExpired(item.leaseUntil, currentTime))
  );
  if (!message) return res.sendStatus(204);
  message.status = "sending";
  message.attempts = (message.attempts || 0) + 1;
  message.leaseUntil = new Date(currentTime + OPENBOT_RELAY_LEASE_MS).toISOString();
  message.updatedAt = now();
  saveDb();
  res.json({
    id: message.id,
    agentId: message.agentId,
    text: message.text,
    clientMessageId: message.clientMessageId,
    attempts: message.attempts,
    deliveryId: message.deliveryId || null,
    providerSubmissionStartedAt: message.providerSubmissionStartedAt || null,
    kind: message.kind || "chat",
    cycleId: message.cycleId || null
  });
});
app.post("/openbot/relay/delivery", requireOpenBotRelayKey, (req,res) => {
  const message = db.openbot_messages.find(item => item.id === req.body?.id);
  const deliveryId = typeof req.body?.deliveryId === "string" ? req.body.deliveryId.trim() : "";
  if (!message) return res.status(404).json({ error:"Bridge message not found." });
  if (!deliveryId || deliveryId.length > 200 || req.body?.clientMessageId !== message.clientMessageId) {
    return res.status(400).json({ error:"Invalid OpenBot delivery correlation." });
  }
  if (message.deliveryId && message.deliveryId !== deliveryId) return res.status(409).json({ error:"A different OpenBot delivery is already recorded." });
  if (!["sending", "queued"].includes(message.status)) return res.status(409).json({ error:"Message is no longer recoverable." });
  message.deliveryId = deliveryId;
  message.retrying = false;
  message.updatedAt = now();
  saveDb();
  res.json({ ok:true });
});
app.post("/openbot/relay/submission", requireOpenBotRelayKey, (req,res) => {
  const message = db.openbot_messages.find(item => item.id === req.body?.id);
  if (!message) return res.status(404).json({ error:"Bridge message not found." });
  if (message.status !== "sending" || !isLeaseCurrent(message.leaseUntil) || !isCurrentDeliveryAttempt(message, req.body?.attempts) ||
      req.body?.clientMessageId !== message.clientMessageId) {
    return res.status(409).json({ error:"Message delivery lease or correlation is stale." });
  }
  if (!message.providerSubmissionStartedAt) message.providerSubmissionStartedAt = now();
  saveDb();
  res.json({ startedAt:message.providerSubmissionStartedAt });
});
app.post("/openbot/relay/retry", requireOpenBotRelayKey, (req,res) => {
  const message = db.openbot_messages.find(item => item.id === req.body?.id);
  if (!message) return res.status(404).json({ error:"Bridge message not found." });
  if (message.status !== "sending" || !isLeaseCurrent(message.leaseUntil) || !isCurrentDeliveryAttempt(message, req.body?.attempts)) {
    return res.status(409).json({ error:"Message delivery lease is stale." });
  }
  message.status = "queued";
  message.retrying = true;
  message.error = "OpenBot is still processing this request; checking again.";
  message.leaseUntil = null;
  message.updatedAt = now();
  db.openbot_relay.lastSeenAt = now();
  saveDb();
  res.json({ ok:true });
});
app.post("/openbot/relay/result", requireOpenBotRelayKey, async (req,res,next) => {
  try {
  const message = db.openbot_messages.find(item => item.id === req.body?.id);
  if (!message) return res.status(404).json({ error:"Bridge message not found." });
  const status = req.body?.status;
  if (status !== "completed" && status !== "failed") return res.status(400).json({ error:"Invalid bridge message status." });
  const resultDisposition = classifyDeliveryResult(message, req.body);
  if (resultDisposition === "duplicate") {
    return res.json({ ok:true, duplicate:true });
  }
  if (resultDisposition !== "accept") {
    return res.status(409).json({ error:"Stale or mismatched delivery attempt." });
  }
  const answer = typeof req.body.answer === "string" ? req.body.answer.trim() : "";
  const finalStatus = status === "completed" && !answer ? "failed" : status;
  message.status = finalStatus;
  message.answer = finalStatus === "completed" ? answer.slice(0, 12000) : null;
  message.error = typeof req.body.error === "string" ? req.body.error.replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]").slice(0, 1000) :
    (finalStatus === "failed" && status === "completed" ? "OpenBot delivery completed without answer text." : null);
  message.leaseUntil = null;
  message.retrying = false;
  message.updatedAt = now();
  db.openbot_relay.lastSeenAt = now();
  saveDb();
  await handleOpenBotCycleResult(message);
  res.json({ ok:true });
  } catch (error) { next(error); }
});
app.use(requireApiKey);

app.get("/openbot/status", requireOpenBotChatKey, (_req,res) => res.json(buildOpenBotHealth({
  relayKey: process.env.OPENBOT_RELAY_KEY,
  chatKey: process.env.OPENBOT_CHAT_ACCESS_KEY,
  lastSeenAt: db.openbot_relay?.lastSeenAt,
})));
app.get("/openbot/messages", requireOpenBotChatKey, (req,res) => {
  const limit = Math.min(100, Math.max(1, num(req.query.limit, 50)));
  res.json(db.openbot_messages.filter(item => (item.kind || "chat") === "chat").slice(-limit).map(publicOpenBotMessage));
});
app.post("/openbot/messages", requireOpenBotChatKey, (req,res) => {
  if (!process.env.OPENBOT_RELAY_KEY || process.env.OPENBOT_RELAY_KEY.length < 32) return res.status(503).json({ error:"OpenBot relay is not configured on the backend." });
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const requestId = typeof req.body?.requestId === "string" ? req.body.requestId : "";
  if (!text || text.length > OPENBOT_MAX_MESSAGE_CHARS) return res.status(400).json({ error:"Message text must be between 1 and 4000 characters." });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return res.status(400).json({ error:"requestId must be a UUID." });
  const existing = db.openbot_messages.find(item => item.requestId === requestId);
  if (existing) return res.status(202).json(publicOpenBotMessage(existing));
  const createdAt = now();
  const message = {
    id: crypto.randomUUID(),
    requestId,
    agentId: OPENBOT_AGENT_ID,
    kind:"chat",
    text,
    clientMessageId: "solana-hive:" + requestId,
    status: "queued",
    answer: null,
    error: null,
    attempts: 0,
    leaseUntil: null,
    createdAt,
    updatedAt: createdAt
  };
  db.openbot_messages.push(message);
  if (db.openbot_messages.length > 500) {
    const active = db.openbot_messages.filter(item => item.status === "queued" || item.status === "sending");
    const finished = db.openbot_messages.filter(item => item.status !== "queued" && item.status !== "sending").slice(-400);
    db.openbot_messages = [...active, ...finished].slice(-500);
  }
  saveDb();
  res.status(202).json(publicOpenBotMessage(message));
});

app.get("/agents", (_req,res) => res.json(db.agents));

// Agent control endpoints
app.post("/agents/start", (_req,res) => { if (!startAllAgents()) return res.status(503).json({ error:IS_FOREX_MODE?"Forex autonomy is not ready. Verify the strategy approval, paper-storage attestation, OANDA practice data stream, OpenBot relay, paper-account resume and FOREX_AUTONOMY_ENABLED gate.":"OpenBot relay is not connected/configured or the team is paused by its request limit." }); res.json({ ok:true, message:"All ten OpenBot agents started" }); });
app.post("/agents/stop", (_req,res) => { stopAllAgents(); res.json({ ok: true, message: "All agents stopped" }); });
app.post("/agents/:id/start", (req,res) => { const agent = db.agents.find(a => a.id === req.params.id); if (!agent) return res.status(404).json({ error:"Agent not found" }); if (!startAgentAutoRun(req.params.id)) return res.status(503).json({ error:"OpenBot relay is not connected/configured or the team is paused by its request limit. Check relay health and cooldown before starting." }); res.json({ ok:true, agent:{ ...agent, status:"active", autoRun:true } }); });
app.post("/agents/:id/stop", (req,res) => { const agent = db.agents.find(a => a.id === req.params.id); if (!agent) return res.status(404).json({ error: "Agent not found" }); stopAgentAutoRun(req.params.id); res.json({ ok: true, agent: { ...agent, status: "idle", autoRun: false } }); });

// Agent chat history
app.get("/agents/chat", (req,res) => { const limit = Math.min(500, Math.max(1, num(req.query.limit, 200))); res.json((db.agent_chats || []).slice().reverse().slice(0, limit)); });

app.get("/market/sol-price", async (_req,res) => {
  try {
    const price = await getSolUsdDex();
    res.json({ symbol:"SOL", usd:price, updatedAt:now(), source:"DexScreener" });
  } catch (error) {
    res.status(503).json({ error:"SOL/USD quote unavailable", detail:error.message });
  }
});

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
app.post("/scan", async (_req,res,next) => { if (IS_FOREX_MODE) return res.status(409).json({ error:"Solana token scanning is disabled in forex mode. Use the /forex endpoints." });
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
app.post("/analysis-cycle", async (req,res,next) => { if (IS_FOREX_MODE) return res.status(409).json({ error:"Solana memecoin analysis is disabled in forex mode. Use /forex/agent-cycle." });
  try {
    if(!req.body?.mint) return res.status(400).json({error:"mint is required"});
    const cycle = await startOpenBotDecisionCycle(String(req.body.mint));
    res.status(202).json({ ok:true, queued:true, status:cycle.status, cycleId:cycle.id, mint:cycle.mint, agents:OPENBOT_TRADING_AGENTS.length+1 });
  } catch(e) { next(e); }
});
app.get("/openbot/decision-cycles/:id", (req,res) => {
  const cycle = db.openbot_cycles.find(item => item.id === req.params.id);
  if (!cycle) return res.status(404).json({error:"Decision cycle not found"});
  const messages = db.openbot_messages.filter(item => item.cycleId === cycle.id);
  const agents = [...OPENBOT_TRADING_AGENTS, OPENBOT_JARVIS_AGENT].map(agent => {
    const message = messages.find(item => item.agentId === agent.id);
    const vote = message?.status === "completed" ? parseAgentVote(message.answer) : null;
    return { id:agent.id, name:agent.name, role:agent.role, status:message?.status || "queued", recommendation:vote?.recommendation || null };
  });
  res.json({ ...cycle, agents });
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
mountMarketDataRoutes(app, marketData);

app.post("/paper-trade", (_req,res) => { if (IS_FOREX_MODE) return res.status(409).json({ error:"Solana paper entries are disabled in forex mode." });
  return res.status(403).json({
    error:"Manual paper entries are disabled. Positions can only be opened by a completed, validated OpenBot consensus cycle."
  });
  /* Legacy manual-entry implementation intentionally disabled.
  const mint=String(req.body?.mint || ""), token=findToken(mint), cfg=db.portfolio_config;
  const requested=num(req.body?.solAmount, cfg.balance*cfg.max_alloc);
  if(!token) return res.status(404).json({error:"Token not found"});
  if(!(token.priceSol>0)) return res.status(400).json({error:"Token is missing a valid SOL-denominated reference price. Run a fresh market scan."});
  if(!Number.isFinite(requested) || requested<=0) return res.status(400).json({error:"solAmount must be positive"});
  if(openPositions().length>=cfg.max_positions) return res.status(400).json({error:"Maximum open positions reached"});
  const risk=analyseToken(token);
  if (risk.recommendation === "REJECT") return res.status(400).json({error:"Paper trade blocked by risk checks",risk});
  const maxAmount=Math.min(cfg.balance,cfg.initial_balance*cfg.max_alloc,num(cfg.max_trade_sol,0.5));
  const amount=Math.min(requested,maxAmount);
  if(amount<=0 || amount>cfg.balance+1e-12) return res.status(400).json({error:"Insufficient paper SOL balance"});
  const feeRate=0.0025, slippageRate=0.005, execPrice=token.priceSol*(1+slippageRate);
  const fee=amount*feeRate, qty=(amount-fee)/execPrice;
  const slippageCost=qty*(execPrice-token.priceSol);
  if(!Number.isFinite(qty) || qty<=0) return res.status(400).json({error:"Invalid calculated order quantity"});
  const id=Date.now()+Math.floor(Math.random()*10000);
  const pos={id,mint,symbol:token.symbol,qty,original_qty:qty,entry_price:execPrice,sol_invested:amount,entry_fee:fee,exit_qty:0,realized_pnl:0,status:"open",created_at:now()};
  cfg.balance=round(cfg.balance-amount);
  db.positions.push(pos);
  addLedger("paper_buy",-amount,{positionId:id,mint,qty,price:execPrice,fee,slippageRate,slippageCost:round(slippageCost)});
  saveDb();
  recordEvent("paper_trade_opened",{positionId:id,mint,amount,qty});
  createSnapshot();
  broadcast({type:"trade_executed",payload:{position:publicPosition(pos)},timestamp:now()});
  res.status(201).json({ok:true,mint,positionId:id,qty,execPrice,fee,slippage:slippageRate,position:publicPosition(pos),balance:cfg.balance});
  */
});
app.post("/partial-exit", async (req,res,next) => {
  try {
  const positionId = num(req.body?.positionId, -1);
  const pos = db.positions.find(p => p.id === positionId && p.status === "open");
  if (!pos) return res.status(404).json({error:"Open position not found"});
  const result = await executePaperExit(pos, req.body?.qty, "manual");
  if (!result.ok) return res.status(400).json({error:result.reason});
  res.json(result);
  } catch (error) { next(error); }
});
app.get("/risk/status", (_req,res) => {
  const risk = currentRiskState(), cfg = db.portfolio_config, initial = num(cfg.initial_balance);
  res.json({
    ...risk,
    totalExposurePct:initial > 0 ? round(risk.openExposure / initial * 100, 3) : 0,
    positionCount:risk.openPositions,
    maxAllocPct:round(num(cfg.max_alloc) * 100, 2),
    stopLossPct:round(num(cfg.stop_loss) * 100, 2),
    takeProfitPct:round(num(cfg.take_profit) * 100, 2),
    breached:!risk.canOpenTrade,
    breachedRules:risk.blockedReasons,
    storageWritable,
    durableStorageConfirmed,
  });
});
app.get("/paper-validation", (_req,res) => {
  res.json(buildPaperValidationReport({
    portfolio:db.portfolio_config,
    positions:db.positions,
    ledger:db.ledger,
    events:db.events,
  }));
});
app.post("/risk/kill-switch", (_req,res) => {
  const nextDb = structuredClone(db);
  nextDb.portfolio_config.trading_paused = true;
  nextDb.agents = nextDb.agents.map(agent => ({ ...agent, status:"idle", autoRun:false, currentTask:null, lastActivity:now() }));
  try {
    persistDbState(nextDb);
    db = nextDb;
  } catch (error) {
    return res.status(503).json({ error:"Could not persist the kill switch; verify storage before continuing." });
  }
  if (openBotAutoRunInterval) clearInterval(openBotAutoRunInterval);
  openBotAutoRunInterval = null;
  broadcast({ type:"hive_status", payload:{ status:"idle", reason:"Paper-trading kill switch" }, timestamp:now() });
  res.json({ ok:true, tradingPaused:true });
});
app.post("/risk/resume", (_req,res) => {
  if (!durableStorageConfirmed) {
    return res.status(503).json({ error:"Cannot resume: persistent storage is not confirmed." });
  }
  const nextDb = structuredClone(db);
  nextDb.portfolio_config.trading_paused = false;
  const state = evaluateRiskState({
    portfolio:nextDb.portfolio_config,
    positions:nextDb.positions,
    ledger:nextDb.ledger,
    tokens:freshTokens(),
    storageConfirmed:durableStorageConfirmed,
  });
  if (!state.canOpenTrade) {
    return res.status(409).json({ error:"Cannot resume while risk controls are blocking entries.", blockedReasons:state.blockedReasons });
  }
  try {
    persistDbState(nextDb);
    db = nextDb;
  } catch (error) {
    return res.status(503).json({ error:"Could not persist the resume state; paper entries remain paused." });
  }
  res.json({ ok:true, tradingPaused:false });
});
app.post("/risk-veto", (req,res) => { const mint=String(req.body?.mint||""); const decision={id:Date.now(),mint,agent:"Risk Manager",findings:String(req.body?.reason||"Manual risk veto"),confidence:100,recommendation:"REJECT",created_at:now()}; db.decisions.push(decision); saveDb(); res.json({vetoed:true,mint}); });

function currentRiskState() {
  return evaluateRiskState({
    portfolio:db.portfolio_config,
    positions:db.positions,
    ledger:db.ledger,
    tokens:db.tokens,
    storageConfirmed:durableStorageConfirmed
  });
}
app.post("/kill-switch", (_req,res) => {
  const nextDb = structuredClone(db);
  nextDb.portfolio_config.trading_paused = true;
  nextDb.agents = nextDb.agents.map(agent => ({ ...agent, status:"idle", autoRun:false, currentTask:null, lastActivity:now() }));
  try { persistDbState(nextDb); db = nextDb; }
  catch { return res.status(503).json({ error:"Could not persist the kill switch; verify storage before continuing." }); }
  if (openBotAutoRunInterval) clearInterval(openBotAutoRunInterval);
  openBotAutoRunInterval = null;
  broadcast({ type:"hive_status", payload:{ status:"idle", reason:"Paper-trading kill switch" }, timestamp:now() });
  res.json({ ok:true, risk:currentRiskState() });
});
app.post("/resume-paper-trading", (_req,res) => {
  if (!durableStorageConfirmed) return res.status(503).json({ error:"Cannot resume: persistent storage is not confirmed." });
  const nextDb = structuredClone(db);
  nextDb.portfolio_config.trading_paused = false;
  const risk = evaluateRiskState({ portfolio:nextDb.portfolio_config, positions:nextDb.positions, ledger:nextDb.ledger, tokens:freshTokens(), storageConfirmed:durableStorageConfirmed });
  if (!risk.canOpenTrade) return res.status(409).json({ ok:false, canOpenTrade:false, blockedReasons:risk.blockedReasons });
  try { persistDbState(nextDb); db = nextDb; }
  catch { return res.status(503).json({ error:"Could not persist the resume state; paper entries remain paused." }); }
  res.json({ ok:true, canOpenTrade:true, blockedReasons:[] });
});
app.get("/portfolio", (_req,res) => res.json({ config:db.portfolio_config, ...portfolioMark() }));
app.get("/positions", (_req,res) => res.json(db.positions.map(publicPosition)));
app.get("/trade-history", (_req,res) => res.json(db.positions.slice().reverse()));
app.get("/portfolio/reconciliation", (_req,res) => {
  const openCost=openPositions().reduce((s,p)=>s+num(p.sol_invested)*(num(p.qty)/(num(p.original_qty)||num(p.qty)||1)),0);
  const openValue=openPositions().reduce((s,p)=>s+num(p.qty)*num(findToken(p.mint)?.price,p.entry_price),0);
  const ledgerNet=db.ledger.reduce((s,e)=>s+num(e.amount),0);
  res.json({balance:db.portfolio_config.balance,ledger:db.ledger,openCost:round(openCost),openMarketValue:round(openValue),ledgerNet:round(ledgerNet),reconciled:Math.abs(db.portfolio_config.balance-(db.portfolio_config.initial_balance+ledgerNet))<1e-7});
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
  res.json(names.map(agent=>{const rows=db.decisions.filter(d=>d.agent===agent);return {agent,totalRecommendations:rows.length,buyRecommendations:rows.filter(d=>d.recommendation==="BUY").length,holdRecommendations:rows.filter(d=>d.recommendation==="HOLD").length,rejectRecommendations:rows.filter(d=>d.recommendation==="REJECT").length,successfulPredictions:0,failedPredictions:0,avgReturn:0,avgReturnAfterFees:0,accuracyByCondition:{},strategyPerformance:{}};}));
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
const HOST=process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");
function startForexAutonomyScheduler(){
if(process.env.FOREX_AUTONOMY_ENABLED!=="true")return()=>{};
let running=false,cursor=0;
const symbols=["EUR/USD","GBP/USD","USD/JPY","AUD/USD"];
const intervalMs=Math.max(60000,num(process.env.FOREX_AUTONOMY_INTERVAL_MS,900000));
const timer=setInterval(async()=>{
if(running||!forexAgentsEnabled||!forexPaperService.active||forexPaperService.getState().account.tradingPaused||process.env.FOREX_STRATEGY_APPROVED!=="true")return;
running=true;
try{const symbol=symbols[cursor%symbols.length];cursor=(cursor+1)%symbols.length;await startForexDecisionCycle(symbol);}
catch(error){if(error.status!==422)recordEvent("forex_autonomy_cycle_skipped",{reason:String(error.message||error).slice(0,500)});}
finally{running=false;}
},intervalMs);
timer.unref?.();return()=>clearInterval(timer);
}
const stopForexAutonomyScheduler = startForexAutonomyScheduler();
const server=app.listen(PORT,HOST,()=>{
  console.log(`SOLANA HIVE API listening on ${PORT}`);
  console.log("API authentication configured:",Boolean(process.env.API_SECRET && process.env.API_SECRET.length>=32));
});
// WebSocket server for real-time agent/frontend communication
const wss = new WebSocketServer({ server, path: "/ws" });
if (!IS_FOREX_MODE && process.env.ENABLE_SCHEDULED_SCAN === "1" && process.env.DISABLE_SCHEDULED_SCAN !== "1") {
  connectPumpPortal();
} else {
  console.log("PumpPortal discovery stream disabled in forex mode or by configuration.");
}

const wsClients = new Set();

wss.on("connection", (ws, req) => {
  // Authenticate via query param or header
  const url = new URL(req.url, `http://${req.headers.host}`);
  const token = url.searchParams.get("token") || req.headers["sec-websocket-protocol"];
  const secret = process.env.API_SECRET;
  
  if (!safeSecretEqual(token, secret)) {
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
if (!IS_FOREX_MODE && process.env.ENABLE_SCHEDULED_SCAN === "1" && process.env.DISABLE_SCHEDULED_SCAN !== "1") {
  console.log("Scheduled Solana scanner enabled for this backend instance.");
  setTimeout(scheduledScan,5000);
  setInterval(scheduledScan, 90000);
}
if (process.env.ENABLE_SCHEDULED_SCAN === "1" && process.env.DISABLE_SCHEDULED_SCAN !== "1") {
  let positionPriceRefreshing = false;
  setInterval(async () => {
    const open = openPositions();
    if (!open.length || positionPriceRefreshing) return;
    positionPriceRefreshing = true;
    try {
      const mints = [...new Set([...open.map(p => p.mint), WRAPPED_SOL_MINT])];
      const priceData = await fetchJupiter(`https://api.jup.ag/price/v3?ids=${mints.map(encodeURIComponent).join(",")}`);
      const prices = priceData?.data || priceData || {};
      const solUsd = num(prices?.[WRAPPED_SOL_MINT]?.usdPrice) || cachedSolUsd();
      if (!(solUsd > 0)) return;
      rememberSolUsd(solUsd);
      let updated = false;
      const updatedTokens = [];
      for (const mint of open.map(p => p.mint)) {
        const usd = num(prices?.[mint]?.usdPrice);
        if (!(usd > 0)) continue;
        const idx = db.tokens.findIndex(t => t.mint === mint);
        if (idx >= 0) {
          db.tokens[idx] = { ...db.tokens[idx], price: usd, priceSol: usd / solUsd, solUsd, updated_at: now() };
          updatedTokens.push(db.tokens[idx]);
          updated = true;
        }
      }
      if (updated) {
        saveDb();
        await evaluateRiskExits();
        broadcast({ type: "market_update", payload: { tokens: updatedTokens, scanner: { ...scannerStatus } }, timestamp: now() });
        broadcastPnLUpdate();
      }
    } catch (e) {
      // Non-fatal; scheduledScan remains authoritative fallback
    } finally {
      positionPriceRefreshing = false;
    }
  }, 8000);
}
export { db, broadcast };
