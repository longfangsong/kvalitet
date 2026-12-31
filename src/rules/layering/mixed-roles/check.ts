import { codeOf, usesOf } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { documentInputs, isDocumented, namedSymbols, symbolInputs } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const ROLES = new Set(["function", "method"]);

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] =>
    isDocumented(codebase) ? namedSymbols(codebase, { test: false, kinds: ROLES }) : [],
  inputs: (target: Target, codebase: Codebase): InputRef[] => [...symbolInputs(target), ...documentInputs(codebase)],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [codeOf(ctx.codebase, target.location), usesOf(ctx.codebase, target.location)]),
};

export default defineRule("layering", check, import.meta.url);
