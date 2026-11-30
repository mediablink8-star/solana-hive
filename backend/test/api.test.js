import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.resolve(here, "../src/index.js");
const secret = "test-secret-for-solana-hive-integration-2026";

async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test("authenticated analysis and paper trading preserve the ledger", async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "solana-hive-test-"));
  const port = await freePort();
  const mint = "TestMint111111111111111111111111111111111";
  const riskyMint = "RiskyMint111111111111111111111111111111111";
  const seed = {
    agents: [],
    tokens: [{
      mint, symbol: "TEST", name: "Test Token", price: 200, priceSol: 0.5, solUsd: 400,
      liquidity: 500000, volume24h: 100000, priceChange24h: 8,
      fdv: 1000000, marketCap: 1000000, isVerified:true, organicScore:90,
      audit:{mintAuthorityDisabled:true,freezeAuthorityDisabled:true,topHoldersPercentage:12},
      txns24h: { buys: 140, sells: 60 }, updated_at: new Date().toISOString()
    },{
      mint:riskyMint,symbol:"RISK",name:"Risky Token",price:200,priceSol:0.5,solUsd:400,
      liquidity:500000,volume24h:100000,priceChange24h:8,fdv:1000000,marketCap:1000000,
      isVerified:true,organicScore:90,audit:{mintAuthorityDisabled:false,freezeAuthorityDisabled:true,topHoldersPercentage:80},
      txns24h:{buys:140,sells:60},updated_at:new Date().toISOString()
    }],
    positions: [], decisions: [], ledger: [], heartbeat: [], snapshots: [],
    portfolio_config: { id:1, balance:1, initial_balance:1, max_positions:5, max_alloc:0.1, stop_loss:0.15, take_profit:0.3 },
    experiment: { id:1, start_time:new Date().toISOString() }
  };
  await writeFile(path.join(dataDir, "solana_hive.json"), JSON.stringify(seed));
  const child = spawn(process.execPath, [entry], {
    cwd: path.resolve(here, ".."),
    env: { ...process.env, PORT:String(port), API_SECRET:secret, DATA_DIR:dataDir, DISABLE_SCHEDULED_SCAN:"1" },
    stdio:"ignore"
  });
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization:`Bearer ${secret}`, "Content-Type":"application/json" };
  async function request(url, options = {}) {
    return fetch(base+url, { ...options, headers: { ...(options.auth === false ? {} : headers), ...(options.headers || {}) } });
  }
  try {
    let ready = false;
    for (let i=0; i<40; i++) {
      try { const r=await fetch(base+"/health"); if(r.ok){ready=true;break;} } catch {}
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    assert.equal(ready,true,"backend did not start");
    const health = await (await fetch(base+"/health")).json();
    assert.equal(health.authConfigured,true);

    const denied = await fetch(base+"/tokens");
    assert.equal(denied.status,401);

    const analysisResponse = await request("/analysis-cycle",{method:"POST",body:JSON.stringify({mint})});
    assert.equal(analysisResponse.status,200);
    const analysis = await analysisResponse.json();
    assert.equal(analysis.agents,8);
    assert.ok(analysis.score >= 0 && analysis.score <= 100);
    assert.ok(["BUY","HOLD","REJECT"].includes(analysis.recommendation));
    assert.match(analysis.decisions.find(d=>d.agent==="Social Intelligence").findings,/not available/);
    const riskyAnalysis = await (await request("/analysis-cycle",{method:"POST",body:JSON.stringify({mint:riskyMint})})).json();
    assert.equal(riskyAnalysis.recommendation,"REJECT");
    const riskyBuy = await request("/paper-trade",{method:"POST",body:JSON.stringify({mint:riskyMint,solAmount:0.01})});
    assert.equal(riskyBuy.status,400);

    const buyResponse = await request("/paper-trade",{method:"POST",body:JSON.stringify({mint,solAmount:0.05})});
    assert.equal(buyResponse.status,201);
    const buy = await buyResponse.json();
    assert.ok(buy.qty>0);
    assert.ok(Math.abs(buy.execPrice-0.5025)<1e-8,"execution price must be SOL-denominated");
    assert.equal(buy.balance,0.95);

    const tooMuch = await request("/partial-exit",{method:"POST",body:JSON.stringify({positionId:buy.positionId,qty:buy.qty+1})});
    assert.equal(tooMuch.status,400);

    const half = buy.qty/2;
    const partial = await request("/partial-exit",{method:"POST",body:JSON.stringify({positionId:buy.positionId,qty:half})});
    assert.equal(partial.status,200);
    const partialResult = await partial.json();
    assert.equal(partialResult.status,"open");

    const finish = await request("/partial-exit",{method:"POST",body:JSON.stringify({positionId:buy.positionId,qty:partialResult.remainingQty})});
    assert.equal(finish.status,200);
    assert.equal((await finish.json()).status,"closed");

    const reconciliation = await (await request("/portfolio/reconciliation")).json();
    assert.equal(reconciliation.reconciled,true);
    assert.ok(Math.abs(reconciliation.balance-(1+reconciliation.ledgerNet))<1e-8);
    const performance = await (await request("/performance")).json();
    assert.equal(performance.totalTrades,1);
    assert.equal(performance.feesPaid>0,true);
    assert.equal(performance.slippageCost>0,true);
    const snapshots = await (await request("/snapshots")).json();
    assert.ok(snapshots.length >= 3);
    assert.ok(snapshots[0].equity > 0);
  } finally {
    child.kill("SIGTERM");
    await rm(dataDir,{recursive:true,force:true});
  }
});
