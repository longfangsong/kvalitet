import assert from "node:assert/strict";
import test from "node:test";
import type { CodeSymbol, SymbolKind } from "../../../domain/codebase.ts";
import rule from "./check.ts";

async function repeated(file: string, names: [name: string, kind?: SymbolKind, exported?: boolean][]): Promise<string[]> {
  assert.equal(rule.check.kind, "program");
  if (rule.check.kind !== "program") return [];
  const symbols = names.map(([name, kind = "type", exported = true]): CodeSymbol => ({
    location: `${file}#${name}`, name, kind, file, startLine: 1, endLine: 1, signature: "", exported, test: false,
  }));
  const codebase = {
    files: [], symbols, references: [],
    packageImports: [], clones: [], conventions: [], glossaries: [], decisions: [], manifests: [],
  };
  const found = await rule.check.program({ location: file }, { codebase, documents: [], rule: rule.meta, options: {} });
  return found.map(({ location }) => location.split("#")[1] ?? "");
}

test("finds exported types that begin with the name of their module", async () => {
  assert.deepEqual(
    await repeated("src/keeper.ts", [
      ["KeeperConfig"], ["KeepersList", "interface"], ["Keeper"], ["Keepership"], ["ConfigKeeper"],
      ["KeeperState", "type", false], ["keeperOf", "function"],
    ]),
    ["KeeperConfig", "KeepersList"],
  );
});

test("compares whole words across case conventions", async () => {
  assert.deepEqual(await repeated("src/rule_file.rs", [["RuleFileError"], ["RuleError"]]), ["RuleFileError"]);
  assert.deepEqual(await repeated("src/http.ts", [["HTTPClient"]]), ["HTTPClient"]);
});

test("an entry file speaks for its directory, and the source root for nothing", async () => {
  assert.deepEqual(await repeated("src/keeper/mod.rs", [["KeeperConfig"], ["ModConfig"]]), ["KeeperConfig"]);
  assert.deepEqual(await repeated("src/index.ts", [["SrcConfig"], ["IndexConfig"]]), []);
});
