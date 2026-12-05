export const RISK_LIMITS = Object.freeze({
  maxRiskPerTradePct: 0.06,
  maxDailyLossPct: 0.20,
  maxWeeklyLossPct: 0.40,
  maxExposurePct: 0.90,
  maxPositions: 6,
  maxConsecutiveLosses: 3,
  cooldownMs: 60 * 60 * 1000,
});
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
function periodStart(timestamp, weekly = false) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  if (weekly) { const mondayOffset = (date.getDay() + 6) % 7; date.setDate(date.getDate() - mondayOffset); }
  return date.getTime();
}
function realizedSince(ledger, since) {
  return ledger.filter((entry) => entry.type === "paper_sell" && Date.parse(entry.created_at || "") >= since)
    .reduce((sum, entry) => sum + number(entry.reference?.realizedPnl), 0);
}
export function evaluateRiskState({ portfolio = {}, positions = [], ledger = [], tokens = [], storageConfirmed = false, now = Date.now() }) {
  const initialBalance = Math.max(0, number(portfolio.initial_balance, 1));
  const open = positions.filter((position) => position.status === "open" && number(position.qty) > 0);
  const openExposure = open.reduce((sum, position) => {
    const originalQty = number(position.original_qty, number(position.qty));
    return sum + number(position.sol_invested) * (number(position.qty) / Math.max(originalQty, 1e-12));
  }, 0);
  const dailyRealizedPnl = realizedSince(ledger, periodStart(now));
  const weeklyRealizedPnl = realizedSince(ledger, periodStart(now, true));
  const maxPriceAgeMs = 3 * 60 * 1000;
  const tokenByMint = new Map(tokens
    .filter((token) => {
      const updatedAt = Date.parse(token.updated_at || "");
      const price = Number(token.priceSol);
      return Number.isFinite(price) && price > 0
        && Number.isFinite(updatedAt)
        && updatedAt >= now - maxPriceAgeMs
        && updatedAt <= now + 30000;
    })
    .map((token) => [token.mint, token]));
  const unpricedOpenPositions = open.filter((position) => !tokenByMint.has(position.mint)).length;
  const openUnrealizedPnl = open.reduce((sum, position) => {
    const token = tokenByMint.get(position.mint);
    if (!token) return sum;
    const qty = number(position.qty);
    const originalQty = Math.max(number(position.original_qty, qty), 1e-12);
    const allocatedCost = number(position.sol_invested) * (qty / originalQty);
    return sum + number(token.priceSol) * qty - allocatedCost;
  }, 0);
  const dailyNetPnl = dailyRealizedPnl + openUnrealizedPnl;
  const weeklyNetPnl = weeklyRealizedPnl + openUnrealizedPnl;
  const closed = positions.filter((position) => position.status === "closed")
    .sort((a, b) => Date.parse(b.closed_at || b.updated_at || "") - Date.parse(a.closed_at || a.updated_at || ""));
  let consecutiveLosses = 0;
  for (const position of closed) { if (number(position.realized_pnl) >= 0) break; consecutiveLosses += 1; }
  const latestClose = closed[0] ? Date.parse(closed[0].closed_at || closed[0].updated_at || "") : NaN;
  const cooldownUntil = consecutiveLosses >= RISK_LIMITS.maxConsecutiveLosses && Number.isFinite(latestClose)
    ? latestClose + RISK_LIMITS.cooldownMs : null;
  const cooldownActive = cooldownUntil !== null && now < cooldownUntil;
  const dailyLimitHit = dailyNetPnl <= -(initialBalance * RISK_LIMITS.maxDailyLossPct);
  const weeklyLimitHit = weeklyNetPnl <= -(initialBalance * RISK_LIMITS.maxWeeklyLossPct);
  const maxPositions = Math.min(RISK_LIMITS.maxPositions, Math.max(1, Math.floor(number(portfolio.max_positions, 5))));
  const positionLimitHit = open.length >= maxPositions;
  const exposureLimitHit = openExposure >= initialBalance * RISK_LIMITS.maxExposurePct - 1e-10;
  const blockedReasons = [];
  if (!storageConfirmed) blockedReasons.push("Persistent storage is not confirmed");
  if (portfolio.trading_paused === true) blockedReasons.push("Trading paused by kill switch");
  if (dailyLimitHit) blockedReasons.push("Daily loss limit reached");
  if (weeklyLimitHit) blockedReasons.push("Weekly loss limit reached");
  if (cooldownActive) blockedReasons.push("Trading cooldown active after consecutive losses");
  if (positionLimitHit) blockedReasons.push("Maximum open positions reached");
  if (exposureLimitHit) blockedReasons.push("Maximum portfolio exposure reached");
  if (unpricedOpenPositions) blockedReasons.push("One or more open positions have no fresh market price");
  return {
    canOpenTrade: blockedReasons.length === 0, blockedReasons,
    tradingPaused:portfolio.trading_paused === true,
    storageConfirmed,
    dailyRealizedPnl, weeklyRealizedPnl, openUnrealizedPnl, dailyNetPnl, weeklyNetPnl,
    dailyLossLimitSol:initialBalance * RISK_LIMITS.maxDailyLossPct,
    weeklyLossLimitSol:initialBalance * RISK_LIMITS.maxWeeklyLossPct,
    dailyLimitHit, weeklyLimitHit, consecutiveLosses, cooldownActive,
    cooldownUntil:cooldownUntil ? new Date(cooldownUntil).toISOString() : null,
    openPositions:open.length, maxPositions, openExposure,
    maxExposure:initialBalance * RISK_LIMITS.maxExposurePct,
    unpricedOpenPositions, maxRiskPerTrade:initialBalance * RISK_LIMITS.maxRiskPerTradePct,
    limits:RISK_LIMITS,
  };
}
export function sizePaperTrade({ requested, portfolio = {}, positions = [], ledger = [], tokens = [], storageConfirmed = false, now = Date.now() }) {
  const state = evaluateRiskState({ portfolio, positions, ledger, tokens, storageConfirmed, now });
  const initialBalance = Math.max(0, number(portfolio.initial_balance, 1));
  const balance = Math.max(0, number(portfolio.balance));
  const stopLossPct = Math.max(0.01, Math.min(0.95, number(portfolio.stop_loss, 0.15)));
  // Conservative reserve: up to 5.5% adverse quote/mark deviation plus a 0.25% fee buffer per side; network fees are not modeled.
  const effectiveLossPct = stopLossPct + 0.115;
  const riskSizedAmount = state.maxRiskPerTrade / effectiveLossPct;
  const exposureRemaining = Math.max(0, state.maxExposure - state.openExposure);
  const configuredAllocation = initialBalance * Math.min(0.25, Math.max(0, number(portfolio.max_alloc, 0.25)));
  const maxAmount = Math.max(0, Math.min(balance, riskSizedAmount, exposureRemaining, configuredAllocation));
  const amount = Math.max(0, Math.min(number(requested, maxAmount), maxAmount));
  return { ...state, stopLossPct, effectiveLossPct, riskSizedAmount, maxAmount, amount,
    estimatedRiskSol:amount * effectiveLossPct, canOpenTrade:state.canOpenTrade && amount > 0 };
}
