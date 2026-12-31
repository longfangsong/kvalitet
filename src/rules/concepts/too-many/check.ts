import { directoryEvidence, fileEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { isDirectory } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { conceptTargets, documentInputs, fileInputsFor, filesUnder } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => conceptTargets(codebase),
  inputs: (target: Target, codebase: Codebase): InputRef[] =>
    isDirectory(target.location)
      ? [
          ...fileInputsFor(filesUnder(codebase, target.location)),
          { kind: "signatures", within: target.location },
          { kind: "references", location: target.location },
          ...documentInputs(codebase),
        ]
      : [...fileInputsFor([target.location]), ...documentInputs(codebase)],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [
      isDirectory(target.location)
        ? directoryEvidence(ctx.codebase, target.location)
        : fileEvidence(ctx.codebase, target.location),
    ]),
};

export default defineRule("concepts", check, import.meta.url);
