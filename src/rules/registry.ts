import conceptsTooMany from "./concepts/too-many/check.ts";
import depthShallow from "./depth/shallow/check.ts";
import depthSpeculativeInterface from "./depth/speculative-interface/check.ts";
import layeringForbiddenDependency from "./layering/forbidden-dependency/check.ts";
import layeringMisplaced from "./layering/misplaced/check.ts";
import layeringMixedKinds from "./layering/mixed-kinds/check.ts";
import layeringMixedRoles from "./layering/mixed-roles/check.ts";
import namingMisleading from "./naming/misleading/check.ts";
import namingMissingTerm from "./naming/missing-term/check.ts";
import namingRepeatedPath from "./naming/repeated-path/check.ts";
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
  layeringForbiddenDependency,
  namingMisleading,
  namingVague,
  namingRepeatedPath,
  namingSynonym,
  namingMissingTerm,
  reinventionInternal,
  reinventionAvailable,
  reinventionNewDependency,
  depthShallow,
  depthSpeculativeInterface,
  conceptsTooMany,
];

export function ruleById(id: string): RuleModule | undefined {
  return RULES.find(({ meta }) => meta.id === id);
}
