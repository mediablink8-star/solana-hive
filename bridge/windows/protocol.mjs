const ALLOWED = new Set(["BUY", "HOLD", "REJECT"]);
const ROLES = new Set(["token_scout","rug_detector","technical_analyst","social_intelligence","strategy_analyst","risk_manager","execution_trader","portfolio_manager"]);

export function parseJsonObject(text) {
  if (typeof text !== "string") throw new Error("Agent response was not text.");
  const fence = String.fromCharCode(96).repeat(3);
  const cleaned = text.trim().replace(new RegExp("^" + fence + "(?:json)?\\s*", "i"), "").replace(new RegExp("\\s*" + fence + "$", "i"), "").trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {}
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Agent response did not contain a JSON object.");
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch (error) {
    throw new Error("Agent returned malformed JSON: " + error.message);
  }
  throw new Error("Agent response was not a JSON object.");
}
export function validateSpecialistVote(value, agent) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(agent.name + " returned an invalid vote.");
  const role = String(value.role || "").toLowerCase();
  const recommendation = String(value.recommendation || "").toUpperCase();
  const confidence = Number(value.confidence);
  const findings = String(value.findings || value.rationale || "").trim();
  const evidence = Array.isArray(value.evidence) ? value.evidence.map(x => String(x).trim()).filter(Boolean).slice(0,20) : [];
  const riskFlags = Array.isArray(value.riskFlags) ? value.riskFlags.map(x => String(x).trim()).filter(Boolean).slice(0,30) : [];
  if (role !== agent.role) throw new Error(agent.name + " returned the wrong role.");
  if (!ALLOWED.has(recommendation)) throw new Error(agent.name + " returned an invalid recommendation.");
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 100) throw new Error(agent.name + " returned invalid confidence.");
  if (!findings || !evidence.length) throw new Error(agent.name + " must return findings and at least one evidence item.");
  return {
    agent:agent.name, role:agent.role, recommendation, confidence:Math.round(confidence),
    findings:findings.slice(0,4000), evidence:evidence.map(x => x.slice(0,500)),
    riskFlags:riskFlags.map(x => x.slice(0,300))
  };
}
export function validateCoordinatorDecision(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Jarvis returned an invalid decision.");
  const recommendation = String(value.recommendation || "").toUpperCase();
  const confidence = Number(value.confidence);
  const rationale = String(value.rationale || "").trim();
  let proposedTradeSol = Number(value.proposedTradeSol);
  if (!ALLOWED.has(recommendation)) throw new Error("Jarvis returned an invalid recommendation.");
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 100) throw new Error("Jarvis returned invalid confidence.");
  if (!rationale) throw new Error("Jarvis decision must include a rationale.");
  if (!Number.isFinite(proposedTradeSol) || proposedTradeSol < 0) throw new Error("Jarvis returned invalid proposedTradeSol.");
  if (recommendation !== "BUY") proposedTradeSol = 0;
  return { recommendation, confidence:Math.round(confidence), rationale:rationale.slice(0,5000), proposedTradeSol };
}
