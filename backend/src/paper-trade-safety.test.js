import test from "node:test";
import assert from "node:assert/strict";
import { preparePaperTrade } from "./paper-trade-safety.js";

const now = Date.parse("2026-12-03T20:00:00.000Z");
const token = {
  mint:"TestMint111",
  symbol:"TEST",
  priceSol:0.001,
  liquidity:50000,
  solUsd:150,
  updated_at:new Date(now).toISOString(),
};
const portfolio = {
  balance:100,
  initial_balance:100,
  max_positions:5,
  max_alloc:0.5,
  max_trade_sol:20,
  stop_loss:0.15,
  trading_paused:false,
};
const base = () => ({
  token,
  source:"openbot-all-agent-consensus",
  portfolio:{...portfolio},
  positions:[],
  ledger:[],
  tokens:[token],
  storageConfirmed:true,
  now,
  id:12345,
});

test("paper entry planner refuses unconfirmed persistent storage without mutating inputs", () => {
  const input = base();
  input.storageConfirmed = false;
  const before = structuredClone(input);
  const result = preparePaperTrade(input);
  assert.equal(result.ok, false);
  assert.match(result.reason, /Persistent storage is not confirmed/);
  assert.deepEqual(input, before);
});

test("paper entry planner refuses callers other than validated OpenBot consensus", () => {
  const result = preparePaperTrade({...base(), source:"agent-consensus"});
  assert.equal(result.ok, false);
  assert.match(result.reason, /validated OpenBot consensus/);
});

test("paper entry planner refuses stale or incomplete market data", () => {
  const stale = {...token, updated_at:new Date(now - 4 * 60 * 1000).toISOString()};
  const result = preparePaperTrade({...base(), token:stale, tokens:[stale]});
  assert.equal(result.ok, false);
  assert.match(result.reason, /fresh, verified/);
});

test("paper entry planner refuses duplicate open positions without mutating portfolio inputs", () => {
  const input = base();
  input.positions = [{mint:token.mint, qty:10, original_qty:10, sol_invested:1, status:"open"}];
  const before = structuredClone(input);
  const result = preparePaperTrade(input);
  assert.equal(result.ok, false);
  assert.match(result.reason, /already exists/);
  assert.deepEqual(input, before);
});

test("paper entry planner sizes a valid order through deterministic portfolio risk limits", () => {
  const result = preparePaperTrade(base());
  assert.equal(result.ok, true);
  assert.ok(result.amount > 0);
  assert.ok(result.amount < portfolio.max_trade_sol);
  assert.ok(result.risk.estimatedRiskSol <= result.risk.maxRiskPerTrade + 1e-9);
  assert.equal(result.position.status, "open");
  assert.equal(result.ledgerEntry.type, "paper_buy");
  assert.equal(result.newBalance, Number((portfolio.balance - result.amount).toFixed(9)));
});

test("paper entry planner blocks when the kill switch is active", () => {
  const paused = {...portfolio, trading_paused:true};
  const result = preparePaperTrade({...base(), portfolio:paused});
  assert.equal(result.ok, false);
  assert.match(result.reason, /kill switch/);
});
