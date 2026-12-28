import { codeOf, documentsBlock, usesOf } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const NAMED = new Set(["function", "method", "type", "class", "interface"]);

function targets(codebase: Codebase): Target[] {
  return codebase.symbols
    .filter((symbol) => symbol.exported && !symbol.test && NAMED.has(symbol.kind))
    .map((symbol) => ({ location: symbol.location }));
}

function inputs(target: Target, codebase: Codebase): InputRef[] {
  const symbol = codebase.symbols.find((candidate) => candidate.location === target.location);
  return [
    ...(symbol === undefined ? [] : [{ kind: "file" as const, path: symbol.file }]),
    { kind: "symbol", location: target.location },
    { kind: "references", location: target.location },
    { kind: "glossaries" },
    { kind: "manifests" },
  ];
}

const check: LlmCheck = {
  kind: "llm",
  targets,
  inputs,
  prompt: (target, ctx) =>
    [
      `## 规则\n\`${ctx.rule.id}\`：${ctx.rule.meaning}`,
      documentsBlock(ctx.documents),
      codeOf(ctx.codebase, target.location),
      usesOf(ctx.codebase, target.location),
    ].join("\n\n"),
};

export default defineRule("naming", check, import.meta.url);
