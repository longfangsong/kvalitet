import assert from "node:assert/strict";
import { test } from "node:test";
import { isUnfinished, takeInventory } from "../index.ts";
import { approveGetOrder, GET_ORDER, inputFor, nominateGetOrder, ONLY_NAMING, rulesIn, sampleRepository } from "../testing/evaluation.ts";
import { FakePi } from "../testing/fake-pi.ts";

const pi = new FakePi();
const root = sampleRepository("shop-typescript");

test("when the model is down, the rest is still reported and nothing passes for clean", async () => {
  pi.reply([nominateGetOrder, approveGetOrder]);
  const previous = await takeInventory(inputFor(root, ONLY_NAMING));
  pi.reply([{ when: [], fail: true }]);
  const report = await takeInventory(inputFor(root, { ...ONLY_NAMING, previous }));

  assert.deepEqual(rulesIn(report), ["layer/forbidden-dependency src/domain/discount.ts"]);
  assert.deepEqual(report.unchecked.map(({ location }) => location), [GET_ORDER]);
  assert.deepEqual(report.gone, []);
  assert.ok(isUnfinished(report));
  assert.ok(pi.questions().length < 60, "a model that is down is not asked over and over");
});

test("an interrupted run goes on without asking again", async () => {
  pi.reply([nominateGetOrder, approveGetOrder]);
  const input = inputFor(root, ONLY_NAMING);
  const first = await takeInventory(input);
  pi.reply([{ when: [], fail: true }]);
  const second = await takeInventory(input);
  assert.deepEqual(second.findings, first.findings);
  assert.ok(!isUnfinished(second));
  assert.deepEqual(pi.questions(), []);
});
