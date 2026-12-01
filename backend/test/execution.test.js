import test from "node:test";
import assert from "node:assert/strict";
import { estimatePaperFill } from "../src/execution.js";

test("buy fill increases execution price by base friction plus liquidity impact", () => {
  const fill=estimatePaperFill({side:"buy",amountSol:1,marketPriceSol:2,liquidityUsd:100000,solUsd:100});
  assert.equal(fill.accepted,true);
  assert.ok(fill.executionPriceSol>2);
  assert.ok(Math.abs(fill.priceImpactRate-0.0005)<1e-12);
  assert.ok(fill.totalSlippageRate>fill.baseSlippageRate);
  assert.ok(fill.quantity>0);
  assert.ok(fill.feeSol>0);
});

test("sell fill reduces execution price and accounts for fee", () => {
  const fill=estimatePaperFill({side:"sell",quantity:0.5,marketPriceSol:2,liquidityUsd:100000,solUsd:100});
  assert.equal(fill.accepted,true);
  assert.ok(fill.executionPriceSol<2);
  assert.equal(fill.quantity,0.5);
  assert.ok(fill.feeSol>0);
});

test("rejects orders with estimated price impact above five percent", () => {
  const fill=estimatePaperFill({side:"buy",amountSol:100,marketPriceSol:1,liquidityUsd:100000,solUsd:100});
  assert.equal(fill.accepted,false);
  assert.match(fill.reason,/price impact/i);
});

test("fails closed when liquidity or SOL/USD reference is missing", () => {
  assert.equal(estimatePaperFill({side:"buy",amountSol:1,marketPriceSol:1,liquidityUsd:0,solUsd:100}).accepted,false);
  assert.equal(estimatePaperFill({side:"sell",quantity:1,marketPriceSol:1,liquidityUsd:10000}).accepted,false);
});

test("rejects invalid side and invalid order sizes", () => {
  assert.equal(estimatePaperFill({side:"hold",amountSol:1,marketPriceSol:1,liquidityUsd:10000,solUsd:100}).accepted,false);
  assert.equal(estimatePaperFill({side:"buy",amountSol:0,marketPriceSol:1,liquidityUsd:10000,solUsd:100}).accepted,false);
});
