const DEFAULT_BASE_SLIPPAGE = 0.005;
const DEFAULT_FEE_RATE = 0.0025;
const DEFAULT_MAX_IMPACT = 0.05;
const finitePositive = value => Number.isFinite(Number(value)) && Number(value) > 0;

export function estimatePaperFill({ side, amountSol, quantity, marketPriceSol, liquidityUsd, solUsd, baseSlippageRate = DEFAULT_BASE_SLIPPAGE, feeRate = DEFAULT_FEE_RATE, maxPriceImpactRate = DEFAULT_MAX_IMPACT }) {
  if (side !== "buy" && side !== "sell") return { accepted:false, reason:"Unsupported paper execution side" };
  if (!finitePositive(marketPriceSol) || !finitePositive(liquidityUsd) || !finitePositive(solUsd)) {
    return { accepted:false, reason:"A fresh price, positive USD liquidity, and SOL/USD reference are required to estimate execution" };
  }
  if (!Number.isFinite(baseSlippageRate) || baseSlippageRate < 0 || !Number.isFinite(feeRate) || feeRate < 0
    || !Number.isFinite(maxPriceImpactRate) || maxPriceImpactRate <= 0 || maxPriceImpactRate >= 1) {
    return { accepted:false, reason:"Invalid paper execution cost configuration" };
  }
  const orderSol = side === "buy" ? Number(amountSol) : Number(quantity) * Number(marketPriceSol);
  if (!finitePositive(orderSol)) return { accepted:false, reason:side === "buy" ? "Buy amount must be positive" : "Sell quantity must be positive" };
  const notionalUsd = orderSol * Number(solUsd);
  const priceImpactRate = notionalUsd / (2 * Number(liquidityUsd));
  if (!Number.isFinite(priceImpactRate) || priceImpactRate > maxPriceImpactRate) {
    return { accepted:false, reason:`Estimated price impact exceeds the ${(maxPriceImpactRate * 100).toFixed(2)}% paper-trading limit`,
      notionalUsd, liquidityUsd:Number(liquidityUsd), priceImpactRate:Number.isFinite(priceImpactRate) ? priceImpactRate : null, maxPriceImpactRate };
  }
  const totalSlippageRate = baseSlippageRate + priceImpactRate;
  if (totalSlippageRate >= 1) return { accepted:false, reason:"Estimated execution cost is not viable", priceImpactRate };
  const executionPriceSol = Number(marketPriceSol) * (side === "buy" ? 1 + totalSlippageRate : 1 - totalSlippageRate);
  const grossSol = side === "buy" ? Number(amountSol) : Number(quantity) * executionPriceSol;
  const feeSol = side === "buy" ? Number(amountSol) * feeRate : grossSol * feeRate;
  const fillQuantity = side === "buy" ? (Number(amountSol) - feeSol) / executionPriceSol : Number(quantity);
  const netProceedsSol = side === "sell" ? grossSol - feeSol : null;
  if (!finitePositive(executionPriceSol) || !finitePositive(fillQuantity) || !Number.isFinite(feeSol) || (side === "sell" && !(netProceedsSol > 0))) {
    return { accepted:false, reason:"Paper execution estimate produced an invalid fill" };
  }
  return { accepted:true, side, marketPriceSol:Number(marketPriceSol), executionPriceSol, quantity:fillQuantity, grossSol, netProceedsSol, feeSol,
    notionalUsd, liquidityUsd:Number(liquidityUsd), baseSlippageRate, priceImpactRate, totalSlippageRate, feeRate,
    model:"linear_liquidity_impact_estimate", disclaimer:"Approximation only; not a routed AMM quote or guaranteed fill." };
}
