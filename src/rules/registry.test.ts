import assert from "node:assert/strict";
import test from "node:test";
import type { Codebase } from "../domain/codebase.ts";
import { inputDigest } from "../application/inputs.ts";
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
  assert.equal(RULES.length, 15);
});

test("every Rule computes targets on an empty codebase without throwing", () => {
  for (const { meta, check } of RULES) {
    assert.doesNotThrow(() => check.targets(empty), meta.id);
  }
});

const text = "export interface Port {}\nexport function first() {\n  return 1;\n}\n// end\nexport class Real implements Port {}\n";
const symbol = { file: "src/a/one.ts", signature: "sig", exported: true, test: false };
const document = (path: string) => [{ path, text: "before" }];
const full: Codebase = {
  files: [
    { path: "src/a/one.ts", language: "typescript", text, test: false },
    { path: "src/a/two.ts", language: "typescript", text, test: false },
    { path: "src/b/three.ts", language: "typescript", text: "first();\n", test: false },
    ...["c", "d", "e", "f", "g", "h", "i"].map((name) => ({
      path: `src/a/${name}.ts`, language: "typescript" as const, text: "", test: false,
    })),
  ],
  symbols: [
    { ...symbol, location: "src/a/one.ts#Port", name: "Port", kind: "interface", startLine: 1, endLine: 1 },
    { ...symbol, location: "src/a/one.ts#first", name: "first", kind: "function", startLine: 1, endLine: 6 },
  ],
  references: [
    { file: "src/a/one.ts", line: 6, target: "src/a/one.ts#Port", test: false },
    { file: "src/b/three.ts", line: 1, target: "src/a/one.ts#first", test: false },
  ],
  packageImports: [],
  clones: [
    {
      first: { file: "src/a/one.ts", startLine: 1, endLine: 6 },
      second: { file: "src/a/two.ts", startLine: 1, endLine: 6 },
    },
  ],
  conventions: document("CONTRIBUTING.md"),
  glossaries: document("CONTEXT.md"),
  decisions: document("docs/adr/1.md"),
  manifests: document("package.json"),
};

const edited = (path: string): Codebase["files"] =>
  full.files.map((file) => (file.path === path ? { ...file, text: file.text.replaceAll("first", "other") } : file));

const mutations: Record<string, Partial<Codebase>> = {
  "no references": { references: [] },
  "a caller's line": { files: edited("src/b/three.ts") },
  "the file itself": { files: edited("src/a/one.ts") },
  "the other side of a clone": { files: edited("src/a/two.ts") },
  "one more file": { files: [...full.files, { path: "src/c/new.ts", language: "typescript", text: "", test: false }] },
  "a signature": { symbols: full.symbols.map((item) => ({ ...item, signature: "changed" })) },
  "no clones": { clones: [] },
  conventions: { conventions: [{ path: "CONTRIBUTING.md", text: "after" }] },
  glossaries: { glossaries: [{ path: "CONTEXT.md", text: "after" }] },
  decisions: { decisions: [{ path: "docs/adr/1.md", text: "after" }] },
  manifests: { manifests: [{ path: "package.json", text: "after" }] },
};

test("whatever changes a prompt also changes the cache key", () => {
  for (const { meta, check } of RULES) {
    if (check.kind !== "llm") continue;
    const targets = check.targets(full);
    assert.ok(targets.length > 0, `${meta.id} has no target to test`);
    for (const [name, mutation] of Object.entries(mutations)) {
      const mutated = { ...full, ...mutation };
      for (const target of targets) {
        // Votes show each symbol of a group on its own.
        const asked = [target, ...(target.symbols ?? []).map((location) => ({ location }))];
        const [before, after] = [full, mutated].map((codebase) => ({
          prompt: asked.map((one) => check.prompt(one, { codebase, documents: [], rule: meta, options: {} })).join("\n"),
          key: inputDigest(check.inputs(target, codebase), codebase),
        }));
        if (before?.prompt !== after?.prompt) assert.notEqual(before?.key, after?.key, `${meta.id} ${target.location}: ${name}`);
      }
    }
  }
});

test("rules about layers and terms have nothing to check where none are documented", () => {
  const undocumented = { ...full, conventions: [], glossaries: [], decisions: [] };
  for (const id of ["layer/misplaced", "layer/mixed-roles", "naming/synonym", "naming/missing-term"]) {
    assert.deepEqual(RULES.find(({ meta }) => meta.id === id)?.check.targets(undocumented), [], id);
  }
});

test("rules about single symbols ask about each file once, naming every symbol", () => {
  const names = ["one", "two"].map((name) => ({ ...symbol, location: `src/a/one.ts#${name}`, name, kind: "function" as const, startLine: 1, endLine: 6 }));
  for (const id of ["layer/mixed-roles", "naming/misleading", "reinvention/internal", "reinvention/available", "reinvention/new-dependency"]) {
    const targets = RULES.find(({ meta }) => meta.id === id)?.check.targets({ ...full, symbols: names });
    assert.deepEqual(targets, [{ location: "src/a/one.ts", symbols: names.map(({ location }) => location) }], id);
  }
});

test("rules about layers leave out code beside the layered part, unless no default layers are found", () => {
  const at = (path: string) => ({ path, language: "typescript" as const, text, test: false });
  const paths = ["src/domain/a.ts", "src/infra/b.ts", "src/main.ts", "packages/other/c.ts"];
  const targetsOf = (id: string, files: string[]) =>
    RULES.find(({ meta }) => meta.id === id)
      ?.check.targets({
        ...full,
        files: files.map(at),
        symbols: files.map((file) => ({ ...symbol, file, location: `${file}#f`, name: "f", kind: "function" as const, startLine: 1, endLine: 6 })),
      })
      .map(({ location }) => location);
  for (const id of ["layer/misplaced", "layer/mixed-roles"]) {
    assert.deepEqual(targetsOf(id, paths), paths.slice(0, 3), id);
    assert.deepEqual(targetsOf(id, ["lib/a.ts", "web/b.ts"]), ["lib/a.ts", "web/b.ts"], id);
  }
});

test("questions about one file start the same, so that a model server need not read it again", () => {
  const ids = ["naming/vague", "naming/synonym", "naming/misleading", "layer/misplaced", "layer/mixed-roles", "depth/shallow", "reinvention/available"];
  const shared = `<document path="docs/adr/1.md">\nbefore\n</document>\n\n## 文件 src/a/one.ts`;
  const prompts = ids.map((id) => {
    const found = RULES.find(({ meta }) => meta.id === id);
    assert.ok(found?.check.kind === "llm", id);
    const target = found.check.targets(full).find(({ location }) => location === "src/a/one.ts");
    assert.ok(target, id);
    return found.check.prompt(target, { codebase: full, documents: [], rule: found.meta, options: {} });
  });
  const end = (prompts[0]?.indexOf("## 规则") ?? 0) - 2;
  const start = prompts[0]?.slice(0, end) ?? "";
  assert.ok(start.includes(shared));
  for (const [index, prompt] of prompts.entries()) assert.ok(prompt.startsWith(start), ids[index]);
});
