import { identityOf, type Finding } from "./finding.ts";
import type { Category, RuleId } from "./rule.ts";

/** The Owner's word on one finding: whether it is really worth changing. */
export type Label = {
  rule: RuleId;
  location: string;
  target?: string | undefined;
  fingerprint: string;
  commit: string;
  agreed: boolean;
  reason?: string | undefined;
};

export const ACCURACY_NEEDED = 0.8;
export const STABILITY_NEEDED = 0.8;

export type Accuracy = { agreed: number; labelled: number };

/** The share of findings the Owner agrees with, kept apart by category so that a weak one cannot hide. */
export function accuracyByCategory(
  labels: readonly Label[],
  categoryOf: (rule: RuleId) => Category | undefined,
): Map<Category, Accuracy> {
  const byCategory = new Map<Category, Label[]>();
  for (const label of labels) {
    const category = categoryOf(label.rule);
    if (category === undefined) continue;
    const group = byCategory.get(category) ?? [];
    group.push(label);
    byCategory.set(category, group);
  }
  return new Map(
    [...byCategory].map(([category, group]) => [
      category,
      { agreed: group.filter(({ agreed }) => agreed).length, labelled: group.length },
    ]),
  );
}

/** Of all findings that either of two runs over the same code made, the share both made. */
export function stabilityOf(first: readonly Finding[], second: readonly Finding[]): number {
  const a = new Set(first.map(identityOf));
  const b = new Set(second.map(identityOf));
  const either = new Set([...a, ...b]).size;
  if (either === 0) return 1;
  const both = [...a].filter((id) => b.has(id)).length;
  return both / either;
}

/** Whether a label still speaks about the finding: same identity, same code. */
export function isLabelled(labels: readonly Label[], finding: Finding): boolean {
  return labels.some((label) => identityOf(label) === identityOf(finding) && label.fingerprint === finding.fingerprint);
}
