import { fileEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { allFiles, documentInputs, fileInputsFor } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => allFiles(codebase, { test: true }),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [
    ...fileInputsFor([target.location]),
    ...documentInputs(codebase),
  ],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [fileEvidence(ctx.codebase, target.location, { uses: true })]),
};

export default defineRule("naming", check, import.meta.url);
