import { directoryTree, fileEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { ONE_VOTE } from "../../../domain/confirmation.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { allFiles, directoryNames, documentInputs, fileInputsFor } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  confirmation: ONE_VOTE,
  targets: (codebase: Codebase): Target[] =>
    codebase.glossaries.length === 0 ? [] : [...allFiles(codebase, { test: true }), ...directoryNames(codebase)],
  inputs: (target: Target, codebase: Codebase): InputRef[] => [
    ...(target.location === "./" ? [{ kind: "tree" } as const] : fileInputsFor([target.location])),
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
