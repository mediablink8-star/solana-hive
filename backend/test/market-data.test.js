import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createMarketData, GECKO_TIMEFRAMES, isValidSolanaMint, normalizeGeckoCandles } from "../src/market-data.js";
import { mountMarketDataRoutes } from "../src/market-data-routes.js";

const MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const POOL = "Pool111111111111111111111111111111111111111";
const ok = value => ({ ok:true, status:200, json:async () => value });
const fail = status => ({ ok:false, status, json:async () => ({}) });
const report = mint => ({ mint, token:{ mintAuthority:null, freezeAuthority:"owner" }, tokenMeta:{ mutable:false }, risks:[], topHolders:[{pct:3}], score:7, score_normalised:91 });
const poolList = (mint, address = POOL, side = "base") => ({ data:[{ attributes:{ address, name:"JUP / SOL", reserve_in_usd:"10000", volume_usd:{h24:"2000"} }, relationships:{ base_token:{data:{id:`solana_${side === "base" ? mint : "Other1111111111111111111111111111111111"}`}}, quote_token:{data:{id:`solana_${side === "quote" ? mint : "Other1111111111111111111111111111111111"}`}} } }] });
const candles = rows => ({ data:{ attributes:{ ohlcv_list:rows } } });

test("validates 32-byte Solana mints", () => {
  assert.equal(isValidSolanaMint(MINT), true);
  assert.equal(isValidSolanaMint("mint-a"), false);
  assert.equal(isValidSolanaMint("0".repeat(32)), false);
});

test("normalizes, sorts and deduplicates OHLCV while dropping invalid candles", () => {
  assert.deepEqual(normalizeGeckoCandles([[20,2,3,1,2.5,4],[10,1,2,0.5,1.5,3],[20,2,4,1,3,5],[30,1,0.5,0.4,0.45,0]]), [
    {time:10,open:1,high:2,low:0.5,close:1.5,volume:3},
    {time:20,open:2,high:4,low:1,close:3,volume:5},
  ]);
  assert.throws(() => normalizeGeckoCandles(null), /malformed_response/);
});

test("maps all six timeframes to GeckoTerminal timeframe and aggregate values", () => {
  assert.deepEqual(GECKO_TIMEFRAMES, {"1m":{timeframe:"minute",aggregate:1},"5m":{timeframe:"minute",aggregate:5},"15m":{timeframe:"minute",aggregate:15},"1h":{timeframe:"hour",aggregate:1},"4h":{timeframe:"hour",aggregate:4},"1d":{timeframe:"day",aggregate:1}});
});

test("normalizes RugCheck report and caches successful response", async () => {
  let calls = 0;
  const provider = createMarketData({ fetchImpl:async () => { calls++; return ok(report(MINT)); } });
  const first = await provider.getSecurity(MINT);
  const second = await provider.getSecurity(MINT);
  assert.equal(first.status,"ok");
  assert.equal(first.normalizedScore,91);
  assert.equal(first.mintAuthorityDisabled,true);
  assert.equal(second.status,"ok");
  assert.equal(calls,1);
});

test("rejects invalid mint before fetching and reports returned mint mismatch", async () => {
  let calls = 0;
  const provider = createMarketData({ fetchImpl:async () => { calls++; return ok(report("11111111111111111111111111111111")); } });
  await assert.rejects(provider.getSecurity("not-a-mint"), error => error.status === 400);
  assert.equal(calls,0);
  const mismatch = await provider.getSecurity(MINT);
  assert.equal(mismatch.status,"unavailable");
  assert.equal(mismatch.error,"mint_mismatch");
});

test("treats missing report fields and malformed JSON as unavailable", async () => {
  const missing = await createMarketData({fetchImpl:async () => ok({mint:MINT,token:{}})}).getSecurity(MINT);
  assert.equal(missing.status,"unavailable");
  assert.equal(missing.error,"malformed_response");
  const malformed = await createMarketData({fetchImpl:async () => ({ok:true,status:200,json:async () => {throw new SyntaxError("bad json");}})}).getSecurity(MINT);
  assert.equal(malformed.status,"unavailable");
  assert.equal(malformed.error,"malformed_response");
});

test("returns stale security cache after provider timeout and rate limit", async () => {
  for (const error of [Object.assign(new Error("timeout"),{name:"TimeoutError"}), null]) {
    let time = 0, calls = 0;
    const provider = createMarketData({now:() => time,fetchImpl:async () => { calls++; return calls === 1 ? ok(report(MINT)) : error ? Promise.reject(error) : fail(429); }});
    assert.equal((await provider.getSecurity(MINT)).status,"ok");
    time += 2 * 60 * 1000 + 1;
    const stale = await provider.getSecurity(MINT);
    assert.equal(stale.status,"stale");
    assert.equal(stale.lastError,error ? "provider_timeout" : "provider_rate_limited");
  }
});

test("returns explicit unavailable when RugCheck has no cached report", async () => {
  const security = await createMarketData({fetchImpl:async () => fail(404)}).getSecurity(MINT);
  assert.deepEqual([security.status,security.error,security.mint],["unavailable","report_or_pool_not_found",MINT]);
});

test("resolves the most liquid matching pool and requests the correct quote-side candles", async () => {
  const urls = [];
  const provider = createMarketData({fetchImpl:async url => {
    urls.push(String(url));
    if (urls.length === 1) return ok({data:[
      {attributes:{address:"bad",reserve_in_usd:"999999",volume_usd:{h24:"900000"}},relationships:{base_token:{data:{id:"solana_Other1111111111111111111111111111111111"}},quote_token:{data:{id:"solana_Other1111111111111111111111111111111111"}}}},
      ...poolList(MINT,"liquid-pool","quote").data,
    ]});
    return ok(candles([[20,2,3,1,2.5,4],[10,1,2,0.5,1.5,3]]));
  }});
  const result = await provider.getChart(MINT,"5m");
  assert.equal(result.poolAddress,"liquid-pool");
  assert.deepEqual(result.candles.map(item => item.time),[10,20]);
  const ohlcv = new URL(urls[1]);
  assert.equal(ohlcv.pathname.endsWith("/ohlcv/minute"),true);
  assert.equal(ohlcv.searchParams.get("aggregate"),"5");
  assert.equal(ohlcv.searchParams.get("token"),"quote");
});

test("returns empty unavailable history and rejects invalid mint/timeframe", async () => {
  let calls = 0;
  const provider = createMarketData({fetchImpl:async () => {calls++;return ok({data:[]});}});
  const empty = await provider.getChart(MINT,"1d");
  assert.deepEqual(empty.candles,[]);
  assert.equal(empty.unavailable,true);
  await assert.rejects(provider.getChart("nope","1d"), error => error.status === 400);
  await assert.rejects(provider.getChart(MINT,"3m"), error => error.code === "invalid_timeframe");
  assert.equal(calls,1);
});

test("caches charts and returns explicitly stale candles after provider outage", async () => {
  let time = 0, calls = 0;
  const provider = createMarketData({now:() => time,fetchImpl:async () => {
    calls++;
    if (calls === 1) return ok(poolList(MINT));
    if (calls === 2) return ok(candles([[10,1,2,0.5,1.5,3]]));
    throw new Error("offline");
  }});
  assert.equal((await provider.getChart(MINT,"1h")).candles.length,1);
  assert.equal((await provider.getChart(MINT,"1h")).stale,undefined);
  assert.equal(calls,2);
  time += 61 * 1000;
  const stale = await provider.getChart(MINT,"1h");
  assert.equal(stale.stale,true);
  assert.equal(stale.candles.length,1);
});

test("reports provider rate limiting and unavailable history without inventing candles", async () => {
  await assert.rejects(createMarketData({fetchImpl:async () => fail(429)}).getChart(MINT,"5m"), error => error.code === "provider_rate_limited" && error.status === 503);
});

test("integrates mocked provider data through the local HTTP routes", async t => {
  const provider = createMarketData({fetchImpl:async url => String(url).includes("/report") ? ok(report(MINT)) : String(url).includes("/pools?") ? ok(poolList(MINT)) : ok(candles([[42,1,2,0.5,1.5,8]]))});
  const app = express();
  mountMarketDataRoutes(app, provider);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const securityResponse = await fetch(`${base}/score/${MINT}/security`);
  const security = await securityResponse.json();
  assert.equal(securityResponse.status,200);
  assert.equal(security.security.status,"ok");
  assert.equal(security.security.mint,MINT);

  const chartResponse = await fetch(`${base}/chart/${MINT}?tf=5m`);
  const chart = await chartResponse.json();
  assert.equal(chartResponse.status,200);
  assert.equal(chart.timeframe,"5m");
  assert.deepEqual(chart.candles,[{time:42,open:1,high:2,low:0.5,close:1.5,volume:8}]);

  const invalidResponse = await fetch(`${base}/chart/not-a-mint?tf=5m`);
  assert.equal(invalidResponse.status,400);
  assert.equal((await invalidResponse.json()).error,"invalid_mint");
});
