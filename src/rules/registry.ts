import type { RuleId } from "../domain/rule.ts";
import type { RuleModule } from "./types.ts";

/** Every Rule the tool ships. New Rules are added here after creating their directory. */
export const RULES: readonly RuleModule[] = [];

export function ruleById(id: RuleId): RuleModule | undefined {
  return RULES.find(({ meta }) => meta.id === id);
}
