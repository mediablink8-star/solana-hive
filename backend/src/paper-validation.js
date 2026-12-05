const DAY_MS = 24 * 60 * 60 * 1000;
const QUOTE_MODEL = "jupiter_swap_v2_quote";

function numeric(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function eventReason(event) {
  const payload = event?.payload || {};
  return String(payload.reason || payload.message || payload.risk?.reason || payload.error || "");
}

export function buildPaperValidationReport({
  portfolio = {}, positions = [], ledger = [], events = [], now = Date.now(),
  minimumQuoteFills = 30, minimumObservationDays = 7,
} = {}) {
  const buys = ledger.filter(entry => entry.type === "paper_buy");
  const sells = ledger.filter(entry => entry.type === "paper_sell");
  const quoteBuys = buys.filter(entry => entry.reference?.executionModel === QUOTE_MODEL);
  const quoteSells = sells.filter(entry => entry.reference?.executionModel === QUOTE_MODEL);
  const quoteFills = [...quoteBuys, ...quoteSells];
  const legacyFills = [...buys, ...sells].filter(entry => entry.reference?.executionModel !== QUOTE_MODEL);
  const firstQuoteAt = quoteFills.map(entry => Date.parse(entry.created_at || "")).filter(Number.isFinite).sort((a,b)=>a-b)[0] ?? null;
  const observationDays = firstQuoteAt === null ? 0 : Math.max(0, Math.floor((now - firstQuoteAt) / DAY_MS));

  const failures = [];
  const positionIds = new Set(positions.map(position => String(position.id)));
  for (const position of positions) {
    const id = String(position.id);
    const positionBuys = buys.filter(entry => String(entry.reference?.positionId) === id);
    const positionSells = sells.filter(entry => String(entry.reference?.positionId) === id);
    const qty = numeric(position.qty);
    const exitQty = numeric(position.exit_qty);
    const originalQty = numeric(position.original_qty, qty + exitQty);
    const invested = numeric(position.sol_invested);
    const realized = numeric(position.realized_pnl);
    const entryAmount = -positionBuys.reduce((sum, entry) => sum + numeric(entry.amount), 0);
    const ledgerExitQty = positionSells.reduce((sum, entry) => sum + numeric(entry.reference?.qty), 0);
    const ledgerRealized = positionSells.reduce((sum, entry) => sum + numeric(entry.reference?.realizedPnl), 0);

    if (positionBuys.length !== 1) failures.push({ positionId:position.id, code:"entry_ledger_count", detail:`Expected one paper_buy ledger row; found ${positionBuys.length}` });
    if (positionBuys.length && Math.abs(entryAmount - invested) > 1e-8) failures.push({ positionId:position.id, code:"entry_cost_mismatch", detail:"Position invested amount does not reconcile to its buy ledger row" });
    if (Math.abs(originalQty - qty - exitQty) > 1e-8) failures.push({ positionId:position.id, code:"quantity_mismatch", detail:"Original quantity does not equal remaining quantity plus exited quantity" });
    if (Math.abs(ledgerExitQty - exitQty) > 1e-8) failures.push({ positionId:position.id, code:"exit_quantity_mismatch", detail:"Exit ledger quantities do not reconcile to the position" });
    if (Math.abs(ledgerRealized - realized) > 1e-8) failures.push({ positionId:position.id, code:"realized_pnl_mismatch", detail:"Exit ledger realized P&L does not reconcile to the position" });
    if (position.status === "closed" && qty > 1e-8) failures.push({ positionId:position.id, code:"closed_position_has_quantity", detail:"Closed position retains a non-zero quantity" });
    if (position.status === "open" && !(qty > 0)) failures.push({ positionId:position.id, code:"open_position_empty", detail:"Open position has no remaining quantity" });
  }
  for (const entry of [...buys, ...sells]) {
    const positionId = entry.reference?.positionId;
    if (positionId !== null && positionId !== undefined && !positionIds.has(String(positionId))) {
      failures.push({ positionId, ledgerId:entry.id, code:"orphan_ledger_entry", detail:"Paper ledger row references a missing position" });
    }
  }

  const blockedEvents = events.filter(event => event.type === "paper_trade_blocked" || event.type === "paper_exit_blocked");
  const reasons = blockedEvents.map(eventReason).filter(Boolean);
  const consensusSecurityVetoes = events.filter(event => event.type === "openbot_decision_cycle_completed" && event.payload?.securityGate?.ok === false).length;
  const countReason = pattern => reasons.filter(reason => pattern.test(reason)).length;
  const slippageValues = quoteFills.filter(entry => entry.reference?.simulatedSlippageBps !== null && entry.reference?.simulatedSlippageBps !== undefined)
    .map(entry => numeric(entry.reference.simulatedSlippageBps, NaN)).filter(Number.isFinite);
  const slippageCostSol = [...buys, ...sells].reduce((sum, entry) => sum + numeric(entry.reference?.slippageCost), 0);
  const explicitFeeRows = [...buys, ...sells].filter(entry => entry.reference?.fee !== null && entry.reference?.fee !== undefined).length;
  const integrity = { ok:failures.length === 0, failureCount:failures.length, failures };

  let validationStatus = "awaiting_observation";
  if (!integrity.ok) validationStatus = "blocked_integrity";
  else if (quoteFills.length >= minimumQuoteFills && observationDays >= minimumObservationDays) validationStatus = "review_ready";

  return {
    generatedAt:new Date(now).toISOString(),
    mode:"paper_only",
    liveTradingEnabled:false,
    validationStatus,
    validationProgress:{
      quoteFills:quoteFills.length, minimumQuoteFills,
      observationDays, minimumObservationDays,
      firstQuoteAt:firstQuoteAt === null ? null : new Date(firstQuoteAt).toISOString(),
    },
    execution:{
      paperEntries:buys.length, paperExits:sells.length,
      quoteBasedEntries:quoteBuys.length, quoteBasedExits:quoteSells.length,
      legacyEstimateFills:legacyFills.length,
      averageSimulatedSlippageBps:slippageValues.length ? Number((slippageValues.reduce((sum,value)=>sum+value,0)/slippageValues.length).toFixed(2)) : null,
      slippageCostSol:Number(slippageCostSol.toFixed(9)),
      explicitFeeRows,
      networkFeesEstimated:false,
    },
    portfolio:{
      balance:numeric(portfolio.balance), openPositions:positions.filter(position=>position.status==="open").length,
      closedPositions:positions.filter(position=>position.status==="closed").length,
      realizedPnlSol:Number(positions.reduce((sum,position)=>sum+numeric(position.realized_pnl),0).toFixed(9)),
    },
    blocked:{
      entries:events.filter(event=>event.type==="paper_trade_blocked").length,
      exits:events.filter(event=>event.type==="paper_exit_blocked").length,
      rugCheckVetoes:countReason(/RugCheck security gate/i) + consensusSecurityVetoes,
      quoteFailures:countReason(/Jupiter/i),
      staleDataBlocks:countReason(/stale|fresh market data/i),
      killSwitchBlocks:countReason(/kill switch|paused/i),
      storageBlocks:countReason(/storage|persistent/i),
    },
    ledgerIntegrity:integrity,
  };
}
