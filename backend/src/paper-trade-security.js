const HIGH_RISK_LEVELS = new Set(["high","critical","danger","dangerous","severe","very high"]);
const BLOCKED_EXTENSIONS = new Set(["permanentdelegate","transferhook","transferfeeconfig","nontransferable"]);

export function evaluatePaperTradeSecurity(report, { mint, now = Date.now(), maxAgeMs = 2 * 60 * 1000 } = {}) {
  const blockedReasons = [];
  if (!report || report.status !== "ok") blockedReasons.push("RugCheck report is unavailable or stale");
  if (report?.mint !== mint) blockedReasons.push("RugCheck report mint does not match the candidate");
  const checkedAt = Date.parse(report?.checkedAt || "");
  if (!Number.isFinite(checkedAt) || checkedAt > now + 30000 || now - checkedAt > maxAgeMs) {
    blockedReasons.push("RugCheck report is missing, future-dated, or older than 2 minutes");
  }
  if (report?.mintAuthorityDisabled !== true) blockedReasons.push("Mint authority is enabled or could not be verified as disabled");
  if (report?.freezeAuthorityDisabled !== true) blockedReasons.push("Freeze authority is enabled or could not be verified as disabled");
  const holders = report?.topHoldersPercentage === null || report?.topHoldersPercentage === undefined || report?.topHoldersPercentage === "" ? NaN : Number(report.topHoldersPercentage);
  if (!Number.isFinite(holders) || holders < 0 || holders > 100) blockedReasons.push("Top-holder concentration could not be verified");
  else if (holders >= 70) blockedReasons.push("Top ten holders control at least 70% of supply");
  const lpLocks = Array.isArray(report?.markets)
    ? report.markets.map(market => Number(market?.lpLockedPct)).filter(Number.isFinite)
    : [];
  if (!lpLocks.length || lpLocks.some(value => value < 0 || value > 100)) blockedReasons.push("Liquidity-pool lock status could not be verified");
  else if (Math.min(...lpLocks) < 50) blockedReasons.push("At least one reported market has less than 50% of LP tokens locked");
  const insiderCount = report?.insiderNetworksDetected === null || report?.insiderNetworksDetected === undefined || report?.insiderNetworksDetected === "" ? NaN : Number(report.insiderNetworksDetected);
  if (!Number.isFinite(insiderCount) || insiderCount < 0) blockedReasons.push("Insider-network analysis could not be verified");
  else if (insiderCount > 0) blockedReasons.push("RugCheck detected insider wallet networks");
  const highRisk = Array.isArray(report?.risks) ? report.risks.filter(risk => HIGH_RISK_LEVELS.has(String(risk?.level || "").toLowerCase())) : [];
  if (!Array.isArray(report?.risks)) blockedReasons.push("RugCheck risk findings are missing or malformed");
  if (!Array.isArray(report?.tokenExtensions)) blockedReasons.push("Token extension analysis is missing or malformed");
  if (highRisk.length) blockedReasons.push("RugCheck reported high-severity risks: " + highRisk.map(risk => String(risk.name || "unnamed risk")).slice(0, 3).join(", "));
  const extensions = Array.isArray(report?.tokenExtensions) ? report.tokenExtensions : [];
  const dangerousExtensions = extensions.filter(extension => BLOCKED_EXTENSIONS.has(String(extension).replace(/[^a-z0-9]/gi, "").toLowerCase()));
  if (dangerousExtensions.length) blockedReasons.push("Token has privileged or restrictive extensions: " + dangerousExtensions.join(", "));
  return {
    ok:blockedReasons.length === 0,
    mint,
    checkedAt:Number.isFinite(checkedAt) ? new Date(checkedAt).toISOString() : null,
    blockedReasons,
    evidence:{
      mintAuthorityDisabled:report?.mintAuthorityDisabled ?? null,
      freezeAuthorityDisabled:report?.freezeAuthorityDisabled ?? null,
      topHoldersPercentage:Number.isFinite(holders) ? holders : null,
      minLpLockedPct:lpLocks.length ? Math.min(...lpLocks) : null,
      normalizedScore:Number.isFinite(normalizedScore) ? normalizedScore : null,
      insiderNetworksDetected:Number.isFinite(insiderCount) ? insiderCount : null,
      highRiskFindings:highRisk.map(risk => String(risk.name || "unnamed risk")),
      tokenExtensions:extensions,
    },
  };
}
