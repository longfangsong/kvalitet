import { codeOf, usesOf } from "../../../application/evidence.ts";
import { linesOf, type Codebase, type CodeSymbol } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { documentInputs, symbolInputs } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] =>
    codebase.symbols
      .filter((symbol) => symbol.kind === "interface" && !symbol.test && implementationsOf(codebase, symbol) === 1)
      .map(({ location }) => ({ location })),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [...symbolInputs(target), ...documentInputs(codebase)],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [
      codeOf(ctx.codebase, target.location),
      usesOf(ctx.codebase, target.location, { test: true }),
    ]),
};

/** A header may be spread over lines; the name is at most this far from its start or end. */
const HEADER_LINES = 5;

/** Declared implementations, test doubles included. */
function implementationsOf(codebase: Codebase, { location, name }: CodeSymbol): number {
  const found = new Set<string>();
  for (const { file, line, target } of codebase.references) {
    if (target !== location) continue;
    const source = codebase.files.find(({ path }) => path === file);
    if (source === undefined) continue;
    const first = Math.max(1, line - HEADER_LINES);
    const nearby = linesOf(source.text, first, line + HEADER_LINES);
    const header =
      source.language === "rust"
        ? new RegExp(`\\bimpl\\b[^{};]*\\b${name}\\b[^{};]*\\bfor\\b[^{;]*`, "g")
        : new RegExp(`\\bclass\\b[^{};]*\\bimplements\\b[^{};]*\\b${name}\\b[^{;]*`, "g");
    for (const { index, 0: text } of nearby.matchAll(header)) {
      const start = first + lineBreaksIn(nearby.slice(0, index));
      if (start <= line && line <= start + lineBreaksIn(text)) found.add(`${file}:${start}:${text.trim()}`);
    }
  }
  return found.size;
}

function lineBreaksIn(text: string): number {
  return text.split("\n").length - 1;
}

export default defineRule("depth", check, import.meta.url);
