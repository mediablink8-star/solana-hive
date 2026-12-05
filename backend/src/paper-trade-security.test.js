import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePaperTradeSecurity } from "./paper-trade-security.js";

const NOW=Date.parse("2026-12-05T12:00:00.000Z");
const MINT="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const safeReport=()=>({
  status:"ok",source:"RugCheck",mint:MINT,checkedAt:new Date(NOW).toISOString(),
  mintAuthorityDisabled:true,freezeAuthorityDisabled:true,topHoldersPercentage:32,normalizedScore:20,lpLockedPct:85,
  insiderNetworksDetected:0,tokenExtensions:[],risks:[],markets:[{lpLockedPct:85}],
});

test("allows a fresh matching report with renounced authorities, dispersed holders and locked liquidity",()=>{
  const result=evaluatePaperTradeSecurity(safeReport(),{mint:MINT,now:NOW});
  assert.equal(result.ok,true);
  assert.deepEqual(result.blockedReasons,[]);
  assert.equal(result.evidence.minLpLockedPct,85);
});

test("fails closed for unavailable, stale, future-dated and mint-mismatched reports",()=>{
  assert.equal(evaluatePaperTradeSecurity(null,{mint:MINT,now:NOW}).ok,false);
  assert.equal(evaluatePaperTradeSecurity({...safeReport(),status:"stale"},{mint:MINT,now:NOW}).ok,false);
  assert.equal(evaluatePaperTradeSecurity({...safeReport(),checkedAt:new Date(NOW-11*60*1000).toISOString()},{mint:MINT,now:NOW}).ok,false);
  assert.equal(evaluatePaperTradeSecurity({...safeReport(),checkedAt:new Date(NOW+60000).toISOString()},{mint:MINT,now:NOW}).ok,false);
  assert.ok(evaluatePaperTradeSecurity({...safeReport(),mint:"DifferentMint111111111111111111111111111111111"},{mint:MINT,now:NOW}).blockedReasons.some(reason=>/does not match/.test(reason)));
});

test("fails closed when authority or holder data is enabled or unknown",()=>{
  const report=safeReport();
  report.mintAuthorityDisabled=null;
  report.freezeAuthorityDisabled=false;
  report.topHoldersPercentage=null;
  const result=evaluatePaperTradeSecurity(report,{mint:MINT,now:NOW});
  assert.equal(result.ok,false);
  assert.equal(result.blockedReasons.length,3);
});

test("blocks concentrated holders, unlocked liquidity, insider networks and high severity risks",()=>{
  const report=safeReport();
  report.topHoldersPercentage=75;
  report.markets=[{lpLockedPct:10}];
  report.insiderNetworksDetected=2;
  report.risks=[{name:"Malicious mint authority",level:"danger"}];
  const result=evaluatePaperTradeSecurity(report,{mint:MINT,now:NOW});
  assert.equal(result.ok,false);
  assert.equal(result.blockedReasons.length,4);
});

test("blocks privileged Token-2022 extensions",()=>{
  const report=safeReport();
  report.tokenExtensions=["permanentDelegate","transferHook"];
  const result=evaluatePaperTradeSecurity(report,{mint:MINT,now:NOW});
  assert.ok(result.blockedReasons.some(reason=>/extensions/.test(reason)));
});


test("does not let one locked pool hide another reported unlocked market",()=>{
  const report=safeReport();
  report.markets=[{lpLockedPct:100},{lpLockedPct:0}];
  const result=evaluatePaperTradeSecurity(report,{mint:MINT,now:NOW});
  assert.equal(result.ok,false);
  assert.ok(result.blockedReasons.some(reason=>/at least one reported market/i.test(reason)));
});


test("fails closed when insider-network analysis or token-extension evidence is missing",()=>{
  const missingInsiders=safeReport();
  delete missingInsiders.insiderNetworksDetected;
  assert.ok(evaluatePaperTradeSecurity(missingInsiders,{mint:MINT,now:NOW}).blockedReasons.some(reason=>/Insider-network analysis/.test(reason)));
  const missingExtensions=safeReport();
  delete missingExtensions.tokenExtensions;
  assert.ok(evaluatePaperTradeSecurity(missingExtensions,{mint:MINT,now:NOW}).blockedReasons.some(reason=>/extension analysis/.test(reason)));
});

test("rejects out-of-range holder concentration and LP lock percentages",()=>{
  const holders=safeReport(); holders.topHoldersPercentage=101;
  assert.ok(evaluatePaperTradeSecurity(holders,{mint:MINT,now:NOW}).blockedReasons.some(reason=>/Top-holder/.test(reason)));
  const lp=safeReport(); lp.markets=[{lpLockedPct:120}];
  assert.ok(evaluatePaperTradeSecurity(lp,{mint:MINT,now:NOW}).blockedReasons.some(reason=>/Liquidity-pool/.test(reason)));
});


test("blocks unknown or high normalized RugCheck risk scores",()=>{
  const unknown=safeReport(); unknown.normalizedScore=null;
  assert.ok(evaluatePaperTradeSecurity(unknown,{mint:MINT,now:NOW}).blockedReasons.some(reason=>/score is unavailable/.test(reason)));
  const high=safeReport(); high.normalizedScore=70;
  assert.ok(evaluatePaperTradeSecurity(high,{mint:MINT,now:NOW}).blockedReasons.some(reason=>/70 or higher/.test(reason)));
});

test("blocks incomplete LP market coverage even when the overall lock percentage looks acceptable",()=>{
  const report=safeReport(); report.markets=[{lpLockedPct:85},{}];
  const result=evaluatePaperTradeSecurity(report,{mint:MINT,now:NOW});
  assert.equal(result.ok,false);
  assert.ok(result.blockedReasons.some(reason=>/coverage is incomplete/.test(reason)));
});
