import assert from "node:assert/strict";
import { test } from "node:test";
import type { Codebase, Reference } from "./codebase.ts";
import { foldMismatches, forbiddenDependencies } from "./dependency-check.ts";
import type { LayerMap } from "./layer-map.ts";

const map: LayerMap = {
  reviewed: true,
  documents: {},
  layers: {
    domain: { paths: ["src/domain"], mayUse: [], externalPackages: false },
    infra: { paths: ["src/infra"], mayUse: [{ layer: "domain", only: "types" }], externalPackages: true },
  },
  exceptions: [{ from: "src/infra/db.ts", to: "domain", reason: "rebuilds the entity" }],
};

function codebaseWith(files: string[], references: Omit<Reference, "test">[], extra: Partial<Codebase> = {}): Codebase {
  return {
    files: files.map((path) => ({ path, language: path.endsWith(".rs") ? "rust" : "typescript", text: "", test: false })),
    symbols: [],
    references: references.map((reference) => ({ ...reference, test: false })),
    packageImports: [],
    clones: [],
    conventions: [],
    glossaries: [],
    decisions: [],
    manifests: [],
    ...extra,
  };
}

test("a layer that uses one it may not is reported once, with every line", () => {
  const codebase = codebaseWith(["src/domain/a.ts", "src/infra/b.ts"], [
    { file: "src/domain/a.ts", line: 3, target: "src/infra/b.ts#b", imported: "type" },
    { file: "src/domain/a.ts", line: 1, target: "src/infra/b.ts", imported: "value" },
  ]);
  const found = forbiddenDependencies(codebase, map);
  assert.deepEqual(found.map(({ location, target, lines }) => ({ location, target, lines })), [
    { location: "src/domain/a.ts", target: "infra", lines: [1, 3] },
  ]);
});

test("where only types are allowed, importing a value is the breach", () => {
  const codebase = codebaseWith(["src/infra/a.ts", "src/infra/b.ts"], [
    { file: "src/infra/a.ts", line: 1, target: "src/domain/x.ts#X", imported: "type" },
    { file: "src/infra/b.ts", line: 1, target: "src/domain/x.ts#x", imported: "value" },
  ]);
  assert.deepEqual(forbiddenDependencies(codebase, map).map(({ location }) => location), ["src/infra/b.ts"]);
});

test("in Rust, calling a function is more than using a type", () => {
  const symbol = { name: "", file: "src/domain/x.rs", startLine: 1, endLine: 1, signature: "", test: false };
  const codebase = codebaseWith(
    ["src/infra/a.rs", "src/infra/b.rs"],
    [
      { file: "src/infra/a.rs", line: 1, target: "src/domain/x.rs#X" },
      { file: "src/infra/b.rs", line: 1, target: "src/domain/x.rs#rule" },
    ],
    {
      symbols: [
        { ...symbol, location: "src/domain/x.rs#X", kind: "type" },
        { ...symbol, location: "src/domain/x.rs#rule", kind: "function" },
      ],
    },
  );
  assert.deepEqual(forbiddenDependencies(codebase, map).map(({ location }) => location), ["src/infra/b.rs"]);
});

test("a named exception is not a breach", () => {
  const codebase = codebaseWith(["src/infra/db.ts"], [
    { file: "src/infra/db.ts", line: 1, target: "src/domain/x.ts#X", imported: "value" },
  ]);
  assert.deepEqual(forbiddenDependencies(codebase, map), []);
});

test("a package is a breach only in a layer that may not use any", () => {
  const packageImports = ["src/domain/a.ts", "src/infra/b.ts"].map((file) => ({ file, line: 1, package: "node:fs" }));
  const codebase = codebaseWith(["src/domain/a.ts", "src/infra/b.ts"], [], { packageImports });
  assert.deepEqual(forbiddenDependencies(codebase, map).map(({ location, target }) => [location, target]), [
    ["src/domain/a.ts", "external"],
  ]);
});

test("a rule broken all over a layer becomes one finding about the document", () => {
  const files = Array.from({ length: 6 }, (_, index) => `src/domain/${index}.ts`);
  const breaking = (count: number) =>
    codebaseWith(files, files.slice(0, count).map((file) => ({ file, line: 1, target: "src/infra/b.ts", imported: "value" })));
  const fold = (codebase: Codebase) => foldMismatches(codebase, map, forbiddenDependencies(codebase, map)).map(({ rule }) => rule);
  assert.deepEqual(fold(breaking(5)), ["docs/mismatch"]);
  assert.equal(fold(breaking(4)).length, 4);
});
