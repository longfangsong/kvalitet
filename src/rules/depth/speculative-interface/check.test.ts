import assert from "node:assert/strict";
import test from "node:test";
import type { Codebase, SourceFile } from "../../../domain/codebase.ts";
import rule from "./check.ts";

/** A codebase with the interface `Store` and one file that uses it. */
function using(language: SourceFile["language"], text: string, inTest = false): Codebase {
  const lines = text.split("\n").flatMap((line, index) => (/\bStore\b/.test(line) ? [index + 1] : []));
  return {
    files: [
      { path: "store", language, text: "Store", test: false },
      { path: "user", language, text, test: inTest },
    ],
    symbols: [
      {
        location: "store#Store", name: "Store", kind: "interface", file: "store",
        startLine: 1, endLine: 1, signature: "Store", exported: true, test: false,
      },
    ],
    references: lines.map((line) => ({ file: "user", line, target: "store#Store", test: inTest })),
    packageImports: [], clones: [], conventions: [], glossaries: [], decisions: [], manifests: [],
  };
}

const isTarget = (codebase: Codebase): boolean => rule.check.targets(codebase).length === 1;

test("examines interfaces with exactly one declared implementation", () => {
  assert.equal(isTarget(using("rust", "use store::Store;\nimpl Store for Disk {\n}\n")), true);
  assert.equal(isTarget(using("rust", "impl<T> store::Store\n    for Disk<T>\nwhere T: Clone {\n}\n")), true);
  assert.equal(isTarget(using("typescript", "export class Disk\n  extends Base\n  implements Other, Store {\n}\n")), true);
});

test("leaves out interfaces with none, or with a second one such as a test double", () => {
  assert.equal(isTarget(using("typescript", "const store: Store = make();\n")), false);
  assert.equal(isTarget(using("rust", "fn save(store: &impl Store) {}\n")), false);
  assert.equal(isTarget(using("rust", "impl Store for Disk {}\nimpl Store for Fake {}\n", true)), false);
});

test("shows the uses in tests", () => {
  const codebase = using("rust", "impl Store for Fake {}\n", true);
  assert.equal(rule.check.kind, "llm");
  if (rule.check.kind !== "llm") return;
  const prompt = rule.check.prompt({ location: "store#Store" }, { codebase, documents: [], rule: rule.meta, options: {} });
  assert.match(prompt, /impl Store for Fake/);
});
