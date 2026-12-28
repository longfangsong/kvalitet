import { documentsBlock, symbolEvidence } from "../../../application/evidence.ts";
import type { Codebase } from "../../../domain/codebase.ts";
import { defineRule } from "../../define.ts";
import { withChange } from "../../prompts.ts";
import { documentInputs, fileInputsFor, worthReplacing } from "../../targets.ts";
import type { InputRef, LlmCheck, Target } from "../../types.ts";

const check: LlmCheck = {
  kind: "llm",
  targets: (codebase: Codebase): Target[] => worthReplacing(codebase),
  inputs: (target: Target, codebase: Codebase): InputRef[] => {
    const symbol = codebase.symbols.find((candidate) => candidate.location === target.location);
    return [
      ...(symbol === undefined ? [] : fileInputsFor([symbol.file])),
      { kind: "symbol", location: target.location },
      { kind: "references", location: target.location },
      { kind: "clones" },
      { kind: "signatures" },
      { kind: "manifests" },
      ...documentInputs(codebase, { glossary: false }),
    ];
  },
  prompt: (target, ctx) =>
    withChange(ctx, target.location, [
      symbolEvidence(ctx.codebase, target.location, { clones: true, signatures: true }),
      documentsBlock(ctx.codebase.manifests),
    ]),
};

export default defineRule("reinvention", check, import.meta.url);
