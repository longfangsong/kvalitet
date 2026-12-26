import assert from "node:assert/strict";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { commitAll, copySample, discard } from "../../evals/sample.ts";
import { differenceFrom, forkPoint } from "./git.ts";
import { parseSymbolName } from "./scip/symbol-name.ts";
import { importStatements } from "./typescript-imports.ts";

test("a SCIP symbol is taken apart, quoted names and trait methods included", () => {
  const names = (symbol: string) => parseSymbolName(symbol)?.descriptors.map(({ name, kind }) => `${kind} ${name}`);
  assert.deepEqual(names("scip-typescript npm shop HEAD src/`work.ts`/Work#`<get>state`()."), [
    "namespace src",
    "namespace work.ts",
    "type Work",
    "method <get>state",
  ]);
  assert.deepEqual(names("rust-analyzer cargo shop 0.1.0 dns/impl#[`Body<B>`][`From<&str>`]from()."), [
    "namespace dns",
    "type impl",
    "type-parameter Body<B>",
    "type-parameter From<&str>",
    "method from",
  ]);
  assert.equal(parseSymbolName("local 12"), undefined);
});

test("an import is type-only as a whole or name by name", () => {
  const [whole, mixed, all, exported, dynamic] = importStatements(
    "a.ts",
    [
      'import type { A } from "./a.ts";',
      'import {\n  type B,\n  c,\n} from "./b.ts";',
      'import { type D, type E as F } from "./d.ts";',
      'export type { G } from "./g.ts";',
      'await import("./h.ts");',
    ].join("\n"),
  );
  assert.equal(whole?.typeOnly, true);
  assert.deepEqual([mixed?.typeOnly, mixed?.startLine, mixed?.endLine, [...(mixed?.typeNames ?? [])]], [false, 2, 5, ["B"]]);
  assert.deepEqual([all?.typeOnly, [...(all?.typeNames ?? [])]], [true, ["D", "E"]]);
  assert.equal(exported?.typeOnly, true);
  assert.deepEqual([dynamic?.typeOnly, dynamic?.specifier], [false, "./h.ts"]);
});

test("a change is read from commits, uncommitted edits, moves and new files alike", async () => {
  const root = copySample("shop-typescript");
  try {
    const file = (name: string): string => path.join(root, "src/infra", name);
    writeFileSync(file("clock.ts"), "export function now(): Date {\n  return new Date(0);\n}\n");
    commitAll(root, "second");
    const base = await forkPoint(root, "HEAD~1");
    mkdirSync(file("text"));
    renameSync(file("compare.ts"), file("text/compare.ts"));
    rmSync(file("card-token.ts"));
    writeFileSync(file("nytt å.ts"), "export const a = 1;\n");

    const { lines, added, removed, formerPaths } = await differenceFrom(root, base);
    assert.deepEqual([...(lines.get("src/infra/clock.ts") ?? [])], [2]);
    assert.ok(added.includes("src/infra/nytt å.ts"));
    assert.ok(lines.get("src/infra/nytt å.ts")?.has(1));
    assert.ok(removed.includes("src/infra/card-token.ts"));
    assert.equal(formerPaths.get("src/infra/clock.ts"), "src/infra/clock.ts");
    // A move that is not staged is a new file and a missing one to git.
    assert.ok(added.includes("src/infra/text/compare.ts"));
  } finally {
    discard(root);
  }
});
