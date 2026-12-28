import { directoryTree, fileEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { directoriesOf } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { allFiles, documentInputs, fileInputsFor, filesUnder, rootTarget } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => [
    ...allFiles(codebase, { test: true }),
    ...([...directoriesOf(codebase.files)].some(([directory]) => directory !== "./") ? [rootTarget()] : []),
  ],
  inputs: (target: Target, codebase: Codebase): InputRef[] => [
    ...fileInputsFor(target.location === "./" ? filesUnder(codebase, "./") : [target.location]),
    ...documentInputs(codebase),
  ],
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [
      target.location === "./"
        ? `## 目录名\n只评估目录的名字，不要提文件或符号的名字。\n${directoryTree(ctx.codebase)}`
        : fileEvidence(ctx.codebase, target.location, { avoidedTerms: true }),
    ]),
};

export default defineRule("naming", check, import.meta.url);
