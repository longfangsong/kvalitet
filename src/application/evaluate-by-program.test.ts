import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { git } from "../../evals/sample.ts";
import { renderReport, takeInventory } from "../index.ts";
import { inputFor, rulesIn, sampleRepository } from "../testing/evaluation.ts";
const root = sampleRepository("shop-typescript");

test("a program judges dependencies alone, the same every time, and says what was not looked at", async () => {
  const run = () => takeInventory(inputFor(root, { model: undefined }));
  const [first, second] = await Promise.all([run(), run()]);
  assert.deepEqual(rulesIn(first), ["layer/forbidden-dependency src/domain/discount.ts"]);
  assert.deepEqual(first.findings, second.findings);
  assert.ok(first.gaps.some(({ reason }) => reason.includes("没有指定模型")));
  assert.match(renderReport(first), /没列出不代表没问题/);
});

test("Rust is read the same way", async () => {
  const codeRoot = sampleRepository("shop-rust");
  const report = await takeInventory(inputFor(codeRoot, { model: undefined }));
  assert.deepEqual(rulesIn(report), ["layer/forbidden-dependency src/domain/order.rs"]);
  assert.deepEqual(report.findings[0]?.lines, [1, 19]);
  assert.equal(git(codeRoot, "status", "--porcelain"), "");
});

test("code that cannot be indexed is a gap, not a guess", async () => {
  const codeRoot = sampleRepository("shop-rust");
  writeFileSync(path.join(codeRoot, "src/orphan.rs"), "pub fn alone() {}\n");
  const report = await takeInventory(inputFor(codeRoot, { model: undefined }));
  assert.ok(report.gaps.some(({ scope }) => scope === "src/orphan.rs"));
});
