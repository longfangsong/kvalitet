import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Codebase, SourceFile } from "../domain/codebase.ts";
import type { RuleMeta } from "../domain/rule.ts";
import type { RuleModule } from "../rules/types.ts";
import { lintCodebase } from "./lint.ts";

function codebase(files: string[]): Codebase {
  const sources: SourceFile[] = files.map((file) => ({
    path: file,
    language: "typescript",
    text: `export function f() { return 1; }\n`,
    test: false,
  }));
  return {
    files: sources,
    symbols: [],
    references: [],
    packageImports: [],
    clones: [],
    conventions: [],
    glossaries: [],
    decisions: [],
    manifests: [],
  };
}

function rule(meta: RuleMeta, calls: { count: number }): RuleModule {
  return {
    meta,
    fingerprint: "fp",
    check: {
      kind: "program",
      targets: (base) => base.files.map((file) => ({ location: file.path })),
      inputs: (target) => [{ kind: "file", path: target.location }],
      program: (target) => {
        calls.count += 1;
        return [
          {
            location: target.location,
            lines: [1],
            problem: "示例问题",
            cost: "示例代价",
            fix: "示例修复",
          },
        ];
      },
    },
  };
}

const meta: RuleMeta = { id: "naming/example", category: "naming", severity: "must-fix", meaning: "示例规则" };

test("runs a program check, caches results, and applies exemptions", async () => {
  const workDir = mkdtempSync(path.join(tmpdir(), "kvalitet-lint-"));
  const calls = { count: 0 };
  const base = codebase(["src/a.ts", "src/b.ts"]);
  const first = await lintCodebase({
    root: "/repo",
    commit: "abc",
    codebase: base,
    workDir,
    rules: [rule(meta, calls)],
  });
  assert.equal(first.findings.length, 2);
  assert.equal(calls.count, 2);
  assert.equal(first.findings[0]?.confirmation.kind, "program");

  const second = await lintCodebase({
    root: "/repo",
    commit: "abc",
    codebase: base,
    workDir,
    rules: [rule(meta, calls)],
  });
  assert.equal(second.findings.length, 2);
  assert.equal(calls.count, 2, "cache hit should not call the check again");

  const exemption = {
    rule: meta.id,
    location: "src/a.ts",
    reason: "有意为之",
    fingerprint: first.findings.find(({ location }) => location === "src/a.ts")?.fingerprint ?? "",
  };
  const third = await lintCodebase({
    root: "/repo",
    commit: "abc",
    codebase: base,
    workDir,
    rules: [rule(meta, calls)],
    exemptions: [exemption],
  });
  assert.equal(third.findings.length, 1);
  assert.equal(third.exempted, 1);
});

test("change scope only checks touched files and compares with the previous report", async () => {
  const workDir = mkdtempSync(path.join(tmpdir(), "kvalitet-lint-"));
  const calls = { count: 0 };
  const base = codebase(["src/a.ts", "src/b.ts"]);
  const first = await lintCodebase({
    root: "/repo",
    commit: "abc",
    codebase: base,
    workDir,
    rules: [rule(meta, calls)],
  });
  const second = await lintCodebase({
    root: "/repo",
    commit: "def",
    codebase: base,
    workDir,
    rules: [rule(meta, calls)],
    change: {
      base: "abc",
      lines: new Map([["src/a.ts", new Set([1])]]),
      added: [],
      removed: [],
      before: new Map(),
    },
    previous: { ...first, kind: "change", base: "abc" },
  });
  assert.equal(second.kind, "change");
  assert.deepEqual(second.findings.map(({ location }) => location), ["src/a.ts"]);
  assert.equal(second.findings[0]?.status, "still");
  assert.equal(calls.count, 3);
});

test("reports disabled rules and unknown configured rules", async () => {
  const workDir = mkdtempSync(path.join(tmpdir(), "kvalitet-lint-"));
  const calls = { count: 0 };
  const report = await lintCodebase({
    root: "/repo",
    commit: "abc",
    codebase: codebase(["src/a.ts"]),
    workDir,
    rules: [rule(meta, calls)],
    config: { rules: { [meta.id]: { enabled: false }, "naming/unknown": { enabled: true } } },
  });
  assert.equal(report.findings.length, 0);
  assert.match(report.notices.join("\n"), /未知的 Rule/);
  assert.match(report.gaps.map(({ reason }) => reason).join("\n"), /已停用/);
});

test("asks no model when told so, even for a rule with its own model", async () => {
  const llm: RuleModule = {
    meta,
    fingerprint: "fp",
    check: {
      kind: "llm",
      targets: (base) => base.files.map((file) => ({ location: file.path })),
      inputs: () => [],
      prompt: () => assert.fail("no question should be put together"),
    },
  };
  const report = await lintCodebase({
    root: "/repo",
    commit: "abc",
    codebase: codebase(["src/a.ts"]),
    workDir: mkdtempSync(path.join(tmpdir(), "kvalitet-lint-")),
    rules: [llm],
    model: "provider/global",
    noLlm: true,
    config: { rules: { [meta.id]: { enabled: true, model: "provider/own" } } },
  });
  assert.equal(report.model, "");
  assert.deepEqual(report.gaps.map(({ reason }) => reason), ["本次不使用模型，需要判断的 Rule 没有查"]);
});
