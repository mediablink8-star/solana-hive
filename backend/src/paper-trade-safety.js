import { sizePaperTrade } from "./risk.js";
import { estimatePaperFill } from "./execution.js";

const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const MAX_TRADE_PRICE_AGE_MS = 3 * 60 * 1000;

function getFreshMarketToken(mint, tokens, now) {
  const token = tokens.find(item => item.mint === mint);
  const updatedAt = Date.parse(token?.updated_at || "");
  if (!token || !Number.isFinite(updatedAt) || updatedAt < now - MAX_TRADE_PRICE_AGE_MS || updatedAt > now + 30000) return null;
  if (!(number(token.priceSol) > 0) || !(number(token.liquidity) > 0) || !(number(token.solUsd) > 0)) return null;
  return token;
}

export function preparePaperTrade({ token, source, portfolio = {}, positions = [], ledger = [], tokens = [], storageConfirmed = false, executionFill = null, securityGate = null, now = Date.now(), id = Date.now() }) {
  const reject = (reason, risk = null) => ({ ok:false, reason, risk });
  if (source !== "openbot-all-agent-consensus") return reject("Only a completed, validated OpenBot consensus cycle may open a paper position");
  if (!storageConfirmed) return reject("Persistent storage is not confirmed; paper entries are disabled");
  if (!token?.mint) return reject("Candidate token is missing its mint address");
  const marketToken = getFreshMarketToken(token.mint, tokens, now);
  if (!marketToken) return reject("Candidate is missing fresh SOL price, USD liquidity, or SOL/USD reference data");
  const open = positions.filter(position => position.status === "open" && number(position.qty) > 0);
  if (open.some(position => position.mint === token.mint)) return reject("An open paper position already exists for this token");
  const requested = Math.min(Math.max(0, number(portfolio.balance)), Math.max(0, number(portfolio.max_trade_sol, 0.5)));
  const sizing = sizePaperTrade({ requested, portfolio, positions, ledger, tokens, storageConfirmed, now });
  if (!sizing.canOpenTrade) return reject(sizing.blockedReasons.join("; ") || "Risk sizing returned no permitted order size", sizing);
  const amount = sizing.amount;
  const fill = executionFill || estimatePaperFill({ side:"buy", amountSol:amount, marketPriceSol:number(marketToken.priceSol), liquidityUsd:number(marketToken.liquidity), solUsd:number(marketToken.solUsd) });
  if (!fill?.accepted || fill.side !== "buy" || Math.abs(number(fill.grossSol, NaN) - amount) > 1e-9 || !(number(fill.quantity) > 0) || !(number(fill.executionPriceSol) > 0)) return reject(fill?.reason || "Paper entry quote does not match the approved order size", { ...sizing, execution:fill });
  if (fill.model === "jupiter_swap_v2_quote") {
    const securityCheckedAt = Date.parse(securityGate?.checkedAt || "");
    if (securityGate?.ok !== true || !Number.isFinite(securityCheckedAt) || securityCheckedAt > now + 30000 || now - securityCheckedAt > 2 * 60 * 1000) return reject("RugCheck security gate was not passed or became stale before this Jupiter paper entry");
  }
  if (fill.model === "jupiter_swap_v2_quote") {
    const adverseDeviation = number(fill.executionPriceSol) / number(marketToken.priceSol) - 1;
    if (!Number.isFinite(adverseDeviation) || adverseDeviation > 0.055) return reject("Jupiter entry quote deviates more than 5.5% from the fresh market reference", { ...sizing, execution:fill, adverseDeviation });
  }
  const newBalance = number(portfolio.balance) - amount;
  const position = {
    id, mint:marketToken.mint, symbol:marketToken.symbol || token.symbol || "UNKNOWN",
    qty:fill.quantity, original_qty:fill.quantity, entry_price:fill.executionPriceSol, sol_invested:amount,
    entry_fee:fill.feeSol, entry_execution:fill, entry_security:securityGate || null, exit_qty:0, realized_pnl:0, status:"open", created_at:new Date(now).toISOString(),
  };
  const ledgerEntry = {
    id:id + 1, type:"paper_buy", amount:-amount, balance:Number(newBalance.toFixed(9)),
    reference:{ positionId:id, mint:marketToken.mint, qty:fill.quantity, price:fill.executionPriceSol, fee:fill.feeSol, feeAccounting:fill.feeAccounting || "explicit_execution_fee",
      slippageRate:fill.totalSlippageRate, priceImpactRate:fill.priceImpactRate,
      slippageCost:Number((fill.quantity * (fill.executionPriceSol - number(marketToken.priceSol))).toFixed(9)),
      executionModel:fill.model, quoteSource:fill.quoteSource || null, quotedAt:fill.quotedAt || null, quoteId:fill.quoteId || null, quoteInputAtomic:fill.quoteInputAtomic || null, quoteOutputAtomic:fill.quoteOutputAtomic || null, simulatedOutputAtomic:fill.simulatedOutputAtomic || null, simulatedSlippageBps:fill.simulatedSlippageBps ?? null, router:fill.router || null, priceImpact:fill.priceImpact ?? null, feeAccounting:fill.feeAccounting || "explicit_execution_fee", securityCheckedAt:securityGate?.checkedAt || null, securityEvidence:securityGate?.evidence || null, source },
    created_at:new Date(now).toISOString(),
  };
  const expectedPortfolio = Object.fromEntries(["balance","initial_balance","max_positions","max_alloc","max_trade_sol","stop_loss","trading_paused"].map(key => [key, portfolio[key] ?? null]));
  const expectedOpenPositions = open.map(item => ({ id:item.id, mint:item.mint, qty:number(item.qty), sol_invested:number(item.sol_invested) }));
  const expectedOpenMarks = open.map(item => { const mark = tokens.find(candidate => candidate.mint === item.mint); return { mint:item.mint, priceSol:number(mark?.priceSol, NaN), updated_at:mark?.updated_at || null }; });
  return { ok:true, amount, expectedBalance:number(portfolio.balance), expectedPortfolio, expectedOpenPositions, expectedOpenMarks, storageConfirmed, newBalance:Number(newBalance.toFixed(9)), position, ledgerEntry, risk:{ ...sizing, execution:fill } };
}

export function preparePaperExit({ position, requestedQty, source = "manual", tokens = [], executionFill = null, positionUpdates = {}, now = Date.now() }) {
  const reject = reason => ({ ok:false, reason });
  if (!position || position.status !== "open") return reject("Open position no longer exists");
  const qty = number(requestedQty, -1), currentQty = number(position.qty);
  if (!(qty > 0) || qty > currentQty + 1e-12) return reject("Exit quantity is invalid");
  const marketToken = getFreshMarketToken(position.mint, tokens, now);
  if (!marketToken) return reject("Exit blocked: no fresh SOL price, USD liquidity, or SOL/USD reference is available");
  const fill = executionFill || estimatePaperFill({ side:"sell", quantity:qty, marketPriceSol:number(marketToken.priceSol), liquidityUsd:number(marketToken.liquidity), solUsd:number(marketToken.solUsd) });
  if (!fill?.accepted || fill.side !== "sell" || Math.abs(number(fill.quantity, NaN) - qty) > 1e-9 || !(number(fill.netProceedsSol) > 0) || !(number(fill.executionPriceSol) > 0)) return reject(fill?.reason || "Paper exit quote does not match the requested token quantity");
  if (fill.model === "jupiter_swap_v2_quote") {
    const adverseDeviation = 1 - number(fill.executionPriceSol) / number(marketToken.priceSol);
    if (!Number.isFinite(adverseDeviation) || adverseDeviation > 0.055) return reject("Jupiter exit quote deviates more than 5.5% below the fresh market reference");
  }
  if (!positionUpdates || typeof positionUpdates !== "object" || Array.isArray(positionUpdates)
    || Object.keys(positionUpdates).some(key => !["exit_reason","tp1_hit","peak_price"].includes(key))
    || (Object.hasOwn(positionUpdates,"tp1_hit") && typeof positionUpdates.tp1_hit !== "boolean")
    || (Object.hasOwn(positionUpdates,"peak_price") && !(number(positionUpdates.peak_price) > 0))
    || (Object.hasOwn(positionUpdates,"exit_reason") && (typeof positionUpdates.exit_reason !== "string" || !["stop_loss","take_profit","trailing_stop","breakeven_stop"].includes(positionUpdates.exit_reason)))) return reject("Paper exit metadata update is invalid");
  const proceeds = fill.netProceedsSol;
  const originalQty = Math.max(number(position.original_qty, currentQty), 1e-12);
  const allocatedEntry = number(position.sol_invested) * (qty / originalQty);
  const realizedPnl = proceeds - allocatedEntry;
  const nextPosition = {
    ...position, ...positionUpdates, qty:Number(Math.max(0, currentQty - qty).toFixed(9)), exit_qty:Number((number(position.exit_qty) + qty).toFixed(9)),
    realized_pnl:Number((number(position.realized_pnl) + realizedPnl).toFixed(9)), exit_price:fill.executionPriceSol,
    exit_fee:fill.feeSol === null ? (position.exit_fee ?? null) : Number((number(position.exit_fee) + fill.feeSol).toFixed(9)), last_exit_execution:fill, updated_at:new Date(now).toISOString(),
  };
  if (nextPosition.qty <= 1e-12) { nextPosition.qty = 0; nextPosition.status = "closed"; nextPosition.closed_at = new Date(now).toISOString(); }
  const ledgerEntry = {
    id:crypto.randomUUID(), type:"paper_sell", amount:Number(proceeds.toFixed(9)),
    reference:{ positionId:position.id, mint:position.mint, qty, price:fill.executionPriceSol, fee:fill.feeSol, feeAccounting:fill.feeAccounting || "explicit_execution_fee",
      realizedPnl:Number(realizedPnl.toFixed(9)), slippageCost:Number((qty * (number(marketToken.priceSol) - fill.executionPriceSol)).toFixed(9)),
      priceImpactRate:fill.priceImpactRate, executionModel:fill.model, quoteSource:fill.quoteSource || null, quotedAt:fill.quotedAt || null, quoteId:fill.quoteId || null, quoteInputAtomic:fill.quoteInputAtomic || null, quoteOutputAtomic:fill.quoteOutputAtomic || null, simulatedOutputAtomic:fill.simulatedOutputAtomic || null, simulatedSlippageBps:fill.simulatedSlippageBps ?? null, router:fill.router || null, priceImpact:fill.priceImpact ?? null, feeAccounting:fill.feeAccounting || "explicit_execution_fee", source },
    created_at:new Date(now).toISOString(),
  };
  return { ok:true, expectedPosition:{ id:position.id, mint:position.mint, status:position.status, qty:currentQty, sol_invested:number(position.sol_invested), original_qty:number(position.original_qty, currentQty), entry_price:number(position.entry_price), entry_fee:position.entry_fee ?? null, exit_fee:position.exit_fee ?? null, exit_qty:number(position.exit_qty), realized_pnl:number(position.realized_pnl), tp1_hit:Boolean(position.tp1_hit), exit_reason:position.exit_reason ?? null, peak_price:number(position.peak_price), updated_at:position.updated_at ?? null }, position:nextPosition, proceeds:Number(proceeds.toFixed(9)), realizedPnl:Number(realizedPnl.toFixed(9)), fill, ledgerEntry,
    event:{ id:crypto.randomUUID(), type:nextPosition.status === "closed" ? "paper_position_closed" : "paper_position_reduced",
      payload:{ positionId:position.id, mint:position.mint, qty, proceeds, realizedPnl, source }, created_at:new Date(now).toISOString() } };
}

export function commitPaperTradePlan({ currentState, plan, persist, eventId, createdAt, now = Date.now() }) {
  if (!plan?.ok) throw new Error("Cannot commit a rejected paper-trade plan");
  if (typeof persist !== "function") throw new TypeError("A persistence function is required");
  if (plan.storageConfirmed !== true) throw new Error("Persistent storage confirmation is missing from the paper entry plan");
  if (currentState?.portfolio_config?.trading_paused === true) throw new Error("Paper trading was paused before entry could be committed");
  const expectedConfig = plan.expectedPortfolio || {};
  for (const key of ["initial_balance","max_positions","max_alloc","max_trade_sol","stop_loss","trading_paused"]) {
    if ((currentState?.portfolio_config?.[key] ?? null) !== (expectedConfig[key] ?? null)) throw new Error(`Portfolio risk configuration changed before entry could be committed (${key})`);
  }
  const currentOpen = (currentState?.positions || []).filter(item => item.status === "open" && number(item.qty) > 0)
    .map(item => ({ id:item.id, mint:item.mint, qty:number(item.qty), sol_invested:number(item.sol_invested) }));
  if (JSON.stringify(currentOpen) !== JSON.stringify(plan.expectedOpenPositions || [])) throw new Error("Open portfolio positions changed before entry could be committed");
  const currentBalance = number(currentState?.portfolio_config?.balance, NaN);
  if (!Number.isFinite(currentBalance) || Math.abs(currentBalance - number(plan.expectedBalance, NaN)) > 1e-9) throw new Error("Portfolio balance changed before entry could be committed");
  if (plan.ledgerEntry?.reference?.executionModel === "jupiter_swap_v2_quote") {
    const securityCheckedAt = Date.parse(plan.position?.entry_security?.checkedAt || "");
    if (plan.position?.entry_security?.ok !== true || !Number.isFinite(securityCheckedAt) || securityCheckedAt > now + 30000 || now - securityCheckedAt > 2 * 60 * 1000) throw new Error("RugCheck security gate was not passed or became stale before paper entry commit");
  }
  if (!plan.position?.mint || !(number(plan.position.qty) > 0) || !(number(plan.amount) > 0)
    || Math.abs(number(plan.position.sol_invested) - number(plan.amount)) > 1e-9
    || Math.abs(number(plan.ledgerEntry?.amount) + number(plan.amount)) > 1e-9
    || Math.abs(number(plan.newBalance) - (currentBalance - number(plan.amount))) > 1e-9
    || Math.abs(number(plan.ledgerEntry?.balance) - number(plan.newBalance)) > 1e-9
    || plan.ledgerEntry?.reference?.positionId !== plan.position.id
    || typeof eventId !== "string" || !eventId || typeof createdAt !== "string" || !createdAt) throw new Error("Paper entry plan is invalid or internally inconsistent");
  if (currentState.positions.some(item => item.mint === plan.position.mint && item.status === "open" && number(item.qty) > 0)) throw new Error("An open paper position already exists for this token");
  const currentTokens = Array.isArray(currentState.tokens) ? currentState.tokens : (plan.expectedOpenMarks || []);
  const revalidatedRisk = sizePaperTrade({ requested:plan.amount, portfolio:currentState.portfolio_config, positions:currentState.positions,
    ledger:currentState.ledger, tokens:currentTokens, storageConfirmed:plan.storageConfirmed, now });
  if (!revalidatedRisk.canOpenTrade || revalidatedRisk.amount + 1e-9 < plan.amount) throw new Error("Risk controls changed while the Jupiter quote was pending; entry was rejected");
  if (currentState.positions.some(item => item.id === plan.position.id)) throw new Error("Paper position ID already exists");
  if (currentState.ledger.some(item => item.id === plan.ledgerEntry.id)) throw new Error("Paper ledger entry ID already exists");
  if ((currentState.events || []).some(item => item.id === eventId)) throw new Error("Paper entry event ID already exists");
  const nextState = structuredClone(currentState);
  nextState.portfolio_config.balance = plan.newBalance;
  nextState.positions.push(plan.position);
  nextState.ledger.push(plan.ledgerEntry);
  nextState.events.push({ id:eventId, type:"paper_trade_opened", payload:{ positionId:plan.position.id, mint:plan.position.mint,
    amount:plan.amount, qty:plan.position.qty, source:plan.ledgerEntry.reference.source,
    executionModel:plan.ledgerEntry.reference.executionModel, securityCheckedAt:plan.ledgerEntry.reference.securityCheckedAt, securityEvidence:plan.ledgerEntry.reference.securityEvidence }, created_at:createdAt });
  if (nextState.events.length > 2000) nextState.events = nextState.events.slice(-2000);
  persist(nextState);
  return nextState;
}

export function commitPaperExitPlan({ currentState, plan, persist }) {
  if (!plan?.ok) throw new Error("Cannot commit a rejected paper-exit plan");
  if (typeof persist !== "function") throw new TypeError("A persistence function is required");
  if (!(number(plan.proceeds) > 0) || !(number(plan.ledgerEntry?.reference?.qty) > 0) || !plan.event?.id) throw new Error("Paper exit plan is incomplete");
  const nextState = structuredClone(currentState);
  const index = nextState.positions.findIndex(item => item.id === plan.position.id && item.status === "open");
  if (index < 0) throw new Error("Open position changed before exit could be committed");
  const currentPosition = nextState.positions[index];
  const expected = plan.expectedPosition;
  if (!expected || plan.position.id !== expected.id || plan.position.mint !== expected.mint
    || currentPosition.mint !== expected.mint || currentPosition.status !== expected.status
    || Math.abs(number(currentPosition.qty) - expected.qty) > 1e-9
    || Math.abs(number(currentPosition.sol_invested) - expected.sol_invested) > 1e-9
    || Math.abs(number(currentPosition.original_qty, number(currentPosition.qty)) - expected.original_qty) > 1e-9
    || Math.abs(number(currentPosition.exit_qty) - expected.exit_qty) > 1e-9
    || Math.abs(number(currentPosition.realized_pnl) - expected.realized_pnl) > 1e-9
    || Math.abs(number(currentPosition.entry_price) - expected.entry_price) > 1e-9
    || (currentPosition.entry_fee ?? null) !== expected.entry_fee || (currentPosition.exit_fee ?? null) !== expected.exit_fee
    || Boolean(currentPosition.tp1_hit) !== expected.tp1_hit || (currentPosition.exit_reason ?? null) !== expected.exit_reason
    || Math.abs(number(currentPosition.peak_price) - expected.peak_price) > 1e-9
    || (currentPosition.updated_at ?? null) !== expected.updated_at) {
    throw new Error("Open position changed before exit could be committed");
  }
  const originalQty = number(currentPosition.qty, NaN);
  const exitedQty = number(plan.ledgerEntry?.reference?.qty, NaN);
  const remainingQty = number(plan.position?.qty, NaN);
  const previousExitQty = number(currentPosition.exit_qty);
  const nextExitQty = number(plan.position?.exit_qty, NaN);
  const previousRealized = number(currentPosition.realized_pnl);
  const nextRealized = number(plan.position?.realized_pnl, NaN);
  const balanceBefore = number(nextState.portfolio_config?.balance, NaN);
  const balanceAfter = Number((balanceBefore + number(plan.proceeds, NaN)).toFixed(9));
  const tolerance = 1e-8;
  if (plan.ledgerEntry?.type !== "paper_sell" || !Number.isFinite(originalQty) || !(originalQty > 0)
    || !Number.isFinite(exitedQty) || !(exitedQty > 0) || exitedQty > originalQty + tolerance
    || !Number.isFinite(remainingQty) || remainingQty < 0 || Math.abs(originalQty - remainingQty - exitedQty) > tolerance
    || Math.abs(nextExitQty - previousExitQty - exitedQty) > tolerance
    || !Number.isFinite(nextRealized) || Math.abs(nextRealized - previousRealized - number(plan.realizedPnl, NaN)) > tolerance
    || Math.abs(number(plan.ledgerEntry.reference.realizedPnl, NaN) - number(plan.realizedPnl, NaN)) > tolerance
    || Math.abs(number(plan.ledgerEntry.amount, NaN) - number(plan.proceeds, NaN)) > 1e-9
    || plan.ledgerEntry.reference.positionId !== plan.position.id || plan.ledgerEntry.reference.mint !== plan.position.mint
    || Math.abs(number(plan.position.sol_invested, NaN) - number(currentPosition.sol_invested, NaN)) > tolerance
    || !Number.isFinite(balanceBefore) || balanceBefore < 0 || !Number.isFinite(balanceAfter) || balanceAfter < 0
    || (remainingQty <= 1e-12 ? plan.position.status !== "closed" : plan.position.status !== "open")
    || !plan.fill?.accepted || plan.fill.side !== "sell"
    || plan.event.type !== (plan.position.status === "closed" ? "paper_position_closed" : "paper_position_reduced")
    || plan.event.payload?.positionId !== plan.position.id || plan.event.payload?.mint !== plan.position.mint
    || Math.abs(number(plan.event.payload?.qty, NaN) - exitedQty) > tolerance
    || Math.abs(number(plan.event.payload?.proceeds, NaN) - number(plan.proceeds, NaN)) > 1e-9) {
    throw new Error("Exit plan quantity, accounting, event or balance is inconsistent");
  }
  if (nextState.ledger.some(item => item.id === plan.ledgerEntry.id)) throw new Error("Paper exit ledger entry ID already exists");
  if (nextState.events.some(item => item.id === plan.event.id)) throw new Error("Paper exit event ID already exists");
  nextState.positions[index] = plan.position;
  nextState.portfolio_config.balance = balanceAfter;
  nextState.ledger.push({ ...plan.ledgerEntry, balance:balanceAfter });
  nextState.events.push(plan.event);
  if (nextState.events.length > 2000) nextState.events = nextState.events.slice(-2000);
  persist(nextState);
  return nextState;
}
