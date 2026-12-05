import test from "node:test";
import assert from "node:assert/strict";
import { createJupiterQuoteProvider, createTokenDecimalsProvider, createPaperExecutionService, quoteToPaperFill, WRAPPED_SOL_MINT, JupiterQuoteError } from "./jupiter-quotes.js";

const MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

test("requests a Jupiter v2 quote without a taker or transaction execution", async () => {
  let request;
  const provider = createJupiterQuoteProvider({ minIntervalMs:0, fetchImpl:async (url, options) => {
    request = { url:new URL(url), options };
    return { ok:true, json:async () => ({ inAmount:"100000000", outAmount:"2500000000", router:"metis", feeBps:10, transaction:null }) };
  } });
  const quote = await provider.getQuote({ inputMint:WRAPPED_SOL_MINT, outputMint:MINT, amount:"100000000" });
  assert.equal(request.url.pathname,"/swap/v2/order");
  assert.equal(request.url.searchParams.get("inputMint"),WRAPPED_SOL_MINT);
  assert.equal(request.url.searchParams.has("taker"),false);
  assert.equal(request.options.headers["x-api-key"],undefined);
  assert.equal(quote.quoteOnly,true);
  assert.equal(quote.outAmount,"2500000000");
});

test("adds the Jupiter API key only as a server-side request header", async () => {
  let headers;
  const provider = createJupiterQuoteProvider({ apiKey:"server-secret", minIntervalMs:0, fetchImpl:async (_url, options) => {
    headers=options.headers; return { ok:true, json:async()=>({ inAmount:"10", outAmount:"20", transaction:null }) };
  } });
  await provider.getQuote({ inputMint:"A", outputMint:"B", amount:"10" });
  assert.equal(headers["x-api-key"],"server-secret");
});

test("serializes keyless requests at the documented two-second interval", async () => {
  let clock=0, calls=0;
  const provider=createJupiterQuoteProvider({ now:()=>clock, sleep:async ms=>{clock+=ms;}, fetchImpl:async()=> {
    calls++; return {ok:true,json:async()=>({inAmount:"10",outAmount:"20",transaction:null})};
  }});
  await Promise.all([
    provider.getQuote({inputMint:"A",outputMint:"B",amount:"10"}),
    provider.getQuote({inputMint:"A",outputMint:"B",amount:"10"}),
  ]);
  assert.equal(calls,2);
  assert.equal(clock,2000);
});

test("maps buy quote atomic output into human token quantity and SOL execution price", () => {
  const fill=quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:6,quote:{inputMint:WRAPPED_SOL_MINT,outputMint:MINT,inAmount:"100000000",outAmount:"2500000000",feeBps:10,router:"metis",source:"Jupiter Swap API v2",quotedAt:"2026-12-05T12:00:00.000Z",requestId:"quote-123"}});
  assert.equal(fill.accepted,true);
  assert.equal(fill.quantity,2487.5);
  assert.ok(Math.abs(fill.executionPriceSol - (0.1 / 2487.5)) < 1e-12);
  assert.equal(fill.feeSol,null);
  assert.equal(fill.feeAccounting,"route_fees_in_quote; 50bps_slippage_simulated; network_fees_excluded");
  assert.equal(fill.model,"jupiter_swap_v2_quote");
  assert.equal(fill.quoteSource,"Jupiter Swap API v2");
  assert.equal(fill.quotedAt,"2026-12-05T12:00:00.000Z");
  assert.equal(fill.quoteId,"quote-123");
});

test("maps sell quote atomic output into net SOL proceeds", () => {
  const fill=quoteToPaperFill({side:"sell",quantity:2500,tokenMint:MINT,tokenDecimals:6,quote:{inputMint:MINT,outputMint:WRAPPED_SOL_MINT,inAmount:"2500000000",outAmount:"90000000",feeBps:10,router:"jupiterz"}});
  assert.equal(fill.accepted,true);
  assert.equal(fill.netProceedsSol,0.08955);
  assert.equal(fill.executionPriceSol,0.00003582);
});

test("rejects quotes when token decimals or requested input do not match", () => {
  assert.equal(quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:null,quote:{inputMint:WRAPPED_SOL_MINT,outputMint:MINT,inAmount:"100000000",outAmount:"1000"}}).accepted,false);
  assert.equal(quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:6,quote:{inputMint:WRAPPED_SOL_MINT,outputMint:MINT,inAmount:"1000000",outAmount:"1000"}}).accepted,false);
  assert.equal(quoteToPaperFill({side:"sell",quantity:1.23456789,tokenMint:MINT,tokenDecimals:6,quote:{inputMint:MINT,outputMint:WRAPPED_SOL_MINT,inAmount:"123456789",outAmount:"1000000"}}).accepted,false);
});

test("fails closed on provider throttling and malformed responses", async () => {
  const limited=createJupiterQuoteProvider({minIntervalMs:0,fetchImpl:async()=>({ok:false,status:429})});
  await assert.rejects(limited.getQuote({inputMint:"A",outputMint:"B",amount:"10"}), error=>error instanceof JupiterQuoteError && error.code==="jupiter_rate_limited");
  const malformed=createJupiterQuoteProvider({minIntervalMs:0,fetchImpl:async()=>({ok:true,json:async()=>({inAmount:"9",outAmount:"20"})})});
  await assert.rejects(malformed.getQuote({inputMint:"A",outputMint:"B",amount:"10"}), error=>error.code==="jupiter_invalid_quote");
});

test("rejects fractional token quantities that cannot be represented at mint decimals", () => {
  const fill=quoteToPaperFill({side:"sell",quantity:1.23456789,tokenMint:MINT,tokenDecimals:6,quote:{inputMint:MINT,outputMint:WRAPPED_SOL_MINT,inAmount:"1234568",outAmount:"1000000"}});
  assert.equal(fill.accepted,false);
});

test("rejects quote fills when either returned mint is missing", () => {\n  const fill=quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:6,quote:{inAmount:"100000000",outAmount:"2500000000"}});\n  assert.equal(fill.accepted,false);\n});\n\ntest("rejects a quote whose returned mint pair differs from the requested token", () => {
  const fill=quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:6,quote:{inputMint:WRAPPED_SOL_MINT,outputMint:MINT,
    inputMint:WRAPPED_SOL_MINT,outputMint:"DifferentMint",inAmount:"100000000",outAmount:"2500000000"
  }});
  assert.equal(fill.accepted,false);
});


test("uses BigInt for token atomic amounts above JavaScript safe integer range", () => {
  const fill=quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:9,quote:{inputMint:WRAPPED_SOL_MINT,outputMint:MINT,
    inAmount:"100000000",outAmount:"100000000000000000000"
  }});
  assert.equal(fill.accepted,true);
  assert.equal(fill.quantity,99500000000);
});

test("resolves mint decimals from Solana RPC and caches concurrent requests", async () => {
  let calls=0;
  const metadata=createTokenDecimalsProvider({fetchImpl:async (_url,options)=>{
    calls++;
    const request=JSON.parse(options.body);
    assert.equal(request.method,"getTokenSupply");
    assert.equal(request.params[0],MINT);
    return {ok:true,json:async()=>({jsonrpc:"2.0",id:request.id,result:{value:{amount:"1000",decimals:6,uiAmount:0.001,uiAmountString:"0.001"}}})};
  }});
  const [a,b]=await Promise.all([metadata.getTokenDecimals(MINT),metadata.getTokenDecimals(MINT)]);
  assert.equal(a,6); assert.equal(b,6); assert.equal(calls,1);
});

test("fails closed when Solana RPC cannot verify token decimals", async () => {
  const metadata=createTokenDecimalsProvider({fetchImpl:async()=>({ok:true,json:async()=>({error:{code:-32602,message:"Invalid param"}})})});
  await assert.rejects(metadata.getTokenDecimals(MINT),error=>error.code==="token_decimals_unavailable");
});

test("paper execution service requests verified buy and sell quotes with exact atomic amounts", async () => {
  const calls=[];
  const now=()=>100000;
  const quoteProvider={getQuote:async request=>{
    calls.push(request);
    return {...request,inAmount:request.amount,outAmount:request.inputMint===WRAPPED_SOL_MINT?"2500000000":"90000000",quotedAt:new Date(now()).toISOString(),transaction:null};
  }};
  const metadata={getTokenDecimals:async()=>6};
  const service=createPaperExecutionService({quoteProvider,tokenMetadata:metadata,now});
  const buy=await service.prepareBuy({mint:MINT,amountSol:0.1});
  assert.equal(buy.accepted,true); assert.equal(buy.quantity,2487.5);
  const sell=await service.prepareSell({mint:MINT,quantity:2500});
  assert.equal(sell.accepted,true); assert.equal(sell.netProceedsSol,0.08955);
  assert.equal(calls[0].amount,"100000000");
  assert.equal(calls[1].amount,"2500000000");
});

test("paper execution service rejects stale quotes and provider errors without fallback", async () => {
  const now=()=>100000;
  const staleProvider={getQuote:async request=>({...request,inAmount:request.amount,outAmount:"1000",quotedAt:new Date(now()-20000).toISOString()})};
  const metadata={getTokenDecimals:async()=>6};
  const stale=createPaperExecutionService({quoteProvider:staleProvider,tokenMetadata:metadata,now});
  assert.equal((await stale.prepareBuy({mint:MINT,amountSol:0.1})).accepted,false);
  const unavailable=createPaperExecutionService({quoteProvider:{getQuote:async()=>{throw new JupiterQuoteError("jupiter_rate_limited");}},tokenMetadata:metadata,now});
  const rejected=await unavailable.prepareBuy({mint:MINT,amountSol:0.1});
  assert.equal(rejected.accepted,false); assert.equal(rejected.reason,"jupiter_rate_limited");
});


test("fails closed for mint decimals beyond the paper position precision", async () => {
  const fill=quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:10,quote:{inputMint:WRAPPED_SOL_MINT,outputMint:MINT,inAmount:"100000000",outAmount:"1000"}});
  assert.equal(fill.accepted,false);
  const metadata=createTokenDecimalsProvider({fetchImpl:async()=>({ok:true,json:async()=>({result:{value:{decimals:10}}})})});
  await assert.rejects(metadata.getTokenDecimals(MINT),error=>error.code==="token_decimals_unavailable");
});
