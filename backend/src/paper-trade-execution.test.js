import test from "node:test";
import assert from "node:assert/strict";
import { estimatePaperFill } from "./execution.js";
import { preparePaperExit, preparePaperTrade, commitPaperExitPlan, commitPaperTradePlan } from "./paper-trade-safety.js";

const NOW = Date.parse("2026-12-05T12:00:00.000Z");
const token = { mint:"So11111111111111111111111111111111111111112", symbol:"TEST", priceSol:0.01, liquidity:100000, solUsd:150, updated_at:new Date(NOW).toISOString() };
const portfolio = { balance:10, initial_balance:10, max_positions:6, max_alloc:0.25, max_trade_sol:1, stop_loss:0.12, trading_paused:false };
const position = { id:1, mint:token.mint, symbol:"TEST", qty:100, original_qty:100, sol_invested:1, entry_price:0.01, status:"open", exit_qty:0, realized_pnl:0 };
const securityGate = { ok:true, checkedAt:new Date(NOW).toISOString(), evidence:{ mintAuthorityDisabled:true, freezeAuthorityDisabled:true, topHoldersPercentage:30, maxLpLockedPct:90 } };

test("buy fill includes base slippage, liquidity impact and fee", () => {
  const fill = estimatePaperFill({ side:"buy", amountSol:1, marketPriceSol:0.01, liquidityUsd:100000, solUsd:150 });
  assert.equal(fill.accepted,true); assert.equal(fill.model,"linear_liquidity_impact_estimate");
  assert.ok(fill.executionPriceSol > fill.marketPriceSol); assert.ok(fill.quantity > 0); assert.ok(fill.feeSol > 0);
});
test("rejects orders whose estimated price impact exceeds the configured cap", () => {
  const fill = estimatePaperFill({ side:"buy", amountSol:100, marketPriceSol:0.01, liquidityUsd:10000, solUsd:150 });
  assert.equal(fill.accepted,false); assert.match(fill.reason,/price impact exceeds/i);
});
test("entry preparation uses the liquidity-aware execution estimator", () => {
  const plan = preparePaperTrade({ token, source:"openbot-all-agent-consensus", portfolio, positions:[], ledger:[], tokens:[token], storageConfirmed:true, now:NOW, id:10 });
  assert.equal(plan.ok,true); assert.equal(plan.position.entry_execution.model,"linear_liquidity_impact_estimate"); assert.ok(plan.position.entry_price > token.priceSol);
});
test("entry preparation rejects stale market data", () => {
  const stale = { ...token, updated_at:new Date(NOW - 4*60*1000).toISOString() };
  const plan = preparePaperTrade({ token, source:"openbot-all-agent-consensus", portfolio, positions:[], ledger:[], tokens:[stale], storageConfirmed:true, now:NOW });
  assert.equal(plan.ok,false); assert.match(plan.reason,/fresh/i);
});
test("exit preparation rejects stale prices and estimates sell-side impact", () => {
  const stale = { ...token, updated_at:new Date(NOW - 4*60*1000).toISOString() };
  assert.equal(preparePaperExit({ position, requestedQty:50, tokens:[stale], now:NOW }).ok,false);
  const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], now:NOW });
  assert.equal(plan.ok,true); assert.equal(plan.fill.side,"sell"); assert.ok(plan.fill.executionPriceSol < token.priceSol); assert.ok(plan.proceeds > 0);
});
test("exit commit is atomic when persistence fails", () => {
  const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], now:NOW });
  const state = { portfolio_config:{ balance:5 }, positions:[structuredClone(position)], ledger:[], events:[] };
  const before = structuredClone(state);
  assert.throws(() => commitPaperExitPlan({ currentState:state, plan, persist:() => { throw new Error("disk full"); } }),/disk full/);
  assert.deepEqual(state,before);
});
test("successful exit commit updates position, balance, ledger and event together", () => {
  const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], now:NOW });
  const state = { portfolio_config:{ balance:5 }, positions:[structuredClone(position)], ledger:[], events:[] };
  const next = commitPaperExitPlan({ currentState:state, plan, persist:() => {} });
  assert.equal(next.positions[0].qty,50); assert.ok(next.portfolio_config.balance > state.portfolio_config.balance);
  assert.equal(next.ledger.length,1); assert.equal(next.events.length,1); assert.equal(state.positions[0].qty,100);
});

test("full close marks the position closed and realizes the complete remaining quantity", () => {
  const plan = preparePaperExit({ position, requestedQty:100, tokens:[token], now:NOW });
  assert.equal(plan.ok,true);
  assert.equal(plan.position.qty,0);
  assert.equal(plan.position.status,"closed");
  assert.equal(plan.position.exit_qty,100);
  const state = { portfolio_config:{ balance:5 }, positions:[structuredClone(position)], ledger:[], events:[] };
  const next = commitPaperExitPlan({ currentState:state, plan, persist:() => {} });
  assert.equal(next.positions[0].status,"closed");
  assert.equal(next.positions[0].qty,0);
});

test("a previously committed exit plan cannot be replayed", () => {
  const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], now:NOW });
  const state = { portfolio_config:{ balance:5 }, positions:[structuredClone(position)], ledger:[], events:[] };
  const next = commitPaperExitPlan({ currentState:state, plan, persist:() => {} });
  assert.throws(() => commitPaperExitPlan({ currentState:next, plan, persist:() => {} }),/changed before exit/i);
});

test("exit commit rejects a position whose risk accounting changed after planning", () => {
  const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], now:NOW });
  const state = { portfolio_config:{ balance:5 }, positions:[{ ...structuredClone(position), realized_pnl:0.25 }], ledger:[], events:[] };
  assert.throws(() => commitPaperExitPlan({ currentState:state, plan, persist:() => {} }),/changed before exit/i);
  assert.equal(state.positions[0].qty,100);
  assert.equal(state.ledger.length,0);
});

test("entry commit is atomic when persistence fails", () => {
  const plan = preparePaperTrade({ token, source:"openbot-all-agent-consensus", portfolio, positions:[], ledger:[], tokens:[token], storageConfirmed:true, now:NOW, id:20 });
  const state = { portfolio_config:{ ...portfolio }, positions:[], ledger:[], events:[] };
  const before = structuredClone(state);
  assert.throws(() => commitPaperTradePlan({ currentState:state, plan, persist:() => { throw new Error("disk full"); }, eventId:"event-1", createdAt:new Date(NOW).toISOString() }),/disk full/);
  assert.deepEqual(state,before);
});

test("entry commit rejects stale plans after balance changes", () => {
  const plan = preparePaperTrade({ token, source:"openbot-all-agent-consensus", portfolio, positions:[], ledger:[], tokens:[token], storageConfirmed:true, now:NOW, id:21 });
  const state = { portfolio_config:{ ...portfolio, balance:portfolio.balance - 0.5 }, positions:[], ledger:[], events:[] };
  assert.throws(() => commitPaperTradePlan({ currentState:state, plan, persist:() => {}, eventId:"event-2", createdAt:new Date(NOW).toISOString() }),/balance changed/i);
});

test("entry commit prevents duplicate open positions from concurrent plans", () => {
  const planA = preparePaperTrade({ token, source:"openbot-all-agent-consensus", portfolio, positions:[], ledger:[], tokens:[token], storageConfirmed:true, now:NOW, id:22 });
  const planB = preparePaperTrade({ token, source:"openbot-all-agent-consensus", portfolio, positions:[], ledger:[], tokens:[token], storageConfirmed:true, now:NOW, id:23 });
  const state = { portfolio_config:{ ...portfolio }, positions:[], ledger:[], events:[] };
  const next = commitPaperTradePlan({ currentState:state, plan:planA, persist:() => {}, eventId:"event-3", createdAt:new Date(NOW).toISOString() });
  assert.throws(() => commitPaperTradePlan({ currentState:next, plan:planB, persist:() => {}, eventId:"event-4", createdAt:new Date(NOW).toISOString() }),/balance changed|already exists|open portfolio positions changed/i);
});


test("quote-based entries reject adverse execution deviation above 5.5 percent", () => {
  const baseline = preparePaperTrade({ token, source:"openbot-all-agent-consensus", portfolio, positions:[], ledger:[], tokens:[token], storageConfirmed:true, now:NOW, id:40 });
  const price = token.priceSol * 1.06;
  const quoteFill = { ...baseline.risk.execution, model:"jupiter_swap_v2_quote", executionPriceSol:price,
    quantity:baseline.amount / price, grossSol:baseline.amount, feeSol:null, quoteOnly:true };
  const plan = preparePaperTrade({ token, source:"openbot-all-agent-consensus", portfolio, positions:[], ledger:[], tokens:[token], storageConfirmed:true, executionFill:quoteFill, securityGate, now:NOW, id:41 });
  assert.equal(plan.ok,false);
  assert.match(plan.reason,/deviates more than 5.5%/i);
});

test("quote-based exits reject adverse execution deviation above 5.5 percent", () => {
  const price = token.priceSol * 0.94;
  const quoteFill = { accepted:true, side:"sell", model:"jupiter_swap_v2_quote", quantity:50,
    executionPriceSol:price, netProceedsSol:50*price, feeSol:null, quoteOnly:true };
  const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], executionFill:quoteFill, now:NOW });
  assert.equal(plan.ok,false);
  assert.match(plan.reason,/deviates more than 5.5%/i);
});

test("risk-exit metadata is committed atomically with the partial exit", () => {
  const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], positionUpdates:{tp1_hit:true,peak_price:0.012}, now:NOW });
  assert.equal(plan.ok,true);
  assert.equal(plan.position.tp1_hit,true);
  assert.equal(plan.position.peak_price,0.012);
  const state = { portfolio_config:{balance:5}, positions:[structuredClone(position)], ledger:[], events:[] };
  const next = commitPaperExitPlan({currentState:state,plan,persist:()=>{}});
  assert.equal(next.positions[0].tp1_hit,true);
  assert.equal(next.positions[0].peak_price,0.012);
  assert.equal(next.events[0].type,"paper_position_reduced");
});

test("exit commit rejects a risk metadata change while the quote is pending", () => {
  const plan = preparePaperExit({position,requestedQty:50,tokens:[token],now:NOW});
  const state = {portfolio_config:{balance:5},positions:[{...structuredClone(position),tp1_hit:true}],ledger:[],events:[]};
  assert.throws(()=>commitPaperExitPlan({currentState:state,plan,persist:()=>{}}),/changed before exit/i);
});

test("entry commit refuses to proceed if kill switch activates during quote preparation", () => {
  const plan = preparePaperTrade({token,source:"openbot-all-agent-consensus",portfolio,positions:[],ledger:[],tokens:[token],storageConfirmed:true,now:NOW,id:42});
  const state = {portfolio_config:{...portfolio,trading_paused:true},positions:[],ledger:[],events:[]};
  assert.throws(()=>commitPaperTradePlan({currentState:state,plan,persist:()=>{},eventId:"event-kill",createdAt:new Date(NOW).toISOString()}),/paused/i);
});


test("entry commit rechecks mark-to-market risk after the quote wait", () => {
  const existingToken = { ...token, mint:"ExistingMint111111111111111111111111111111111", priceSol:0.01 };
  const existingPosition = { id:9, mint:existingToken.mint, qty:400, original_qty:400, sol_invested:4, entry_price:0.01, status:"open", exit_qty:0, realized_pnl:0 };
  const currentPortfolio = { ...portfolio, balance:6 };
  const candidateToken = { ...token, mint:"NewMint111111111111111111111111111111111111" };
  const plan = preparePaperTrade({ token:candidateToken, source:"openbot-all-agent-consensus",
    portfolio:currentPortfolio, positions:[existingPosition], ledger:[], tokens:[candidateToken,existingToken], storageConfirmed:true, now:NOW, id:50 });
  assert.equal(plan.ok,true);
  const state = { portfolio_config:{...currentPortfolio}, positions:[structuredClone(existingPosition)], ledger:[], events:[],
    tokens:[candidateToken,{...existingToken,priceSol:0.001}] };
  assert.throws(()=>commitPaperTradePlan({currentState:state,plan,persist:()=>{},eventId:"event-mark-risk",createdAt:new Date(NOW).toISOString(),now:NOW}),/Risk controls changed/i);
});


test("ledger records quote provenance and simulated adverse slippage for entries and exits", () => {
  const baseline = preparePaperTrade({token,source:"openbot-all-agent-consensus",portfolio,positions:[],ledger:[],tokens:[token],storageConfirmed:true,now:NOW,id:60});
  const buyPrice=token.priceSol*1.005;
  const buyFill={...baseline.risk.execution,model:"jupiter_swap_v2_quote",executionPriceSol:buyPrice,quantity:baseline.amount/buyPrice,
    grossSol:baseline.amount,feeSol:null,quoteSource:"Jupiter Swap API v2",quotedAt:new Date(NOW).toISOString(),
    quoteId:"buy-quote",quoteInputAtomic:"100000000",quoteOutputAtomic:"2000000000",simulatedOutputAtomic:"1990000000",simulatedSlippageBps:50};
  const buy=preparePaperTrade({token,source:"openbot-all-agent-consensus",portfolio,positions:[],ledger:[],tokens:[token],storageConfirmed:true,executionFill:buyFill,securityGate,now:NOW,id:61});
  assert.equal(buy.ok,true);
  assert.equal(buy.ledgerEntry.reference.quoteId,"buy-quote");
  assert.equal(buy.ledgerEntry.reference.simulatedOutputAtomic,"1990000000");
  assert.equal(buy.ledgerEntry.reference.simulatedSlippageBps,50);

  const sellPrice=token.priceSol*0.995, sellQty=50;
  const sellFill={accepted:true,side:"sell",model:"jupiter_swap_v2_quote",quantity:sellQty,executionPriceSol:sellPrice,
    netProceedsSol:sellQty*sellPrice,feeSol:null,quoteSource:"Jupiter Swap API v2",quotedAt:new Date(NOW).toISOString(),
    quoteId:"sell-quote",quoteInputAtomic:"50000000",quoteOutputAtomic:"5000000",simulatedOutputAtomic:"4975000",simulatedSlippageBps:50};
  const sell=preparePaperExit({position,requestedQty:sellQty,tokens:[token],executionFill:sellFill,now:NOW});
  assert.equal(sell.ok,true);
  assert.equal(sell.ledgerEntry.reference.quoteId,"sell-quote");
  assert.equal(sell.ledgerEntry.reference.simulatedOutputAtomic,"4975000");
  assert.equal(sell.ledgerEntry.reference.simulatedSlippageBps,50);
});


test("quote-based entry planner and atomic commit both require RugCheck approval", () => {
  const baseline=preparePaperTrade({token,source:"openbot-all-agent-consensus",portfolio,positions:[],ledger:[],tokens:[token],storageConfirmed:true,now:NOW,id:70});
  const price=token.priceSol*1.005;
  const quoteFill={...baseline.risk.execution,model:"jupiter_swap_v2_quote",executionPriceSol:price,
    quantity:baseline.amount/price,grossSol:baseline.amount,feeSol:null,quoteOnly:true};
  const missingGate=preparePaperTrade({token,source:"openbot-all-agent-consensus",portfolio,positions:[],ledger:[],tokens:[token],storageConfirmed:true,executionFill:quoteFill,now:NOW,id:71});
  assert.equal(missingGate.ok,false);
  assert.match(missingGate.reason,/RugCheck security gate/i);

  const plan=preparePaperTrade({token,source:"openbot-all-agent-consensus",portfolio,positions:[],ledger:[],tokens:[token],storageConfirmed:true,executionFill:quoteFill,securityGate,now:NOW,id:72});
  assert.equal(plan.ok,true);
  const tampered=structuredClone(plan);
  delete tampered.position.entry_security;
  const state={portfolio_config:{...portfolio},positions:[],ledger:[],events:[],tokens:[token]};
  assert.throws(()=>commitPaperTradePlan({currentState:state,plan:tampered,persist:()=>{},eventId:"security-bypass",createdAt:new Date(NOW).toISOString(),now:NOW}),/RugCheck security gate/i);
});


test("atomic entry commit rejects a RugCheck report that expires during quote preparation", () => {
  const baseline=preparePaperTrade({token,source:"openbot-all-agent-consensus",portfolio,positions:[],ledger:[],tokens:[token],storageConfirmed:true,now:NOW,id:80});
  const price=token.priceSol*1.005;
  const quoteFill={...baseline.risk.execution,model:"jupiter_swap_v2_quote",executionPriceSol:price,
    quantity:baseline.amount/price,grossSol:baseline.amount,feeSol:null,quoteOnly:true};
  const plan=preparePaperTrade({token,source:"openbot-all-agent-consensus",portfolio,positions:[],ledger:[],tokens:[token],storageConfirmed:true,
    executionFill:quoteFill,securityGate,now:NOW,id:81});
  const state={portfolio_config:{...portfolio},positions:[],ledger:[],events:[],tokens:[token]};
  assert.throws(()=>commitPaperTradePlan({currentState:state,plan,persist:()=>{},eventId:"security-expired",createdAt:new Date(NOW).toISOString(),now:NOW+11*60*1000}),/RugCheck security gate.*stale/i);
});


test("atomic exit rejects tampered quantities, proceeds, realized P&L and event payload", () => {
  const cases = [
    plan => { plan.position.qty += 1; },
    plan => { plan.proceeds += 1; },
    plan => { plan.position.realized_pnl += 1; },
    plan => { plan.event.payload.qty += 1; },
  ];
  for (const tamper of cases) {
    const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], now:NOW });
    tamper(plan);
    const state = { portfolio_config:{ balance:5 }, positions:[structuredClone(position)], ledger:[], events:[] };
    assert.throws(() => commitPaperExitPlan({ currentState:state, plan, persist:() => {} }), /inconsistent/i);
    assert.equal(state.positions[0].qty,100);
    assert.equal(state.ledger.length,0);
  }
});

test("atomic exit rejects a non-finite resulting balance before persistence", () => {
  const plan = preparePaperExit({ position, requestedQty:50, tokens:[token], now:NOW });
  plan.proceeds = Number.MAX_VALUE;
  plan.ledgerEntry.amount = Number.MAX_VALUE;
  plan.event.payload.proceeds = Number.MAX_VALUE;
  const state = { portfolio_config:{ balance:Number.MAX_VALUE }, positions:[structuredClone(position)], ledger:[], events:[] };
  let persisted=false;
  assert.throws(() => commitPaperExitPlan({ currentState:state, plan, persist:() => { persisted=true; } }), /inconsistent/i);
  assert.equal(persisted,false);
});

test("Jupiter exit plan records valid quote accounting without relying on entry security scope", () => {
  const fill={accepted:true,side:"sell",model:"jupiter_swap_v2_quote",quantity:50,executionPriceSol:0.0099,
    netProceedsSol:0.495,feeSol:null,quoteOnly:true};
  const plan=preparePaperExit({position,requestedQty:50,tokens:[token],executionFill:fill,now:NOW});
  assert.equal(plan.ok,true);
  assert.equal(plan.ledgerEntry.reference.executionModel,"jupiter_swap_v2_quote");
});
