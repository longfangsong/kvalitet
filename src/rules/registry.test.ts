import assert from "node:assert/strict";
import test from "node:test";
import type { Codebase } from "../domain/codebase.ts";
import { RULES } from "./registry.ts";

const empty: Codebase = {
  files: [],
  symbols: [],
  references: [],
  packageImports: [],
  clones: [],
  conventions: [],
  glossaries: [],
  decisions: [],
  manifests: [],
};

test("every Rule is registered once with valid metadata", () => {
  const ids = RULES.map(({ meta }) => meta.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const { meta, fingerprint } of RULES) {
    assert.match(meta.id, /^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/);
    assert.match(meta.category, /^(layering|naming|reinvention|depth|concepts)$/);
    assert.ok(meta.severity === "must-fix" || meta.severity === "optional");
    assert.notEqual(meta.meaning, "");
    assert.notEqual(fingerprint, "");
  }
  assert.ok(RULES.length >= 18);
});

test("every Rule computes targets on an empty codebase without throwing", () => {
  for (const { meta, check } of RULES) {
    assert.doesNotThrow(() => check.targets(empty), meta.id);
  }
});
