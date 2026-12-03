export function parseAgentVote(answer) {
  if (typeof answer !== "string") return null;
  try {
    const value = JSON.parse(answer.trim());
    const recommendation = String(value.recommendation || value.decision || "").toUpperCase();
    const confidence = Number(value.confidence);
    const findings = String(value.findings || value.reason || "").trim();
    if (!["BUY", "HOLD", "REJECT"].includes(recommendation) ||
        !Number.isFinite(confidence) || confidence < 0 || confidence > 100 || !findings) return null;
    return { recommendation, confidence, findings: findings.slice(0, 2000) };
  } catch {
    return null;
  }
}

export function validateAgentRoster(messages, expectedAgents) {
  if (!Array.isArray(messages) || messages.length !== expectedAgents.length) {
    return { ok: false, error: "Specialist roster mismatch: expected exactly nine specialist messages." };
  }
  const byId = new Map();
  for (const item of messages) {
    const expected = expectedAgents.find(agent => agent.id === item.agentId);
    if (!expected || item.role !== expected.role || item.agentName !== expected.name || byId.has(item.agentId)) {
      return { ok: false, error: "Specialist identity mismatch or duplicate response detected." };
    }
    byId.set(item.agentId, item);
  }
  if (expectedAgents.some(agent => !byId.has(agent.id))) {
    return { ok: false, error: "A required specialist response is missing." };
  }
  return { ok: true, ordered: expectedAgents.map(agent => byId.get(agent.id)) };
}

export function isLeaseExpired(leaseUntil, currentTime = Date.now()) {
  const expiry = Date.parse(leaseUntil || "");
  return !Number.isFinite(expiry) || expiry <= currentTime;
}

export function isLeaseCurrent(leaseUntil, currentTime = Date.now()) {
  const expiry = Date.parse(leaseUntil || "");
  return Number.isFinite(expiry) && expiry > currentTime;
}

export function isCurrentDeliveryAttempt(message, attempts) {
  return Number.isInteger(attempts) && attempts === message?.attempts;
}
