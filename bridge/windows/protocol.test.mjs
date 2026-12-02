import test from "node:test";
import assert from "node:assert/strict";
import { parseJsonObject, validateSpecialistVote, validateCoordinatorDecision } from "./protocol.mjs";

const scout = { name:"Token Scout", role:"token_scout" };
const vote = {
  agent:"Token Scout", role:"token_scout", recommendation:"HOLD", confidence:72,
  findings:"The supplied market snapshot is incomplete.",
  evidence:["Holder distribution unavailable in task snapshot."],
  riskFlags:["Holder distribution not verified."]
};

test("parses plain and fenced JSON", () => {
  assert.deepEqual(parseJsonObject('{"x":1}'), { x:1 });
  const fence = String.fromCharCode(96).repeat(3);
  assert.deepEqual(parseJsonObject(fence + "json\n{\"x\":1}\n" + fence), { x:1 });
  assert.deepEqual(parseJsonObject('Answer:\n{"x":1}\nThanks'), { x:1 });
});
test("rejects malformed agent JSON", () => assert.throws(() => parseJsonObject("not json"), /JSON object/));
test("normalizes valid specialist vote to configured identity", () => {
  const result = validateSpecialistVote(vote, scout);
  assert.equal(result.agent, "Token Scout");
  assert.equal(result.role, "token_scout");
  assert.equal(result.recommendation, "HOLD");
});
test("rejects role mismatch and empty evidence", () => {
  assert.throws(() => validateSpecialistVote({ ...vote, role:"risk_manager" }, scout), /wrong role/);
  assert.throws(() => validateSpecialistVote({ ...vote, evidence:[] }, scout), /evidence/);
});
test("forces non-BUY decision to zero trade size", () => {
  const result = validateCoordinatorDecision({ recommendation:"HOLD", confidence:81, rationale:"Evidence is insufficient.", proposedTradeSol:0.25 });
  assert.equal(result.proposedTradeSol, 0);
});
test("rejects invalid coordinator output", () => {
  assert.throws(() => validateCoordinatorDecision({ recommendation:"BUY", confidence:101, rationale:"Invalid confidence.", proposedTradeSol:0.1 }), /confidence/);
});
