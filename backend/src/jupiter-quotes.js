const JUPITER_ORDER_URL = "https://api.jup.ag/swap/v2/order";
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
const LAMPORTS_PER_SOL = 1_000_000_000;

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

function toAtomicUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18 || !positive(value)) return null;
  const scale = 10 ** decimals;
  const numericValue = Number(value);
  const atomic = Math.round(numericValue * scale);
  if (!Number.isSafeInteger(atomic) || atomic <= 0) return null;
  const normalized = atomic / scale;
  if (Math.abs(numericValue - normalized) > Math.max(1e-12, Math.abs(numericValue) * 1e-12)) return null;
  return String(atomic);
}

export function quoteToPaperFill({ side, quote, amountSol, quantity, tokenDecimals, tokenMint }) {
  if (side !== "buy" && side !== "sell") return { accepted:false, reason:"Unsupported Jupiter paper execution side" };
  if (!quote || typeof quote !== "object" || !positive(quote.inAmount) || !positive(quote.outAmount)) {
    return { accepted:false, reason:"Jupiter returned an invalid quote amount" };
  }
  if (typeof tokenMint !== "string" || !tokenMint || !Number.isInteger(tokenDecimals) || tokenDecimals < 0 || tokenDecimals > 18) {
    return { accepted:false, reason:"Token mint and verified token decimals are required for Jupiter quote accounting" };
  }
  const expectedInputMint = side === "buy" ? WRAPPED_SOL_MINT : tokenMint;
  const expectedOutputMint = side === "buy" ? tokenMint : WRAPPED_SOL_MINT;
  if ((quote.inputMint && quote.inputMint !== expectedInputMint) || (quote.outputMint && quote.outputMint !== expectedOutputMint)) {
    return { accepted:false, reason:"Jupiter quote token pair does not match the requested trade" };
  }
  const inAmount = Number(quote.inAmount);
  const outAmount = Number(quote.outAmount);
  if (!Number.isSafeInteger(inAmount) || !Number.isSafeInteger(outAmount)) return { accepted:false, reason:"Jupiter quote amounts exceed safe integer precision" };

  if (side === "buy") {
    if (!positive(amountSol)) return { accepted:false, reason:"Buy amount must be positive" };
    const expectedLamports = Math.round(Number(amountSol) * LAMPORTS_PER_SOL);
    if (!Number.isSafeInteger(expectedLamports) || inAmount !== expectedLamports) return { accepted:false, reason:"Jupiter quote input does not match the requested SOL amount" };
    const filledQuantity = outAmount / (10 ** tokenDecimals);
    if (!positive(filledQuantity)) return { accepted:false, reason:"Jupiter quote produced an invalid token quantity" };
    const executionPriceSol = Number(amountSol) / filledQuantity;
    return { accepted:true, side, quantity:filledQuantity, executionPriceSol, grossSol:Number(amountSol), netProceedsSol:null,
      feeSol:null, feeAccounting:"included_in_jupiter_quote", quoteInputAtomic:String(quote.inAmount), quoteOutputAtomic:String(quote.outAmount),
      quoteFeeBps:Number.isFinite(Number(quote.feeBps)) ? Number(quote.feeBps) : null,
      priceImpact:quote.priceImpact ?? quote.priceImpactPct ?? null, router:quote.router || "unknown",
      model:"jupiter_swap_v2_quote", quoteOnly:true, disclaimer:"A live route quote, not a guaranteed fill; no transaction is signed or submitted." };
  }

  if (!positive(quantity)) return { accepted:false, reason:"Sell quantity must be positive" };
  const expectedTokenAtomic = toAtomicUnits(quantity, tokenDecimals);
  if (!expectedTokenAtomic || inAmount !== Number(expectedTokenAtomic)) return { accepted:false, reason:"Jupiter quote input does not match the requested token quantity" };
  const proceeds = outAmount / LAMPORTS_PER_SOL;
  if (!positive(proceeds)) return { accepted:false, reason:"Jupiter quote produced invalid SOL proceeds" };
  return { accepted:true, side, quantity:Number(quantity), executionPriceSol:proceeds / Number(quantity),
    grossSol:null, netProceedsSol:proceeds, feeSol:null, feeAccounting:"included_in_jupiter_quote", quoteInputAtomic:String(quote.inAmount),
    quoteOutputAtomic:String(quote.outAmount), quoteFeeBps:Number.isFinite(Number(quote.feeBps)) ? Number(quote.feeBps) : null,
    priceImpact:quote.priceImpact ?? quote.priceImpactPct ?? null, router:quote.router || "unknown",
    model:"jupiter_swap_v2_quote", quoteOnly:true, disclaimer:"A live route quote, not a guaranteed fill; no transaction is signed or submitted." };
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
    if (!/^\\d+$/.test(String(amount)) || !positive(amount) || !Number.isSafeInteger(Number(amount))) {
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
      if (!quote || typeof quote !== "object" || !positive(quote.inAmount) || !positive(quote.outAmount)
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
