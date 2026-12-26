import assert from "node:assert/strict";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { takeInventory } from "../index.ts";
import { approveGetOrder, GET_ORDER, inputFor, nominateGetOrder, ONLY_NAMING, sampleRepository } from "../testing/evaluation.ts";
import { FakePi } from "../testing/fake-pi.ts";

const pi = new FakePi();

test("last time's findings are voted on again, and what became of them is told apart", async () => {
  const codeRoot = sampleRepository("shop-typescript");
  pi.reply([nominateGetOrder, approveGetOrder]);
  const first = await takeInventory(inputFor(codeRoot, ONLY_NAMING));

  // Nobody nominates it this time.
  pi.reply([approveGetOrder]);
  const second = await takeInventory(inputFor(codeRoot, { ...ONLY_NAMING, previous: first }));
  assert.equal(second.findings.find(({ location }) => location === GET_ORDER)?.status, "persisting");

  pi.reply([]);
  const third = await takeInventory(inputFor(codeRoot, { ...ONLY_NAMING, previous: second }));
  assert.deepEqual(third.gone.map(({ finding, because }) => [finding.location, because]), [[GET_ORDER, "judgement-changed"]]);

  const file = path.join(codeRoot, "src/infra/order-file.ts");
  writeFileSync(file, readFileSync(file, "utf8").replace("getOrder", "takeOrder"));
  const fourth = await takeInventory(inputFor(codeRoot, { ...ONLY_NAMING, previous: second }));
  assert.deepEqual(fourth.gone.map(({ finding, because }) => [finding.location, because]), [[GET_ORDER, "code-changed"]]);
});

test("an exempt finding stays away until its code changes in substance", async () => {
  const codeRoot = sampleRepository("shop-typescript");
  pi.reply([nominateGetOrder, approveGetOrder]);
  const found = (await takeInventory(inputFor(codeRoot, ONLY_NAMING))).findings.find(({ location }) => location === GET_ORDER);
  assert.ok(found);
  const { rule, location, fingerprint } = found;
  const exemptions = [{ rule, location, fingerprint, reason: "callers know" }];

  const file = path.join(codeRoot, "src/infra/order-file.ts");
  appendFileSync(file, "\n// a remark elsewhere\n");
  const exempted = await takeInventory(inputFor(codeRoot, { ...ONLY_NAMING, exemptions }));
  assert.ok(!exempted.findings.some((finding) => finding.location === GET_ORDER));
  assert.equal(exempted.exempted, 1);

  writeFileSync(file, readFileSync(file, "utf8").replace("rmSync(file);", "rmSync(file, { force: true });"));
  const again = await takeInventory(inputFor(codeRoot, { ...ONLY_NAMING, exemptions }));
  assert.ok(again.findings.some((finding) => finding.location === GET_ORDER));
});
