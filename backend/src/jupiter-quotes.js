const JUPITER_ORDER_URL = "https://api.jup.ag/swap/v2/order";
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
const LAMPORTS_PER_SOL = 1_000_000_000;
const SIMULATED_SLIPPAGE_BPS = 50;
const BPS_DENOMINATOR = 10_000n;

export class JupiterQuoteError extends Error {
  constructor(code, status = 503) {
    super(code);
    this.name = "JupiterQuoteError";
    this.code = code;
    this.status = status;
  }
}

function positive(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}
function atomicInteger(value) {
  try { const parsed = BigInt(String(value)); return parsed > 0n ? parsed : null; }
  catch { return null; }
}

function toAtomicUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18 || !positive(value)) return null;
  const numericValue = Number(value);
  const fixed = numericValue.toFixed(decimals);
  if (Math.abs(Number(fixed) - numericValue) > Math.max(1e-12, Math.abs(numericValue) * 1e-12)) return null;
  const [whole, fraction = ""] = fixed.split(".");
  try {
    const atomic = BigInt(whole + fraction.padEnd(decimals, "0"));
    return atomic > 0n ? String(atomic) : null;
  } catch { return null; }
}

export function quoteToPaperFill({ side, quote, amountSol, quantity, tokenDecimals, tokenMint }) {
  if (side !== "buy" && side !== "sell") return { accepted:false, reason:"Unsupported Jupiter paper execution side" };
  if (!quote || typeof quote !== "object" || !atomicInteger(quote.inAmount) || !atomicInteger(quote.outAmount)) {
    return { accepted:false, reason:"Jupiter returned an invalid quote amount" };
  }
  if (typeof tokenMint !== "string" || !tokenMint || !Number.isInteger(tokenDecimals) || tokenDecimals < 0 || tokenDecimals > 9) {
    return { accepted:false, reason:"Token mint and verified token decimals are required for Jupiter quote accounting" };
  }
  const expectedInputMint = side === "buy" ? WRAPPED_SOL_MINT : tokenMint;
  const expectedOutputMint = side === "buy" ? tokenMint : WRAPPED_SOL_MINT;
  if ((quote.inputMint && quote.inputMint !== expectedInputMint) || (quote.outputMint && quote.outputMint !== expectedOutputMint)) {
    return { accepted:false, reason:"Jupiter quote token pair does not match the requested trade" };
  }
  const inAmount = atomicInteger(quote.inAmount);
  const outAmount = atomicInteger(quote.outAmount);

  if (side === "buy") {
    if (!positive(amountSol)) return { accepted:false, reason:"Buy amount must be positive" };
    const expectedLamports = Math.round(Number(amountSol) * LAMPORTS_PER_SOL);
    if (!Number.isSafeInteger(expectedLamports) || inAmount !== BigInt(expectedLamports)) return { accepted:false, reason:"Jupiter quote input does not match the requested SOL amount" };
    const simulatedOutput = outAmount * BigInt(10_000 - SIMULATED_SLIPPAGE_BPS) / BPS_DENOMINATOR;
    const filledQuantity = Number(simulatedOutput) / (10 ** tokenDecimals);
    if (!positive(filledQuantity)) return { accepted:false, reason:"Jupiter quote produced an invalid token quantity" };
    const executionPriceSol = Number(amountSol) / filledQuantity;
    return { accepted:true, side, quantity:filledQuantity, executionPriceSol, grossSol:Number(amountSol), netProceedsSol:null,
      feeSol:null, feeAccounting:"route_fees_in_quote; 50bps_slippage_simulated; network_fees_excluded", simulatedSlippageBps:SIMULATED_SLIPPAGE_BPS, simulatedOutputAtomic:String(simulatedOutput), quoteInputAtomic:String(quote.inAmount), quoteOutputAtomic:String(quote.outAmount),
      quoteFeeBps:Number.isFinite(Number(quote.feeBps)) ? Number(quote.feeBps) : null,
      priceImpact:quote.priceImpact ?? quote.priceImpactPct ?? null, router:quote.router || "unknown",
      model:"jupiter_swap_v2_quote", quoteOnly:true, quoteSource:quote.source || "Jupiter Swap API v2", quotedAt:quote.quotedAt || null, quoteId:quote.requestId || quote.quoteId || null, disclaimer:"A live route quote, not a guaranteed fill; no transaction is signed or submitted." };
  }

  if (!positive(quantity)) return { accepted:false, reason:"Sell quantity must be positive" };
  const expectedTokenAtomic = toAtomicUnits(quantity, tokenDecimals);
  if (!expectedTokenAtomic || inAmount !== BigInt(expectedTokenAtomic)) return { accepted:false, reason:"Jupiter quote input does not match the requested token quantity" };
  const simulatedOutput = outAmount * BigInt(10_000 - SIMULATED_SLIPPAGE_BPS) / BPS_DENOMINATOR;
  const proceeds = Number(simulatedOutput) / LAMPORTS_PER_SOL;
  if (!positive(proceeds)) return { accepted:false, reason:"Jupiter quote produced invalid SOL proceeds" };
  return { accepted:true, side, quantity:Number(quantity), executionPriceSol:proceeds / Number(quantity),
    grossSol:null, netProceedsSol:proceeds, feeSol:null, feeAccounting:"route_fees_in_quote; 50bps_slippage_simulated; network_fees_excluded", simulatedSlippageBps:SIMULATED_SLIPPAGE_BPS, simulatedOutputAtomic:String(simulatedOutput), quoteInputAtomic:String(quote.inAmount),
    quoteOutputAtomic:String(quote.outAmount), quoteFeeBps:Number.isFinite(Number(quote.feeBps)) ? Number(quote.feeBps) : null,
    priceImpact:quote.priceImpact ?? quote.priceImpactPct ?? null, router:quote.router || "unknown",
    model:"jupiter_swap_v2_quote", quoteOnly:true, quoteSource:quote.source || "Jupiter Swap API v2", quotedAt:quote.quotedAt || null, quoteId:quote.requestId || quote.quoteId || null, disclaimer:"A live route quote, not a guaranteed fill; no transaction is signed or submitted." };
}

export function createJupiterQuoteProvider({ fetchImpl = globalThis.fetch, apiKey = "", baseUrl = JUPITER_ORDER_URL,
  timeoutMs = 8000, minIntervalMs = apiKey ? 1000 : 2000, now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required");
  if (!Number.isFinite(minIntervalMs) || minIntervalMs < 0) throw new TypeError("Jupiter minimum request interval must be non-negative");
  let nextAllowedAt = 0;
  let queue = Promise.resolve();

  async function getQuote({ inputMint, outputMint, amount }) {
    if (typeof inputMint !== "string" || !inputMint || typeof outputMint !== "string" || !outputMint || inputMint === outputMint) {
      throw new JupiterQuoteError("invalid_quote_mints", 400);
    }
    if (!/^\d+$/.test(String(amount)) || !atomicInteger(amount)) {
      throw new JupiterQuoteError("invalid_quote_amount", 400);
    }
    const task = queue.then(async () => {
      const waitMs = Math.max(0, nextAllowedAt - now());
      if (waitMs > 0) await sleep(waitMs);
      nextAllowedAt = now() + minIntervalMs;
      const url = new URL(baseUrl);
      url.searchParams.set("inputMint", inputMint);
      url.searchParams.set("outputMint", outputMint);
      url.searchParams.set("amount", String(amount));
      let response;
      try {
        const headers = { Accept:"application/json" };
        if (apiKey) headers["x-api-key"] = apiKey;
        response = await fetchImpl(url.toString(), { headers, signal:AbortSignal.timeout(timeoutMs) });
      } catch (error) {
        throw new JupiterQuoteError(error?.name === "TimeoutError" || error?.name === "AbortError" ? "jupiter_timeout" : "jupiter_unavailable", 503);
      }
      if (!response.ok) {
        if (response.status === 429) throw new JupiterQuoteError("jupiter_rate_limited", 503);
        if (response.status === 400) throw new JupiterQuoteError("jupiter_quote_rejected", 422);
        throw new JupiterQuoteError("jupiter_unavailable", 503);
      }
      let quote;
      try { quote = await response.json(); }
      catch { throw new JupiterQuoteError("jupiter_malformed_response", 502); }
      if (!quote || typeof quote !== "object" || !atomicInteger(quote.inAmount) || !atomicInteger(quote.outAmount)
        || String(quote.inAmount) !== String(amount)) throw new JupiterQuoteError("jupiter_invalid_quote", 502);
      if (quote.errorCode || quote.errorMessage || quote.transaction && quote.transaction !== null) {
        throw new JupiterQuoteError("jupiter_quote_not_quote_only", 502);
      }
      return { ...quote, quotedAt:new Date(now()).toISOString(), source:"Jupiter Swap API v2", quoteOnly:true };
    });
    queue = task.catch(() => {});
    return task;
  }

  return { getQuote };
}


export function createTokenDecimalsProvider({ rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
  fetchImpl = globalThis.fetch, timeoutMs = 8000, now = Date.now, cacheTtlMs = 10 * 60 * 1000 } = {}) {
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required");
  const cache = new Map();
  async function getTokenDecimals(mint) {
    if (typeof mint !== "string" || mint.length < 32 || mint.length > 44 || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(mint)) {
      throw new JupiterQuoteError("invalid_token_mint", 400);
    }
    const cached = cache.get(mint);
    if (cached && cached.expiresAt > now()) return cached.promise || cached.decimals;
    const pending = (async () => {
      let response;
      try {
        response = await fetchImpl(rpcUrl, {
          method:"POST",
          headers:{ "content-type":"application/json", accept:"application/json" },
          body:JSON.stringify({ jsonrpc:"2.0", id:"solana-hive-token-decimals", method:"getTokenSupply", params:[mint,{ commitment:"confirmed" }] }),
          signal:AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        throw new JupiterQuoteError(error?.name === "TimeoutError" || error?.name === "AbortError" ? "solana_rpc_timeout" : "solana_rpc_unavailable", 503);
      }
      if (!response.ok) throw new JupiterQuoteError("solana_rpc_unavailable", 503);
      let payload;
      try { payload = await response.json(); }
      catch { throw new JupiterQuoteError("solana_rpc_malformed_response", 502); }
      if (payload?.error || !Number.isInteger(payload?.result?.value?.decimals)
        || payload.result.value.decimals < 0 || payload.result.value.decimals > 9) {
        throw new JupiterQuoteError("token_decimals_unavailable", 503);
      }
      const decimals = payload.result.value.decimals;
      cache.set(mint, { decimals, expiresAt:now() + cacheTtlMs });
      return decimals;
    })();
    cache.set(mint, { promise:pending, expiresAt:now() + cacheTtlMs });
    try { return await pending; }
    catch (error) { cache.delete(mint); throw error; }
  }
  return { getTokenDecimals };
}

export function createPaperExecutionService({ quoteProvider, tokenMetadata, now = Date.now, maxQuoteAgeMs = 15000 } = {}) {
  if (!quoteProvider?.getQuote || !tokenMetadata?.getTokenDecimals) throw new TypeError("Jupiter quotes and verified token metadata providers are required");
  async function quoteFill({ side, mint, amountSol, quantity }) {
    try {
      const decimals = await tokenMetadata.getTokenDecimals(mint);
      const atomicAmount = side === "buy"
        ? String(Math.round(Number(amountSol) * LAMPORTS_PER_SOL))
        : toAtomicUnits(quantity, decimals);
      if (!atomicAmount || !atomicInteger(atomicAmount)) return { accepted:false, reason:"Requested order cannot be represented in token atomic units" };
      const quote = await quoteProvider.getQuote({
        inputMint:side === "buy" ? WRAPPED_SOL_MINT : mint,
        outputMint:side === "buy" ? mint : WRAPPED_SOL_MINT,
        amount:atomicAmount,
      });
      const quotedAt = Date.parse(quote.quotedAt || "");
      if (!Number.isFinite(quotedAt) || quotedAt > now() + 2000 || now() - quotedAt > maxQuoteAgeMs) {
        return { accepted:false, reason:"Jupiter execution quote is missing, future-dated, or stale" };
      }
      return quoteToPaperFill({ side, quote, amountSol, quantity, tokenDecimals:decimals, tokenMint:mint });
    } catch (error) {
      return { accepted:false, reason:error?.code || error?.message || "Jupiter execution quote unavailable", providerError:true };
    }
  }
  return {
    prepareBuy:({ mint, amountSol }) => quoteFill({ side:"buy", mint, amountSol }),
    prepareSell:({ mint, quantity }) => quoteFill({ side:"sell", mint, quantity }),
  };
}
