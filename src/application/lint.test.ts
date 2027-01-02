import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

/** Judges the symbols `f` and `g` of each file together, finding `f` at fault. */
function groupedRule(asked: (string[] | undefined)[]): RuleModule {
  return {
    meta,
    fingerprint: "fp",
    check: {
      kind: "program",
      targets: (base) => base.files.map(({ path: file }) => ({ location: file, symbols: [`${file}#f`, `${file}#g`] })),
      inputs: (target) => [{ kind: "file", path: target.location }],
      program: (target) => {
        asked.push(target.symbols);
        return (target.symbols ?? []).filter((location) => location.endsWith("#f")).map((location) => ({
          location, lines: [], problem: "示例问题", cost: "示例代价", fix: "示例修复",
        }));
      },
    },
  };
}

test("a change leaves only the touched symbols of a group to check, and the rest unknown", async () => {
  const symbol = { file: "src/a.ts", kind: "function" as const, signature: "", exported: true, test: false };
  const base: Codebase = {
    ...codebase(["src/a.ts", "src/b.ts"]),
    symbols: [
      { ...symbol, location: "src/a.ts#f", name: "f", startLine: 1, endLine: 1 },
      { ...symbol, location: "src/a.ts#g", name: "g", startLine: 2, endLine: 2 },
    ],
  };
  const asked: (string[] | undefined)[] = [];
  const workDir = mkdtempSync(path.join(tmpdir(), "kvalitet-lint-"));
  const input = { root: "/repo", commit: "abc", codebase: base, workDir, rules: [groupedRule(asked)] };
  const changing = (line: number) => ({
    base: "abc", lines: new Map([["src/a.ts", new Set([line])]]), added: [], removed: [], moved: new Set<string>(), before: new Map(),
  });
  const first = await lintCodebase({ ...input, change: changing(1) });
  const second = await lintCodebase({ ...input, change: changing(2), previous: first });
  assert.deepEqual(asked, [["src/a.ts#f"], ["src/a.ts#g"]], "another part of the group is another question");
  assert.deepEqual(first.findings.map(({ location }) => location), ["src/a.ts#f"]);
  assert.deepEqual(second.unchecked.map(({ location }) => location), ["src/a.ts#f"], "`f` was not looked at again");
  assert.deepEqual(second.gone, []);
});

test("checks targets side by side within the limit, and reports them in the planned order", async () => {
  const files = ["a", "b", "c", "d", "e"].map((name) => `src/${name}.ts`);
  let running = 0;
  let most = 0;
  const slow: RuleModule = {
    meta,
    fingerprint: "fp",
    check: {
      kind: "program",
      targets: (base) => base.files.map((file) => ({ location: file.path })),
      inputs: (target) => [{ kind: "file", path: target.location }],
      program: async ({ location }) => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 5 * (files.length - files.indexOf(location))));
        running -= 1;
        throw new Error("查不了");
      },
    },
  };
  const report = await lintCodebase({
    root: "/repo",
    commit: "abc",
    codebase: codebase(files),
    workDir: mkdtempSync(path.join(tmpdir(), "kvalitet-lint-")),
    rules: [slow],
    concurrency: 3,
  });
  assert.equal(most, 3);
  assert.deepEqual(report.gaps.map(({ scope }) => scope), files);
});

test("the first question about a file is answered before any other about it is asked", async (t) => {
  const bin = mkdtempSync(path.join(tmpdir(), "kvalitet-fake-pi-"));
  const log = path.join(bin, "log");
  const answer = JSON.stringify({ type: "message_end", message: { role: "assistant", content: [{ type: "text", text: '{"candidates":[]}' }] } });
  writeFileSync(
    path.join(bin, "pi"),
    `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require("node:fs");
const asked = readFileSync(0, "utf8").split("\\n")[0];
appendFileSync(${JSON.stringify(log)}, "ask " + asked + "\\n");
setTimeout(() => { appendFileSync(${JSON.stringify(log)}, "done " + asked + "\\n"); console.log(${JSON.stringify(answer)}); }, 50);
`,
    { mode: 0o755 },
  );
  const before = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${before}`;
  t.after(() => {
    process.env.PATH = before;
  });
  const asking = (id: string): RuleModule => ({
    meta: { ...meta, id },
    fingerprint: id,
    check: {
      kind: "llm",
      targets: (base) => base.files.map((file) => ({ location: file.path })),
      inputs: () => [],
      prompt: ({ location }) => `${location} ${id}`,
    },
  });
  const files = ["src/a.ts", "src/b.ts"];
  const report = await lintCodebase({
    root: bin,
    commit: "abc",
    codebase: codebase(files),
    workDir: mkdtempSync(path.join(tmpdir(), "kvalitet-lint-")),
    rules: [asking("naming/one"), asking("naming/two")],
    model: "provider/model",
    concurrency: 4,
  });
  assert.deepEqual(report.gaps, []);
  const lines = readFileSync(log, "utf8").trim().split("\n");
  assert.equal(lines.length, 2 * files.length * 2 * 4);
  for (const file of files) {
    const mine = lines.filter((line) => line.includes(file));
    assert.deepEqual(mine.slice(0, 2), [`ask ${file} naming/one`, `done ${file} naming/one`], file);
  }
});
