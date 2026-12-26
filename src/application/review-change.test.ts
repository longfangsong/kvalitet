import assert from "node:assert/strict";
import { appendFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { commitAll, git } from "../../evals/sample.ts";
import { reviewChange } from "../index.ts";
import { inputFor, rulesIn, sampleRepository } from "../testing/evaluation.ts";
import { FakePi } from "../testing/fake-pi.ts";

const pi = new FakePi();

test("a change review looks only at what changed and blames nothing older on it", async () => {
  const codeRoot = sampleRepository("shop-typescript");
  git(codeRoot, "switch", "-q", "-c", "work");
  const discount = path.join(codeRoot, "src/domain/discount.ts");
  appendFileSync(discount, "\nexport const LIMIT = 100;\n");
  commitAll(codeRoot, "an edit beside an old breach");
  writeFileSync(path.join(codeRoot, "src/domain/stock.ts"), 'import { now } from "../infra/clock.ts";\n\nexport const opened = now();\n');

  pi.reply([]);
  const report = await reviewChange(inputFor(codeRoot));
  assert.deepEqual(rulesIn(report), ["layer/forbidden-dependency src/domain/stock.ts"]);
  assert.equal(report.kind, "change-review");

  const asked = pi.questions().map(({ question }) => question);
  assert.ok(asked.some((question) => question.includes("## 文件 src/domain/stock.ts")));
  assert.ok(asked.some((question) => question.includes("变更前的 src/domain/discount.ts")));
  assert.ok(!asked.some((question) => question.includes("## 文件 src/infra/")));
});
