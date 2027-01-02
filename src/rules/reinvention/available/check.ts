import type { Codebase } from "../../../domain/codebase.ts";
import { FEW_NOMINATIONS_ONE_VOTE } from "../../../domain/confirmation.ts";
import { defineRule } from "../../define.ts";
import { replaceablePrompt } from "../../prompts.ts";
import { byFile, documentInputs, groupedSymbolInputs, worthReplacing } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  confirmation: FEW_NOMINATIONS_ONE_VOTE,
  targets: (codebase: Codebase): Target[] => byFile(worthReplacing(codebase)),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [
    ...groupedSymbolInputs(target),
    { kind: "manifests" },
    ...documentInputs(codebase),
  ],
  prompt: (target, ctx) => replaceablePrompt(target, ctx),
};

export default defineRule("reinvention", check, import.meta.url);
