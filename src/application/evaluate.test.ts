import assert from "node:assert/strict";
import { test } from "node:test";
import { git } from "../../evals/sample.ts";
import { takeInventory } from "../index.ts";
import {
  approveGetOrder,
  GET_ORDER,
  inputFor,
  nominated,
  nominateGetOrder,
  ONLY_NAMING,
  rulesIn,
  sampleRepository,
  vote,
} from "../testing/evaluation.ts";
import { FakePi } from "../testing/fake-pi.ts";

const pi = new FakePi();
const root = sampleRepository("shop-typescript");

test("a candidate becomes a finding only by vote, and only for a rule and place on offer", async () => {
  pi.reply([
    nominateGetOrder,
    { when: ["## 文件 src/infra/clock.ts", "naming/vague", "location 只能从这里选"], answer: nominated("naming/vague", "src/infra/clock.ts#now") },
    { when: ["位置：src/infra/clock.ts#now"], answer: vote(true, true) },
    { when: ["## 文件 src/infra/compare.ts", "depth/shallow", "location 只能从这里选"], answer: nominated("depth/made-up", "src/infra/compare.ts") },
    { when: ["## 文件 src/domain/order.ts", "depth/shallow", "location 只能从这里选"], answer: nominated("depth/shallow", "src/elsewhere.ts") },
    approveGetOrder,
  ]);
  const report = await takeInventory(inputFor(root, { disabledTopics: ["reinvention", "layout", "concepts"] }));

  assert.deepEqual(rulesIn(report), [
    "layer/forbidden-dependency src/domain/discount.ts",
    `naming/misleading ${GET_ORDER}`,
  ]);
  assert.deepEqual(report.findings[1]?.votes, { for: 5, of: 5 });
  assert.ok(report.gaps.every(({ reason }) => reason === "已停用"));
  assert.equal(git(root, "status", "--porcelain"), "");

  const questions = pi.questions();
  const votesOnGetOrder = questions.filter(({ question }) => question.includes(`位置：${GET_ORDER}`));
  assert.equal(votesOnGetOrder.length, 5);
  assert.ok(votesOnGetOrder.every(({ args }) => args.includes("--no-session") && !args.join(" ").includes("bash")));
  assert.ok(!questions.some(({ question }) => question.includes("made-up")));
});

test("a layer map nobody reviewed is not acted on, and a disabled topic is not looked at", async () => {
  pi.reply([]);
  const input = inputFor(root);
  const report = await takeInventory({
    ...input,
    layerMap: input.layerMap && { ...input.layerMap, reviewed: false },
    ...ONLY_NAMING,
  });
  assert.deepEqual(report.findings, []);
  assert.ok(report.gaps.some(({ topic, reason }) => topic === "layer" && reason.includes("审查")));
  assert.ok(pi.questions().every(({ question }) => question.includes("naming/")));
});
