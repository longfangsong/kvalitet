import type { Codebase } from "../../../domain/codebase.ts";
import { ONE_VOTE } from "../../../domain/confirmation.ts";
import { defineRule } from "../../define.ts";
import { symbolsPrompt } from "../../prompts.ts";
import { byFile, documentInputs, groupedSymbolInputs, namedSymbols } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  confirmation: ONE_VOTE,
  targets: (codebase: Codebase): Target[] => byFile(namedSymbols(codebase, { exported: true, test: false })),
  inputs: (target: Target, codebase: Codebase): InputRef[] => [...groupedSymbolInputs(target), ...documentInputs(codebase)],
  prompt: symbolsPrompt,
};

export default defineRule("naming", check, import.meta.url);
