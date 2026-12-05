import test from "node:test";
import assert from "node:assert/strict";
import { createApiKeyMiddleware, safeSecretEqual } from "./api-auth.js";

const SECRET = "a".repeat(48);
function invoke(secret, authorization) {
  let nextCalled = false, response = null;
  const middleware = createApiKeyMiddleware(() => secret);
  middleware({ headers:authorization === undefined ? {} : { authorization } }, {
    status(code) { response = { status:code }; return this; },
    json(body) { response = { ...response, body }; return response; },
  }, () => { nextCalled = true; });
  return { nextCalled, response };
}

test("API gate fails closed when the secret is missing or too short", () => {
  assert.equal(invoke(undefined, "Bearer " + SECRET).response.status, 503);
  assert.equal(invoke("short", "Bearer short").response.status, 503);
});

test("API gate rejects missing, malformed, wrong and query-only credentials", () => {
  assert.equal(invoke(SECRET).response.status, 401);
  assert.equal(invoke(SECRET, SECRET).response.status, 401);
  assert.equal(invoke(SECRET, "Basic " + SECRET).response.status, 401);
  assert.equal(invoke(SECRET, "Bearer " + "b".repeat(48)).response.status, 401);
});

test("API gate accepts only a matching Bearer token", () => {
  assert.deepEqual(invoke(SECRET, "Bearer " + SECRET), { nextCalled:true, response:null });
});

test("secret comparison rejects weak and unequal-length secrets", () => {
  assert.equal(safeSecretEqual("short", "short"), false);
  assert.equal(safeSecretEqual("a".repeat(32), "a".repeat(31)), false);
  assert.equal(safeSecretEqual("a".repeat(32), "b".repeat(32)), false);
  assert.equal(safeSecretEqual("a".repeat(32), "a".repeat(32)), true);
});
