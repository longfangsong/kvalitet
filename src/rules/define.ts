import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { digest } from "../domain/fingerprint.ts";
import { parseRuleFile } from "../domain/rule-file.ts";
import type { Category } from "../domain/rule.ts";
import type { Check, RuleModule } from "./types.ts";

/** Builds a RuleModule from the `rule.md` next to the Check implementation. */
export function defineRule(category: Category, check: Check, moduleUrl: string): RuleModule {
  const moduleFile = fileURLToPath(moduleUrl);
  const ruleFile = path.join(path.dirname(moduleFile), "rule.md");
  const ruleText = readFileSync(ruleFile, "utf8");
  const meta = parseRuleFile(ruleText, category);
  const checkText = readFileSync(moduleFile, "utf8");
  return { meta, check, fingerprint: digest(`${ruleText}\n${checkText}`) };
}
