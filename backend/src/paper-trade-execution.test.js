import test from "node:test";
import assert from "node:assert/strict";
import { estimatePaperFill } from "./execution.js";
import { preparePaperExit, preparePaperTrade, commitPaperExitPlan } from "./paper-trade-safety.js";

const NOW = Date.parse("2026-12-05T12:00:00.000Z");
const token = { mint:"So11111111111111111111111111111111111111112", symbol:"TEST", priceSol:0.01, liquidity:100000, solUsd:150, updated_at:new Date(NOW).toISOString() };
const portfolio = { balance:10, initial_balance:10, max_positions:6, max_alloc:0.25, max_trade_sol:1, stop_loss:0.12, trading_paused:false };
const position = { id:1, mint:token.mint, symbol:"TEST", qty:100, original_qty:100, sol_invested:1, entry_price:0.01, status:"open", exit_qty:0, realized_pnl:0 };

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
