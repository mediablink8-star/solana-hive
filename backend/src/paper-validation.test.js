import test from "node:test";
import assert from "node:assert/strict";
import { buildPaperValidationReport } from "./paper-validation.js";

const NOW=Date.parse("2026-12-05T12:00:00.000Z");
const basePosition={id:1,mint:"Mint",status:"open",qty:60,original_qty:100,exit_qty:40,sol_invested:1,realized_pnl:0.1};
const baseLedger=[
  {id:1,type:"paper_buy",amount:-1,created_at:new Date(NOW-8*86400000).toISOString(),reference:{positionId:1,mint:"Mint",qty:100,executionModel:"jupiter_swap_v2_quote",simulatedSlippageBps:50,slippageCost:0.005,fee:null}},
  {id:2,type:"paper_sell",amount:0.5,created_at:new Date(NOW-7*86400000).toISOString(),reference:{positionId:1,mint:"Mint",qty:40,realizedPnl:0.1,executionModel:"jupiter_swap_v2_quote",simulatedSlippageBps:50,slippageCost:0.002,fee:null}},
];

test("reports reconciled paper ledger and quote-based validation progress",()=>{
  const report=buildPaperValidationReport({portfolio:{balance:4.5},positions:[basePosition],ledger:baseLedger,events:[],now:NOW,minimumQuoteFills:2});
  assert.equal(report.ledgerIntegrity.ok,true);
  assert.equal(report.validationStatus,"review_ready");
  assert.equal(report.validationProgress.quoteFills,2);
  assert.equal(report.validationProgress.observationDays,8);
  assert.equal(report.execution.averageSimulatedSlippageBps,50);
  assert.equal(report.execution.networkFeesEstimated,false);
  assert.equal(report.portfolio.realizedPnlSol,0.1);
});

test("blocks validation when position quantity, entry cost or realized P&L fails reconciliation",()=>{
  const bad={...basePosition,qty:61,sol_invested:1.2,realized_pnl:0.2};
  const report=buildPaperValidationReport({positions:[bad],ledger:baseLedger,now:NOW});
  assert.equal(report.validationStatus,"blocked_integrity");
  assert.equal(report.ledgerIntegrity.ok,false);
  assert.ok(report.ledgerIntegrity.failures.length>=3);
});

test("keeps the validation phase awaiting until both fill count and seven-day observation are met",()=>{
  const report=buildPaperValidationReport({positions:[{...basePosition,qty:100,exit_qty:0,realized_pnl:0}],ledger:[baseLedger[0]],now:NOW});
  assert.equal(report.validationStatus,"awaiting_observation");
});

test("counts RugCheck, Jupiter, stale-data, kill-switch and storage rejections",()=>{
  const events=[
    {type:"paper_trade_blocked",payload:{reason:"RugCheck security gate blocked entry"}},
    {type:"paper_exit_blocked",payload:{reason:"Jupiter paper exit quote unavailable"}},
    {type:"paper_trade_blocked",payload:{reason:"Fresh market data is stale"}},
    {type:"paper_trade_blocked",payload:{reason:"Paper trading is paused by the kill switch"}},
    {type:"paper_trade_blocked",payload:{reason:"Persistent storage is not confirmed"}},
    {type:"openbot_decision_cycle_completed",payload:{securityGate:{ok:false}}},
  ];
  const report=buildPaperValidationReport({events,now:NOW});
  assert.equal(report.blocked.rugCheckVetoes,2);
  assert.equal(report.blocked.quoteFailures,1);
  assert.equal(report.blocked.staleDataBlocks,1);
  assert.equal(report.blocked.killSwitchBlocks,1);
  assert.equal(report.blocked.storageBlocks,1);
});

test("detects orphan ledger rows and never reports live trading as enabled",()=>{
  const report=buildPaperValidationReport({ledger:[{type:"paper_sell",amount:1,reference:{positionId:99,qty:1}}],now:NOW});
  assert.equal(report.liveTradingEnabled,false);
  assert.equal(report.ledgerIntegrity.ok,false);
  assert.ok(report.ledgerIntegrity.failures.some(failure=>failure.code==="orphan_ledger_entry"));
});
