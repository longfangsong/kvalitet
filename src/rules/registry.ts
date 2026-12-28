import conceptsTooMany from "./concepts/too-many/check.ts";
import depthPassThrough from "./depth/pass-through/check.ts";
import depthShallow from "./depth/shallow/check.ts";
import depthSpeculativeInterface from "./depth/speculative-interface/check.ts";
import layeringCallerBesideCallee from "./layering/caller-beside-callee/check.ts";
import layeringDocsMismatch from "./layering/docs-mismatch/check.ts";
import layeringMisplaced from "./layering/misplaced/check.ts";
import layeringMixedKinds from "./layering/mixed-kinds/check.ts";
import layeringMixedRoles from "./layering/mixed-roles/check.ts";
import namingAvoidedTerm from "./naming/avoided-term/check.ts";
import namingMisleading from "./naming/misleading/check.ts";
import namingMissingTerm from "./naming/missing-term/check.ts";
import namingPublicContract from "./naming/public-contract/check.ts";
import namingSynonym from "./naming/synonym/check.ts";
import namingVague from "./naming/vague/check.ts";
import reinventionAvailable from "./reinvention/available/check.ts";
import reinventionInternal from "./reinvention/internal/check.ts";
import reinventionNewDependency from "./reinvention/new-dependency/check.ts";
import type { RuleModule } from "./types.ts";

/** Every Rule the tool ships. New Rules are added here after creating their directory. */
export const RULES: readonly RuleModule[] = [
  layeringMisplaced,
  layeringMixedRoles,
  layeringMixedKinds,
  layeringCallerBesideCallee,
  layeringDocsMismatch,
  namingPublicContract,
  namingMisleading,
  namingVague,
  namingAvoidedTerm,
  namingSynonym,
  namingMissingTerm,
  reinventionInternal,
  reinventionAvailable,
  reinventionNewDependency,
  depthShallow,
  depthPassThrough,
  depthSpeculativeInterface,
  conceptsTooMany,
];

export function ruleById(id: string): RuleModule | undefined {
  return RULES.find(({ meta }) => meta.id === id);
}
