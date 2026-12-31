import { documentsBlock, symbolEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { documentInputs, symbolInputs, worthReplacing } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => worthReplacing(codebase),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [
    ...symbolInputs(target),
    { kind: "manifests" },
    ...documentInputs(codebase),
  ],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [
      symbolEvidence(ctx.codebase, target.location),
      documentsBlock(ctx.codebase.manifests),
    ]),
};

export default defineRule("reinvention", check, import.meta.url);
