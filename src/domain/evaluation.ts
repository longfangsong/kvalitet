import { identityOf, type Finding } from "./finding.ts";
import { categoryOf, ruleOf, type Category, type RuleId } from "./rule.ts";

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
export function accuracyByCategory(labels: readonly Label[]): Map<Category, Accuracy> {
  const byCategory = Map.groupBy(labels, (label) => categoryOf(ruleOf(label.rule).topic));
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
  const either = a.union(b).size;
  return either === 0 ? 1 : a.intersection(b).size / either;
}

/** Whether a label still speaks about the finding: same identity, same code. */
export function isLabelled(labels: readonly Label[], finding: Finding): boolean {
  return labels.some((label) => identityOf(label) === identityOf(finding) && label.fingerprint === finding.fingerprint);
}
