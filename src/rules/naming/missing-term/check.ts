import { repositoryOverview } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { ONE_VOTE } from "../../../domain/confirmation.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { documentInputs, rootTarget } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  confirmation: ONE_VOTE,
  subject: "concept",
  targets: (codebase: Codebase): Target[] =>
    codebase.glossaries.length === 0 || codebase.files.length === 0 ? [] : [rootTarget()],
  inputs: (_target: Target, codebase: Codebase): InputRef[] => [
    { kind: "tree" },
    { kind: "signatures" },
    ...documentInputs(codebase),
  ],
  prompt: (target, ctx) => withChange(ctx, target.location, [repositoryOverview(ctx.codebase)]),
};

export default defineRule("naming", check, import.meta.url);
