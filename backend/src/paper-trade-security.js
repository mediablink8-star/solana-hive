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

  const holders = report?.topHoldersPercentage === null || report?.topHoldersPercentage === undefined || report?.topHoldersPercentage === ""
    ? NaN : Number(report.topHoldersPercentage);
  if (!Number.isFinite(holders) || holders < 0 || holders > 100) blockedReasons.push("Top-holder concentration could not be verified or is out of range");
  else if (holders >= 70) blockedReasons.push("Top ten holders control at least 70% of supply");

  const marketValues = Array.isArray(report?.markets) ? report.markets.map(market => market?.lpLockedPct) : [];
  const lpMarketUnknown = marketValues.some(value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100);
  const lpLocks = marketValues.filter(value => value !== null && value !== undefined && value !== "").map(Number).filter(Number.isFinite);
  const overallLpLocked = report?.lpLockedPct === null || report?.lpLockedPct === undefined || report?.lpLockedPct === ""
    ? NaN : Number(report.lpLockedPct);
  if (Number.isFinite(overallLpLocked)) lpLocks.push(overallLpLocked);
  if (!lpLocks.length || lpLocks.some(value => value < 0 || value > 100)) {
    blockedReasons.push("Liquidity-pool lock status could not be verified or is out of range");
  } else if (lpMarketUnknown) {
    blockedReasons.push("LP lock coverage is incomplete across reported markets");
  } else if (Math.min(...lpLocks) < 50) {
    blockedReasons.push("At least one reported market has less than 50% of LP tokens locked");
  }

  const normalizedScore = report?.normalizedScore === null || report?.normalizedScore === undefined || report?.normalizedScore === ""
    ? NaN : Number(report.normalizedScore);
  if (!Number.isFinite(normalizedScore) || normalizedScore < 0 || normalizedScore > 100) {
    blockedReasons.push("RugCheck normalized risk score is unavailable or out of range");
  } else if (normalizedScore >= 70) {
    blockedReasons.push("RugCheck normalized risk score is 70 or higher");
  }

  const insiderCounts = [report?.insiderNetworksDetected, report?.insiderNetworkCount]
    .filter(value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)))
    .map(Number);
  const insiderCount = insiderCounts.length ? Math.max(...insiderCounts) : NaN;
  if (!Number.isFinite(insiderCount) || insiderCount < 0) blockedReasons.push("Insider-network analysis could not be verified");
  else if (insiderCount > 0) blockedReasons.push("RugCheck detected insider wallet networks");

  const risks = Array.isArray(report?.risks) ? report.risks : [];
  if (!Array.isArray(report?.risks)) blockedReasons.push("RugCheck risk findings are missing or malformed");
  const highRisk = risks.filter(risk => HIGH_RISK_LEVELS.has(String(risk?.level || "").toLowerCase()));
  if (highRisk.length) blockedReasons.push("RugCheck reported high-severity risks: " + highRisk.map(risk => String(risk.name || "unnamed risk")).slice(0, 3).join(", "));

  const extensions = Array.isArray(report?.tokenExtensions) ? report.tokenExtensions : [];
  if (!Array.isArray(report?.tokenExtensions) || report?.tokenExtensionsKnown === false) blockedReasons.push("Token extension analysis is missing or malformed");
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
      tokenExtensionsKnown:report?.tokenExtensionsKnown ?? Array.isArray(report?.tokenExtensions),
    },
  };
}
