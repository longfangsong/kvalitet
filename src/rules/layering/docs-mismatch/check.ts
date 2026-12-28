import { directoryTree, repositoryOverview } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { documentInputs, fileInputsFor, filesUnder, rootTarget } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => (codebase.files.length === 0 ? [] : [rootTarget()]),
  inputs: (_target: Target, codebase: Codebase): InputRef[] => [
    ...fileInputsFor(filesUnder(codebase, "./")),
    ...documentInputs(codebase),
    { kind: "package-imports" },
  ],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [
      `## 目录结构\n${directoryTree(ctx.codebase)}`,
      repositoryOverview(ctx.codebase),
    ]),
};

export default defineRule("layering", check, import.meta.url);
