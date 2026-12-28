import assert from "node:assert/strict";
import test from "node:test";
import { parseRuleFile } from "./rule-file.ts";

const valid = `---
id: naming/public-contract
severity: must-fix
---

导出/公有的名字必须与实现相符。

什么不算：测试里的辅助函数。
`;

test("parses frontmatter and body", () => {
  const meta = parseRuleFile(valid, "naming");
  assert.deepEqual(meta, {
    id: "naming/public-contract",
    category: "naming",
    severity: "must-fix",
    meaning: "导出/公有的名字必须与实现相符。\n\n什么不算：测试里的辅助函数。",
  });
});

test("accepts a Rule id whose prefix differs from its category directory", () => {
  assert.equal(parseRuleFile(valid, "depth").category, "depth");
});

test("rejects an unknown severity", () => {
  assert.throws(
    () => parseRuleFile(valid.replace("must-fix", "error"), "naming"),
    /severity 只能是/,
  );
});

test("rejects missing frontmatter or body", () => {
  assert.throws(() => parseRuleFile("正文", "naming"), /必须以 --- 开头/);
  assert.throws(() => parseRuleFile("---\nid: naming/x\nseverity: optional\n---\n", "naming"), /缺少正文/);
});
