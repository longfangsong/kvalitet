import { directoryEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { directories, documentInputs, fileInputsFor, filesUnder, referenceInputsFor } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => directories(codebase, 2),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [
    ...fileInputsFor(filesUnder(codebase, target.location)),
    ...referenceInputsFor(codebase, [target.location]),
    ...documentInputs(codebase),
  ],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [directoryEvidence(ctx.codebase, target.location)]),
};

export default defineRule("layering", check, import.meta.url);
