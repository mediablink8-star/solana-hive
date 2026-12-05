import test from "node:test";
import assert from "node:assert/strict";
import { createJupiterQuoteProvider, quoteToPaperFill, WRAPPED_SOL_MINT, JupiterQuoteError } from "./jupiter-quotes.js";

const MINT = "TokenMint111111111111111111111111111111111111";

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
  const fill=quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:6,quote:{inAmount:"100000000",outAmount:"2500000000",feeBps:10,router:"metis"}});
  assert.equal(fill.accepted,true);
  assert.equal(fill.quantity,2500);
  assert.equal(fill.executionPriceSol,0.00004);
  assert.equal(fill.feeSol,null);
  assert.equal(fill.feeAccounting,"included_in_jupiter_quote");
  assert.equal(fill.model,"jupiter_swap_v2_quote");
});

test("maps sell quote atomic output into net SOL proceeds", () => {
  const fill=quoteToPaperFill({side:"sell",quantity:2500,tokenMint:MINT,tokenDecimals:6,quote:{inAmount:"2500000000",outAmount:"90000000",feeBps:10,router:"jupiterz"}});
  assert.equal(fill.accepted,true);
  assert.equal(fill.netProceedsSol,0.09);
  assert.equal(fill.executionPriceSol,0.000036);
});

test("rejects quotes when token decimals or requested input do not match", () => {
  assert.equal(quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:null,quote:{inAmount:"100000000",outAmount:"1000"}}).accepted,false);
  assert.equal(quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:6,quote:{inAmount:"1000000",outAmount:"1000"}}).accepted,false);
  assert.equal(quoteToPaperFill({side:"sell",quantity:1.23456789,tokenMint:MINT,tokenDecimals:6,quote:{inAmount:"123456789",outAmount:"1000000"}}).accepted,false);
});

test("fails closed on provider throttling and malformed responses", async () => {
  const limited=createJupiterQuoteProvider({minIntervalMs:0,fetchImpl:async()=>({ok:false,status:429})});
  await assert.rejects(limited.getQuote({inputMint:"A",outputMint:"B",amount:"10"}), error=>error instanceof JupiterQuoteError && error.code==="jupiter_rate_limited");
  const malformed=createJupiterQuoteProvider({minIntervalMs:0,fetchImpl:async()=>({ok:true,json:async()=>({inAmount:"9",outAmount:"20"})})});
  await assert.rejects(malformed.getQuote({inputMint:"A",outputMint:"B",amount:"10"}), error=>error.code==="jupiter_invalid_quote");
});

test("rejects fractional token quantities that cannot be represented at mint decimals", () => {
  const fill=quoteToPaperFill({side:"sell",quantity:1.23456789,tokenMint:MINT,tokenDecimals:6,quote:{inAmount:"1234568",outAmount:"1000000"}});
  assert.equal(fill.accepted,false);
});

test("rejects a quote whose returned mint pair differs from the requested token", () => {
  const fill=quoteToPaperFill({side:"buy",amountSol:0.1,tokenMint:MINT,tokenDecimals:6,quote:{
    inputMint:WRAPPED_SOL_MINT,outputMint:"DifferentMint",inAmount:"100000000",outAmount:"2500000000"
  }});
  assert.equal(fill.accepted,false);
});
