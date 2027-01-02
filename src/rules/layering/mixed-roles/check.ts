import type { Codebase } from "../../../domain/codebase.ts";
import { FEW_NOMINATIONS } from "../../../domain/confirmation.ts";
import { defineRule } from "../../define.ts";
import { symbolsPrompt } from "../../prompts.ts";
import { byFile, documentInputs, groupedSymbolInputs, isDocumented, namedSymbols } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";
import { withinLayers } from "../layers.ts";

const ROLES = new Set(["function", "method"]);

const check: LlmCheck = {
  kind: "llm",
  confirmation: FEW_NOMINATIONS,
  targets: (codebase: Codebase): Target[] =>
    isDocumented(codebase) ? byFile(withinLayers(namedSymbols(codebase, { test: false, kinds: ROLES }), codebase)) : [],
  inputs: (target: Target, codebase: Codebase): InputRef[] => [...groupedSymbolInputs(target), ...documentInputs(codebase)],
  prompt: symbolsPrompt,
};

export default defineRule("layering", check, import.meta.url);
