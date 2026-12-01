import test from "node:test";
import assert from "node:assert/strict";
import { evaluateRiskState, sizePaperTrade } from "../src/risk.js";
const now = Date.parse("2026-12-01T12:00:00.000Z");
const portfolio = { balance:1, initial_balance:1, max_positions:5, max_alloc:0.1, stop_loss:0.15 };
test("sizes a trade with conservative round-trip execution costs inside the 0.5% risk budget", () => {
  const result=sizePaperTrade({requested:1,portfolio,positions:[],ledger:[],storageConfirmed:true,now});
  assert.ok(Math.abs(result.amount-(0.005/0.265))<1e-10);
  assert.ok(result.amount*result.effectiveLossPct<=0.005+1e-10);
});
test("caps aggregate open exposure at 25% of initial equity", () => {
  const positions=[{status:"open",qty:1,original_qty:1,sol_invested:0.24,mint:"mint-a"}];
  const result=sizePaperTrade({requested:1,portfolio,positions,ledger:[],tokens:[{mint:"mint-a",priceSol:1}],storageConfirmed:true,now});
  assert.ok(Math.abs(result.amount-0.01)<1e-10);
});
test("blocks new trades after daily realized loss limit", () => {
  const ledger=[{type:"paper_sell",created_at:new Date(now).toISOString(),reference:{realizedPnl:-0.031}}];
  const result=evaluateRiskState({portfolio,positions:[],ledger,now});
  assert.equal(result.dailyLimitHit,true); assert.equal(result.canOpenTrade,false);
});
test("blocks new trades after weekly realized loss limit", () => {
  const ledger=[{type:"paper_sell",created_at:new Date(now).toISOString(),reference:{realizedPnl:-0.071}}];
  const result=evaluateRiskState({portfolio,positions:[],ledger,now});
  assert.equal(result.weeklyLimitHit,true); assert.equal(result.canOpenTrade,false);
});
test("starts a one-hour cooldown after three consecutive losing positions", () => {
  const positions=[0,1,2].map((offset)=>({status:"closed",realized_pnl:-0.01,closed_at:new Date(now-offset*1000).toISOString()}));
  const result=evaluateRiskState({portfolio,positions,ledger:[],now});
  assert.equal(result.consecutiveLosses,3); assert.equal(result.cooldownActive,true); assert.equal(result.canOpenTrade,false);
});
test("allows trading again after consecutive-loss cooldown expires", () => {
  const closedAt=now-61*60*1000;
  const positions=[0,1,2].map((offset)=>({status:"closed",realized_pnl:-0.01,closed_at:new Date(closedAt-offset*1000).toISOString()}));
  const result=evaluateRiskState({portfolio,positions,ledger:[],storageConfirmed:true,now});
  assert.equal(result.cooldownActive,false); assert.equal(result.canOpenTrade,true);
});
test("includes open mark-to-market losses in daily and weekly risk limits", () => {
  const positions=[{status:"open",mint:"mint-a",qty:1,original_qty:1,sol_invested:1,entry_price:1}];
  const result=evaluateRiskState({portfolio,positions,ledger:[],tokens:[{mint:"mint-a",priceSol:0.96,updated_at:new Date(now).toISOString()}],storageConfirmed:true,now});
  assert.equal(result.dailyLimitHit,true); assert.equal(result.weeklyLimitHit,false);
  assert.ok(Math.abs(result.openUnrealizedPnl-(-0.04))<1e-10);
});
test("includes entry fees in open-position mark-to-market risk", () => {
  const positions=[{status:"open",mint:"mint-fee",qty:1,original_qty:1,sol_invested:1.0025,entry_price:1}];
  const result=evaluateRiskState({
    portfolio,positions,ledger:[],
    tokens:[{mint:"mint-fee",priceSol:1,updated_at:new Date(now).toISOString()}],
    storageConfirmed:true,now,
  });
  assert.ok(Math.abs(result.openUnrealizedPnl-(-0.0025))<1e-10);
});

test("blocks new entries when an existing position has no fresh price", () => {
  const positions=[{status:"open",mint:"mint-a",qty:1,original_qty:1,sol_invested:0.1,entry_price:1}];
  const result=evaluateRiskState({portfolio,positions,ledger:[],tokens:[],now});
  assert.equal(result.unpricedOpenPositions,1); assert.equal(result.canOpenTrade,false);
});
test("blocks new entries when an existing position only has a stale market price", () => {
  const positions=[{status:"open",mint:"mint-a",qty:1,original_qty:1,sol_invested:0.1,entry_price:1}];
  const staleToken={mint:"mint-a",priceSol:0.2,updated_at:new Date(now-4*60*1000).toISOString()};
  const result=evaluateRiskState({portfolio,positions,ledger:[],tokens:[staleToken],storageConfirmed:true,now});
  assert.equal(result.unpricedOpenPositions,1);
  assert.equal(result.openUnrealizedPnl,0);
  assert.equal(result.canOpenTrade,false);
});
test("rejects zero, missing, and future-dated prices as unpriced", () => {
  const positions=[
    {status:"open",mint:"zero",qty:1,original_qty:1,sol_invested:0.1,entry_price:1},
    {status:"open",mint:"missing",qty:1,original_qty:1,sol_invested:0.1,entry_price:1},
    {status:"open",mint:"future",qty:1,original_qty:1,sol_invested:0.1,entry_price:1},
  ];
  const tokens=[
    {mint:"zero",priceSol:0,updated_at:new Date(now).toISOString()},
    {mint:"missing",updated_at:new Date(now).toISOString()},
    {mint:"future",priceSol:1,updated_at:new Date(now+60000).toISOString()},
  ];
  const result=evaluateRiskState({portfolio,positions,ledger:[],tokens,storageConfirmed:true,now});
  assert.equal(result.unpricedOpenPositions,3);
  assert.equal(result.canOpenTrade,false);
});
test("kill switch blocks new entries until explicitly resumed", () => {
  const paused={...portfolio,trading_paused:true};
  const result=sizePaperTrade({requested:0.02,portfolio:paused,positions:[],ledger:[],tokens:[],storageConfirmed:true,now});
  assert.equal(result.tradingPaused,true); assert.equal(result.canOpenTrade,false);
  assert.ok(result.blockedReasons.includes("Trading paused by kill switch"));
});

test("blocks paper entries until persistent storage is confirmed",()=>{const result=sizePaperTrade({requested:0.02,portfolio,positions:[],ledger:[],tokens:[],storageConfirmed:false,now});assert.equal(result.canOpenTrade,false);assert.ok(result.blockedReasons.includes("Persistent storage is not confirmed"));});
