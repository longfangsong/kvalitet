import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { lintCodebase } from "../../../application/lint.ts";
import type { Change } from "../../../domain/change.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import rule from "./check.ts";

function codebase(files: string[], uses: [from: string, to: string, line?: number, test?: boolean][]): Codebase {
  return {
    files: files.map((file) => ({ path: file, language: "typescript", text: "x\n", test: false })),
    symbols: [],
    references: uses.map(([file, to, line = 1, inTest = false]) => ({ file, target: `${to}#f`, line, test: inTest })),
    packageImports: [], clones: [], conventions: [], glossaries: [], decisions: [], manifests: [],
  };
}

const layers = [
  { name: "domain", paths: ["src/domain/"] },
  { name: "infra", paths: ["src/infra"], mayUse: ["domain"] },
  { name: "ports", paths: ["src/infra/ports/"], mayUse: [] },
];

function run(base: Codebase, options: unknown = { layers }, change?: Change) {
  return lintCodebase({
    root: "/repo",
    commit: "abc",
    workDir: mkdtempSync(path.join(tmpdir(), "kvalitet-layers-")),
    codebase: base,
    rules: [rule],
    config: { rules: { [rule.meta.id]: { enabled: true, options } } },
    change,
  });
}

test("reports each used file of a layer that may not be used, and nothing else", async () => {
  const report = await run(
    codebase(
      ["src/domain/a.ts", "src/domain/b.ts", "src/infra/db.ts", "src/infra/ports/p.ts"],
      [
        ["src/domain/a.ts", "src/infra/db.ts", 3],
        ["src/domain/a.ts", "src/infra/db.ts", 1],
        ["src/domain/a.ts", "src/domain/b.ts"],
        ["src/domain/b.ts", "src/infra/db.ts", 1, true],
        ["src/infra/db.ts", "src/domain/a.ts"],
        ["src/infra/db.ts", "src/infra/ports/p.ts"],
      ],
    ),
  );
  assert.deepEqual(
    report.findings.map(({ location, target, lines }) => ({ location, target, lines })),
    [
      { location: "src/domain/a.ts", target: "src/infra/db.ts", lines: [1, 3] },
      { location: "src/infra/db.ts", target: "src/infra/ports/p.ts", lines: [1] },
    ],
  );
  assert.deepEqual(report.rootCauses, []);
  assert.deepEqual(report.gaps, []);
});

test("sums up a widespread violation and names files outside every layer", async () => {
  const domain = ["a", "b", "c", "d"].map((name) => `src/domain/${name}.ts`);
  const report = await run(
    codebase([...domain, "src/infra/db.ts", "src/main.ts"], domain.slice(0, 3).map((file) => [file, "src/infra/db.ts"])),
  );
  assert.equal(report.rootCauses.length, 1);
  assert.match(report.rootCauses[0]?.summary ?? "", /4 个文件中有 3 个违反/);
  assert.equal(report.rootCauses[0]?.findings.length, 3);
  assert.deepEqual(report.gaps.map(({ scope }) => scope), ["src/main.ts"]);
});

test("without a declaration, uses the domain-driven layers where the directories are there", async () => {
  const report = await run(
    codebase(
      [
        "a/src/domain/x.rs", "a/src/domain.rs", "a/src/application/y.rs", "a/src/infra/z.rs", "a/src/main.rs",
        "b/domain/x.ts", "b/infrastructure/z.ts", "b/tool.ts",
      ],
      [
        ["a/src/domain.rs", "a/src/infra/z.rs"],
        ["a/src/infra/z.rs", "a/src/application/y.rs"],
        ["a/src/infra/z.rs", "a/src/domain/x.rs"],
        ["a/src/application/y.rs", "a/src/infra/z.rs"],
        ["a/src/application/y.rs", "a/src/domain/x.rs"],
        ["a/src/main.rs", "a/src/infra/z.rs"],
        ["b/domain/x.ts", "b/infrastructure/z.ts"],
      ],
    ),
    {},
  );
  assert.deepEqual(report.findings.map(({ location, target }) => [location, target]), [
    ["a/src/domain.rs", "a/src/infra/z.rs"],
    ["a/src/infra/z.rs", "a/src/application/y.rs"],
    ["b/domain/x.ts", "b/infrastructure/z.ts"],
  ]);
  assert.deepEqual(report.gaps.map(({ scope }) => scope), ["b/tool.ts"]);
});

test("a declaration replaces the default entirely", async () => {
  const base = codebase(["src/domain/a.ts", "src/infra/db.ts"], [["src/domain/a.ts", "src/infra/db.ts"]]);
  assert.equal((await run(base, {})).findings.length, 1);
  const allowed = [{ name: "domain", paths: ["src/domain"], mayUse: ["infra"] }, { name: "infra", paths: ["src/infra"] }];
  assert.equal((await run(base, { layers: allowed })).findings.length, 0);
});

test("no layers at all, or an inconsistent declaration, is a gap that says what is wrong", async () => {
  const base = codebase(["src/domain/a.ts", "src/lib/b.ts"], [["src/domain/a.ts", "src/lib/b.ts"]]);
  const missing = await run(base, {});
  assert.deepEqual(missing.findings, []);
  assert.match(missing.gaps[0]?.reason ?? "", /没有在 options.layers 里声明/);
  const unknown = await run(base, { layers: [{ name: "domain", paths: ["src/domain/"], mayUse: ["nowhere"] }] });
  assert.match(unknown.gaps[0]?.reason ?? "", /未声明的层 nowhere/);
});

test("in a change, reports only changed lines and moved files", async () => {
  const base = codebase(
    ["src/domain/old.ts", "src/domain/new.ts", "src/domain/moved.ts", "src/infra/db.ts"],
    [
      ["src/domain/old.ts", "src/infra/db.ts", 1],
      ["src/domain/new.ts", "src/infra/db.ts", 2],
      ["src/domain/moved.ts", "src/infra/db.ts", 1],
    ],
  );
  const lines = new Map([
    ["src/domain/old.ts", new Set([9])],
    ["src/domain/new.ts", new Set([2])],
    ["src/domain/moved.ts", new Set<number>()],
  ]);
  const change: Change = { base: "abc", lines, added: [], removed: [], moved: new Set(["src/domain/moved.ts"]), before: new Map() };
  const report = await run(base, { layers }, change);
  assert.deepEqual(report.findings.map(({ location }) => location), ["src/domain/moved.ts", "src/domain/new.ts"]);
});
