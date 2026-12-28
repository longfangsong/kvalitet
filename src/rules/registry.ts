import publicContract from "./naming/public-contract/check.ts";
import type { RuleModule } from "./types.ts";

/** Every Rule the tool ships. New Rules are added here after creating their directory. */
export const RULES: readonly RuleModule[] = [publicContract];

export function ruleById(id: string): RuleModule | undefined {
  return RULES.find(({ meta }) => meta.id === id);
}
