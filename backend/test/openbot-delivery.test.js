import test from "node:test";
import assert from "node:assert/strict";
import { runOpenBotDelivery } from "../src/openbot-delivery.js";

const message = { id:"hive-1", attempts:1, clientMessageId:"solana-hive:req-1", agentId:"agent-scout" };
const noWait = async () => {};

test("successful receipt, poll and result retrieval completes once", async () => {
  const calls = [];
  const outcome = await runOpenBotDelivery(message, {
    submit: async item => { calls.push(["submit", item.clientMessageId]); return { deliveries:[{ id:"delivery-1" }] }; },
    rememberDelivery: async (_item, id) => calls.push(["remember", id]),
    poll: async (_item, id) => { calls.push(["poll", id]); return { status:"completed", answer:"safe answer" }; },
    result: async (_item, id, status, answer) => calls.push(["result", id, status, answer]),
    retry: async () => assert.fail("unexpected retry"), fail: async () => assert.fail("unexpected failure"), wait:noWait,
  });
  assert.equal(outcome, "completed");
  assert.deepEqual(calls, [["submit", message.clientMessageId], ["remember", "delivery-1"], ["poll", "delivery-1"], ["result", "delivery-1", "completed", "safe answer"]]);
});

test("uncertain submit timeout fails closed and never dispatches the same message again", async () => {
  let submitCount = 0;
  let retryCount = 0;
  const failures = [];
  const outcome = await runOpenBotDelivery(message, {
    beforeSubmit:async () => ({ startedAt:new Date().toISOString() }),
    submit:async () => { submitCount++; throw Object.assign(new Error("request timed out"), { transient:true }); },
    poll:async () => assert.fail("there is no delivery ID to poll"), rememberDelivery:async () => {}, result:async () => {},
    retry:async () => { retryCount++; },
    fail:async (_item, id, error) => failures.push({ id, ambiguousSubmission:error.ambiguousSubmission, message:error.message }), wait:noWait,
  });
  assert.equal(outcome, "failed");
  assert.equal(submitCount, 1);
  assert.equal(retryCount, 0);
  assert.equal(failures[0].id, null);
  assert.equal(failures[0].ambiguousSubmission, true);

  const nextClaim = { ...message, attempts:2, providerSubmissionStartedAt:new Date().toISOString() };
  await runOpenBotDelivery(nextClaim, {
    beforeSubmit:async () => assert.fail("must not begin a second submission"),
    submit:async () => { submitCount++; }, poll:async () => {}, rememberDelivery:async () => {}, result:async () => {},
    retry:async () => assert.fail("must not requeue an ambiguous submission"),
    fail:async (_item, id, error) => failures.push({ id, ambiguousSubmission:error.ambiguousSubmission, message:error.message }), wait:noWait,
  });
  assert.equal(submitCount, 1);
  assert.equal(failures.length, 2);
  assert.equal(failures[1].ambiguousSubmission, true);
});

test("poll timeout preserves delivery ID and never submits a duplicate", async () => {
  let submitCount = 0;
  let retryCount = 0;
  const outcome = await runOpenBotDelivery(message, {
    submit:async () => { submitCount++; return { deliveries:[{id:"delivery-2"}] }; },
    rememberDelivery:async () => {}, poll:async () => { throw Object.assign(new Error("timed out"), { transient:true }); },
    result:async () => assert.fail("no result expected"), retry:async () => { retryCount++; },
    fail:async () => assert.fail("timeout must stay recoverable"), wait:noWait,
  });
  assert.equal(outcome,"retrying");
  assert.equal(submitCount,1);
  assert.equal(retryCount,1);
  const recoveredPolls=[];
  await runOpenBotDelivery({...message, attempts:2, deliveryId:"delivery-2"}, {
    submit:async () => { submitCount++; }, rememberDelivery:async () => {},
    poll:async (_item,id) => { recoveredPolls.push(id); return {status:"completed",answer:"ok"}; },
    result:async () => {}, retry:async () => {}, fail:async () => {}, wait:noWait,
  });
  assert.equal(submitCount,1);
  assert.deepEqual(recoveredPolls,["delivery-2"]);
});

test("permanent OpenBot errors are reported as final failures", async () => {
  const failures=[];
  const outcome=await runOpenBotDelivery(message, {
    submit:async () => { throw Object.assign(new Error("agent rejected message"), {status:400}); },
    poll:async () => {}, rememberDelivery:async () => {}, result:async () => {}, retry:async () => assert.fail("permanent errors are not retried"),
    fail:async (_item,id,error) => failures.push([id,error.message]), wait:noWait,
  });
  assert.equal(outcome,"failed");
  assert.deepEqual(failures,[[null,"agent rejected message"]]);
});

test("refuses an ambiguous resubmission outside OpenBot's deduplication window", async () => {
  let submitted=false;
  let failure="";
  const outcome=await runOpenBotDelivery(message, {
    beforeSubmit:async () => ({ startedAt:new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() }),
    submit:async () => { submitted=true; return {}; }, poll:async () => {}, rememberDelivery:async () => {}, result:async () => {}, retry:async () => {},
    fail:async (_item,_deliveryId,error) => { failure=error.message; }, wait:noWait,
  });
  assert.equal(outcome,"failed");
  assert.equal(submitted,false);
  assert.match(failure,/retry window expired/);
});
