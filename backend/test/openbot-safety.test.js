import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyDeliveryResult,
  isCurrentDeliveryAttempt,
  isLeaseCurrent,
  isLeaseExpired,
  parseAgentVote,
  validateAgentRoster,
} from "../src/openbot-safety.js";

const agents = [
  { id: "agent-a", name: "Scout", role: "scout" },
  { id: "agent-b", name: "Risk", role: "risk_manager" },
  { id: "agent-c", name: "Execution", role: "execution_trader" },
];
const messages = agents.map(agent => ({
  agentId: agent.id, agentName: agent.name, role: agent.role, status: "completed",
}));

test("accepts a complete roster and returns canonical agent order", () => {
  const result = validateAgentRoster([...messages].reverse(), agents);
  assert.equal(result.ok, true);
  assert.deepEqual(result.ordered.map(item => item.agentId), agents.map(agent => agent.id));
});

test("rejects missing, duplicate, unexpected, and spoofed specialist identities", () => {
  assert.equal(validateAgentRoster(messages.slice(1), agents).ok, false);
  assert.equal(validateAgentRoster([...messages, messages[0]], agents).ok, false);
  assert.equal(validateAgentRoster([messages[0], messages[1], { ...messages[2], agentId: "agent-evil" }], agents).ok, false);
  assert.equal(validateAgentRoster([messages[0], messages[1], { ...messages[2], role: "risk_manager" }], agents).ok, false);
  assert.equal(validateAgentRoster([messages[0], messages[1], { ...messages[2], agentName: "Jarvis" }], agents).ok, false);
});

test("parses only complete, bounded agent votes", () => {
  assert.deepEqual(parseAgentVote('{"decision":"buy","confidence":80,"reason":"Good liquidity"}'), {
    recommendation: "BUY", confidence: 80, findings: "Good liquidity",
  });
  for (const invalid of [null, "", "not json", '{"decision":"BUY","confidence":101,"reason":"x"}',
    '{"decision":"MAYBE","confidence":50,"reason":"x"}', '{"decision":"BUY","confidence":50}']) {
    assert.equal(parseAgentVote(invalid), null);
  }
});

test("reclaims expired or malformed leases but not active leases", () => {
  const now = 1_800_000_000_000;
  assert.equal(isLeaseExpired(new Date(now - 1).toISOString(), now), true);
  assert.equal(isLeaseExpired("not-a-date", now), true);
  assert.equal(isLeaseExpired(null, now), true);
  assert.equal(isLeaseExpired(new Date(now + 1).toISOString(), now), false);
  assert.equal(isLeaseCurrent(new Date(now + 1).toISOString(), now), true);
  assert.equal(isLeaseCurrent("not-a-date", now), false);
});

test("accepts only the current integer delivery attempt", () => {
  const message = { attempts: 2 };
  assert.equal(isCurrentDeliveryAttempt(message, 2), true);
  assert.equal(isCurrentDeliveryAttempt(message, 1), false);
  assert.equal(isCurrentDeliveryAttempt(message, "2"), false);
  assert.equal(isCurrentDeliveryAttempt(message, undefined), false);
});

test("accepts a correlated late response after a retry lease advances, but rejects mismatches", () => {
  const message = { id:"m1", status:"queued", attempts:3, clientMessageId:"client-1", deliveryId:"delivery-1", answer:null };
  const late = { status:"completed", attempts:1, clientMessageId:"client-1", deliveryId:"delivery-1", answer:"recovered" };
  assert.equal(classifyDeliveryResult(message, late), "accept");
  assert.equal(classifyDeliveryResult(message, { ...late, deliveryId:"other" }), "reject");
  assert.equal(classifyDeliveryResult(message, { ...late, clientMessageId:"other" }), "reject");
  assert.equal(classifyDeliveryResult({ ...message, status:"failed" }, late), "reject");
});

test("accepts exact duplicate completion idempotently and validates active leases", () => {
  const completed = { status:"completed", attempts:1, clientMessageId:"client-1", deliveryId:"delivery-1", answer:"answer" };
  const same = { status:"completed", attempts:1, clientMessageId:"client-1", deliveryId:"delivery-1", answer:"answer" };
  assert.equal(classifyDeliveryResult(completed, same), "duplicate");
  assert.equal(classifyDeliveryResult(completed, { ...same, answer:"different" }), "reject");
  const now = 1_800_000_000_000;
  const active = { ...completed, status:"sending", leaseUntil:new Date(now + 1000).toISOString() };
  assert.equal(classifyDeliveryResult(active, { ...same, status:"completed" }, now), "accept");
  assert.equal(classifyDeliveryResult({ ...active, leaseUntil:new Date(now - 1000).toISOString() }, same, now), "accept");
});
