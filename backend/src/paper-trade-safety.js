import { sizePaperTrade } from "./risk.js";

const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export function preparePaperTrade({
  token,
  source,
  portfolio = {},
  positions = [],
  ledger = [],
  tokens = [],
  storageConfirmed = false,
  now = Date.now(),
  id = Date.now(),
}) {
  const reject = (reason, risk = null) => ({ ok:false, reason, risk });

  if (source !== "openbot-all-agent-consensus") {
    return reject("Only a completed, validated OpenBot consensus cycle may open a paper position");
  }
  if (!storageConfirmed) return reject("Persistent storage is not confirmed; paper entries are disabled");
  if (!token?.mint) return reject("Candidate token is missing its mint address");

  const marketToken = tokens.find((item) => item.mint === token.mint);
  const updatedAt = Date.parse(marketToken?.updated_at || "");
  const priceSol = number(marketToken?.priceSol);
  const liquidity = number(marketToken?.liquidity);
  const solUsd = number(marketToken?.solUsd);
  if (!(priceSol > 0) || !(liquidity > 0) || !(solUsd > 0)
    || !Number.isFinite(updatedAt) || updatedAt < now - 3 * 60 * 1000 || updatedAt > now + 30000) {
    return reject("Candidate is missing fresh SOL price, USD price reference, or liquidity data");
  }

  const open = positions.filter((position) => position.status === "open" && number(position.qty) > 0);
  if (open.some((position) => position.mint === token.mint)) {
    return reject("An open paper position already exists for this token");
  }

  const requested = Math.min(
    Math.max(0, number(portfolio.balance)),
    Math.max(0, number(portfolio.max_trade_sol, 0.5)),
  );
  const sizing = sizePaperTrade({
    requested,
    portfolio,
    positions,
    ledger,
    tokens,
    storageConfirmed,
    now,
  });
  if (!sizing.canOpenTrade) {
    return reject(sizing.blockedReasons.join("; ") || "Risk sizing returned no permitted order size", sizing);
  }

  const amount = sizing.amount;
  const slippageRate = 0.005;
  const feeRate = 0.0025;
  const executionPrice = priceSol * (1 + slippageRate);
  const fee = amount * feeRate;
  const quantity = (amount - fee) / executionPrice;
  if (!(amount > 0) || !Number.isFinite(quantity) || quantity <= 0) {
    return reject("Calculated paper order quantity is invalid", sizing);
  }

  const newBalance = number(portfolio.balance) - amount;
  const position = {
    id,
    mint:marketToken.mint,
    symbol:marketToken.symbol || token.symbol || "UNKNOWN",
    qty:quantity,
    original_qty:quantity,
    entry_price:executionPrice,
    sol_invested:amount,
    entry_fee:fee,
    exit_qty:0,
    realized_pnl:0,
    status:"open",
    created_at:new Date(now).toISOString(),
  };
  const ledgerEntry = {
    id:id + 1,
    type:"paper_buy",
    amount:-amount,
    balance:Number(newBalance.toFixed(9)),
    reference:{
      positionId:id,
      mint:marketToken.mint,
      qty:quantity,
      price:executionPrice,
      fee,
      slippageRate,
      slippageCost:Number((quantity * (executionPrice - priceSol)).toFixed(9)),
      source,
    },
    created_at:new Date(now).toISOString(),
  };

  return {
    ok:true,
    amount,
    newBalance:Number(newBalance.toFixed(9)),
    position,
    ledgerEntry,
    risk:sizing,
  };
}


export function commitPaperTradePlan({ currentState, plan, persist, eventId, createdAt }) {
  if (!plan?.ok) throw new Error("Cannot commit a rejected paper-trade plan");
  if (typeof persist !== "function") throw new TypeError("A persistence function is required");

  const nextState = structuredClone(currentState);
  nextState.portfolio_config.balance = plan.newBalance;
  nextState.positions.push(plan.position);
  nextState.ledger.push(plan.ledgerEntry);
  nextState.events.push({
    id:eventId,
    type:"paper_trade_opened",
    payload:{
      positionId:plan.position.id,
      mint:plan.position.mint,
      amount:plan.amount,
      qty:plan.position.qty,
      source:plan.ledgerEntry.reference.source,
    },
    created_at:createdAt,
  });
  if (nextState.events.length > 2000) nextState.events = nextState.events.slice(-2000);

  // The caller replaces its live state only after this synchronous persistence
  // callback succeeds. If it throws, currentState remains untouched.
  persist(nextState);
  return nextState;
}
