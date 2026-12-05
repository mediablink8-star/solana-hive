import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRugCheckReport } from "../src/security.js";

test("normalizes authority, holder, risk, Token-2022 and liquidity report fields", () => {
  const result=normalizeRugCheckReport({
    mint:"mint-a",
    tokenProgram:"TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    token:{mintAuthority:null,freezeAuthority:"authority"},
    tokenMeta:{mutable:true},
    topHolders:[{pct:4},{pct:"3.5"},{pct:2}],
    totalHolders:150,totalMarketLiquidity:42000,score:1200,score_normalised:44,
    risks:[{name:"Mutable metadata",level:"warn",description:"Can change",score:100}],
    token_extensions:{transferFeeConfig:{},permanentDelegate:false,metadataPointer:true},
    graphInsidersDetected:3,insiderNetworks:[{id:"a"}],creatorTokens:[{mint:"old-token"}],
    markets:[{marketType:"raydium",lp:{lpLockedPct:75}}],
  },"2026-12-01T12:00:00.000Z");
  assert.equal(result.status,"ok");
  assert.equal(result.mintAuthorityDisabled,true);
  assert.equal(result.freezeAuthorityDisabled,false);
  assert.equal(result.topHoldersPercentage,9.5);
  assert.equal(result.normalizedScore,44);
  assert.deepEqual(result.tokenExtensions,["transferFeeConfig","metadataPointer"]);
  assert.equal(result.insiderNetworksDetected,3);
  assert.equal(result.markets[0].lpLockedPct,75);
});

test("does not mistake missing authority or holder fields for safe values", () => {
  const result=normalizeRugCheckReport({mint:"mint-b",token:{extensions:{transferHook:{}}},topHolders:[{pct:null}],totalHolders:null,score_normalised:null});
  assert.equal(result.mintAuthorityDisabled,null);
  assert.equal(result.freezeAuthorityDisabled,null);
  assert.equal(result.topHoldersPercentage,null);
  assert.equal(result.normalizedScore,null);
  assert.equal(result.holderCount,null);
  assert.deepEqual(result.tokenExtensions,["transferHook"]);
});

test("rejects malformed or mint-less RugCheck responses", () => {
  assert.throws(()=>normalizeRugCheckReport(null),/missing its mint/i);
  assert.throws(()=>normalizeRugCheckReport({token:{}}),/missing its mint/i);
});


test("treats partially missing top-holder percentages as unknown",()=>{
  const result=normalizeRugCheckReport({mint:"mint-c",token:{mintAuthority:null,freezeAuthority:null},topHolders:[{pct:5},{}]});
  assert.equal(result.topHoldersPercentage,null);
});


test("distinguishes classic SPL tokens from unknown Token-2022 extension data",()=>{
  const classic=normalizeRugCheckReport({mint:"mint-classic",tokenProgram:"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",token:{}});
  const token2022=normalizeRugCheckReport({mint:"mint-2022",tokenProgram:"TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",token:{}});
  assert.deepEqual(classic.tokenExtensions,[]);
  assert.deepEqual(token2022.tokenExtensions,[]);
  assert.equal(token2022.tokenExtensionsKnown,false);
  assert.equal(classic.tokenExtensionsKnown,true);
});
