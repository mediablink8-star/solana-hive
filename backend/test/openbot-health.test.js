import test from "node:test";
import assert from "node:assert/strict";
import { buildOpenBotHealth } from "../src/openbot-health.js";

const timestamp = "2026-12-04T20:00:00.000Z";
const freshNow = Date.parse(timestamp) + 1000;

test("relay readiness does not depend on the chat access key", () => {
  const health = buildOpenBotHealth({ relayKey:"r".repeat(32), chatKey:"", lastSeenAt:timestamp, now:freshNow });
  assert.equal(health.configured, true);
  assert.equal(health.relayConfigured, true);
  assert.equal(health.chatConfigured, false);
  assert.equal(health.connected, true);
});

test("chat configuration does not imply relay configuration or connectivity", () => {
  const health = buildOpenBotHealth({ relayKey:"", chatKey:"c".repeat(32), now:freshNow });
  assert.equal(health.configured, false);
  assert.equal(health.relayConfigured, false);
  assert.equal(health.chatConfigured, true);
  assert.equal(health.connected, false);
  assert.equal(health.lastSeenAt, null);
});

test("relay heartbeat expires after 45 seconds and future timestamps fail closed", () => {
  assert.equal(buildOpenBotHealth({ relayKey:"r".repeat(32), lastSeenAt:timestamp, now:Date.parse(timestamp)+45000 }).connected, false);
  assert.equal(buildOpenBotHealth({ relayKey:"r".repeat(32), lastSeenAt:timestamp, now:Date.parse(timestamp)-1 }).connected, false);
});
