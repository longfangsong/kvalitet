import assert from "node:assert/strict";
import test from "node:test";
import type { Codebase, CodeSymbol } from "../../../domain/codebase.ts";
import rule from "./check.ts";

function symbol(overrides: Partial<CodeSymbol>): CodeSymbol {
  return {
    location: "src/a.ts#f",
    name: "f",
    kind: "function",
    file: "src/a.ts",
    startLine: 1,
    endLine: 3,
    signature: "export function f()",
    exported: true,
    test: false,
    ...overrides,
  };
}

function codebase(symbols: CodeSymbol[]): Codebase {
  return {
    files: [{ path: "src/a.ts", language: "typescript", text: "export function f() {\n  return 1;\n}\n", test: false }],
    symbols,
    references: [],
    packageImports: [],
    clones: [],
    conventions: [],
    glossaries: [],
    decisions: [],
    manifests: [],
  };
}

test("targets are the exported named symbols of each file that are not tests", () => {
  const base = codebase([
    symbol({ location: "src/a.ts#f" }),
    symbol({ location: "src/a.ts#Hidden", name: "Hidden", exported: false }),
    symbol({ location: "src/a.ts#CONST", name: "CONST", kind: "constant" }),
    symbol({ location: "src/a.ts#tested", name: "tested", test: true }),
  ]);
  assert.deepEqual(rule.check.targets(base), [{ location: "src/a.ts", symbols: ["src/a.ts#f"] }]);
});

test("the prompt includes the rule, the code, and its uses, for a file or one symbol", () => {
  const base = codebase([symbol({})]);
  assert.equal(rule.check.kind, "llm");
  if (rule.check.kind !== "llm") return;
  for (const target of [{ location: "src/a.ts", symbols: ["src/a.ts#f"] }, { location: "src/a.ts#f" }]) {
    const question = rule.check.prompt(target, { codebase: base, documents: [], rule: rule.meta, options: {} });
    assert.match(question, /naming\/misleading/);
    assert.match(question, /export function f\(\)/);
    assert.match(question, /外部的使用处/);
  }
});
