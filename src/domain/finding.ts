import type { Location } from "./codebase.ts";
import { ruleOf, type RuleId } from "./rule.ts";

/** A suspected problem that was nominated but not voted on yet. */
export type Candidate = {
  rule: RuleId;
  location: Location;
  /** What tells apart two problems of one rule at one location, such as the layer that is wrongly used. */
  target?: string | undefined;
  lines: number[];
  problem: string;
  cost: string;
  fix: string;
  /** The package a `reinvention/new-dependency` recommends. */
  package?: { registry: "crates.io" | "npm"; name: string } | undefined;
};

export type Votes = { for: number; of: number };

export type Finding = Candidate & {
  /** Absent when a program judged it. */
  votes?: Votes | undefined;
  /** Of the code at the location, for telling later whether it has changed. */
  fingerprint: string;
};

/** Two findings with the same identity are the same finding, however they are worded. */
export function identityOf({ rule, location, target }: Pick<Candidate, "rule" | "location" | "target">): string {
  return `${rule} ${location}${target === undefined ? "" : ` -> ${target}`}`;
}

/** One candidate per identity, keeping the first wording and every line. */
export function mergeCandidates<T extends Candidate>(candidates: readonly T[]): T[] {
  const merged = new Map<string, T>();
  for (const candidate of candidates) {
    const same = merged.get(identityOf(candidate));
    const lines = [...new Set([...(same?.lines ?? []), ...candidate.lines])].sort((a, b) => a - b);
    merged.set(identityOf(candidate), { ...(same ?? candidate), lines });
  }
  return [...merged.values()];
}

/** Must-fix first, then by rule and place, so that a report reads the same every time. */
export function bySeverity(a: Candidate, b: Candidate): number {
  const rank = (candidate: Candidate): number => (ruleOf(candidate.rule).severity === "must-fix" ? 0 : 1);
  return rank(a) - rank(b) || compare(identityOf(a), identityOf(b));
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
