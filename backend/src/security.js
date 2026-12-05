const finiteOrNull = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

export function normalizeRugCheckReport(report, checkedAt = new Date().toISOString()) {
  if (!report || typeof report !== "object" || typeof report.mint !== "string" || !report.mint) {
    throw new Error("RugCheck report is missing its mint address");
  }
  const token = report.token && typeof report.token === "object" ? report.token : {};
  const holders = Array.isArray(report.topHolders) ? report.topHolders : [];
  const topTen = holders.slice(0, 10);
  const topTenValues = topTen.map(holder => finiteOrNull(holder?.pct));
  const topHoldersPercentage = topTen.length && topTenValues.every(value => value !== null)
    ? Math.min(100, topTenValues.reduce((sum, value) => sum + value, 0)) : null;
  const rawExtensions = report.token_extensions ?? report.tokenExtensions ?? token.token_extensions ?? token.tokenExtensions ?? token.extensions;
  const tokenProgram = report.tokenProgram ? String(report.tokenProgram) : null;
  const classicTokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const tokenExtensionsKnown = rawExtensions !== null && rawExtensions !== undefined || tokenProgram === classicTokenProgram;
  const tokenExtensions = Array.isArray(rawExtensions)
    ? rawExtensions.map(value => String(value))
    : Object.entries(rawExtensions && typeof rawExtensions === "object" ? rawExtensions : {})
      .filter(([, value]) => value !== false && value !== null && value !== undefined)
      .map(([name]) => name);
  const risks = (Array.isArray(report.risks) ? report.risks : []).map(risk => ({
    name:String(risk?.name || "Unspecified risk"),
    level:String(risk?.level || "unknown").toLowerCase(),
    description:String(risk?.description || ""),
    score:finiteOrNull(risk?.score),
  }));
  const markets = (Array.isArray(report.markets) ? report.markets : []).map(market => ({
    marketType:market?.marketType ? String(market.marketType) : null,
    lpLockedPct:finiteOrNull(market?.lp?.lpLockedPct),
  }));
  return {
    status:"ok", source:"RugCheck", checkedAt, mint:report.mint,
    tokenProgram:report.tokenProgram ? String(report.tokenProgram) : null,
    mintAuthorityDisabled:hasOwn(token, "mintAuthority") ? token.mintAuthority === null : null,
    freezeAuthorityDisabled:hasOwn(token, "freezeAuthority") ? token.freezeAuthority === null : null,
    topHoldersPercentage,
    holderCount:finiteOrNull(report.totalHolders),
    liquidityUsd:finiteOrNull(report.totalMarketLiquidity),
    lpLockedPct:finiteOrNull(report.lpLockedPct),
    normalizedScore:finiteOrNull(report.score_normalised),
    rawScore:finiteOrNull(report.score),
    risks,
    tokenMetaMutable:typeof report.tokenMeta?.mutable === "boolean" ? report.tokenMeta.mutable : null,
    tokenExtensions,
    tokenExtensionsKnown,
    insiderNetworksDetected:finiteOrNull(report.graphInsidersDetected),
    insiderNetworkCount:Array.isArray(report.insiderNetworks) ? report.insiderNetworks.length : null,
    creatorTokenCount:Array.isArray(report.creatorTokens) ? report.creatorTokens.length : null,
    markets,
  };
}
