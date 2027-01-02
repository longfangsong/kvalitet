import { directoryEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { ONE_VOTE } from "../../../domain/confirmation.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { directories, documentInputs, fileInputsFor, filesUnder } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  confirmation: ONE_VOTE,
  targets: (codebase: Codebase): Target[] => directories(codebase, 2),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [
    ...fileInputsFor(filesUnder(codebase, target.location)),
    { kind: "signatures", within: target.location },
    { kind: "references", location: target.location },
    ...documentInputs(codebase),
  ],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [directoryEvidence(ctx.codebase, target.location)]),
};

export default defineRule("layering", check, import.meta.url);
