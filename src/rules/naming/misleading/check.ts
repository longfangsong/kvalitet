import { codeOf, usesOf } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { documentInputs, namedSymbols, symbolInputs } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => namedSymbols(codebase, { exported: true, test: false }),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [...symbolInputs(target), ...documentInputs(codebase)],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [codeOf(ctx.codebase, target.location), usesOf(ctx.codebase, target.location)]),
};

export default defineRule("naming", check, import.meta.url);
