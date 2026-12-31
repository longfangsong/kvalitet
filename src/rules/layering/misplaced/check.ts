import { directoryTree, fileEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { allFiles, documentInputs, fileInputsFor, isDocumented } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => (isDocumented(codebase) ? allFiles(codebase) : []),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [
    ...fileInputsFor([target.location]),
    { kind: "references", location: target.location },
    { kind: "tree" },
    ...documentInputs(codebase),
  ],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [
      `## 目录结构\n${directoryTree(ctx.codebase)}`,
      fileEvidence(ctx.codebase, target.location, { uses: true }),
    ]),
};

export default defineRule("layering", check, import.meta.url);
