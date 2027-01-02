import type { Location } from "./codebase.ts";
import type { RuleId } from "./rule.ts";

/** A suspected problem that has not been confirmed yet. */
export type Candidate = {
  rule: RuleId;
  location: Location;
  /** What tells apart two problems of one rule at one location. */
  target?: string | undefined;
  lines: number[];
  problem: string;
  cost: string;
  fix: string;
  /** The package a Rule recommends adding. */
  package?: { registry: "crates.io" | "npm"; name: string } | undefined;
};

export type Votes = { for: number; of: number };

/** How a Finding came to be accepted. */
export type ConfirmationInfo =
  | { kind: "program" }
  | { kind: "single" }
  | { kind: "nominate-vote"; votes: Votes };

export type Finding = Candidate & {
  confirmation: ConfirmationInfo;
  /** Of the code at the location, for telling later whether it has changed. */
  fingerprint: string;
};

/** Two findings with the same identity are the same finding, however they are worded. */
export function identityOf({ rule, location, target }: Pick<Candidate, "rule" | "location" | "target">): string {
  return `${rule} ${location}${target === undefined ? "" : ` -> ${target}`}`;
}

/** One candidate per identity, keeping the first wording and every line. Nominations may differ in the case of a concept's name. */
export function mergeCandidates<T extends Candidate>(candidates: readonly T[]): T[] {
  const merged = new Map<string, T>();
  for (const candidate of candidates) {
    const identity = identityOf({ ...candidate, target: candidate.target?.toLowerCase() });
    const same = merged.get(identity);
    const lines = [...new Set([...(same?.lines ?? []), ...candidate.lines])].sort((a, b) => a - b);
    merged.set(identity, { ...(same ?? candidate), lines });
  }
  return [...merged.values()];
}

/** One finding per identity, keeping the first wording and every line. */
export function mergeFindings<T extends Finding>(findings: readonly T[]): T[] {
  const merged = new Map<string, T>();
  for (const finding of findings) {
    const same = merged.get(identityOf(finding));
    const lines = [...new Set([...(same?.lines ?? []), ...finding.lines])].sort((a, b) => a - b);
    merged.set(identityOf(finding), { ...(same ?? finding), lines });
  }
  return [...merged.values()];
}

/** Writes a pair the same way round whichever side it was seen from, so that both sightings are one finding. */
export function asOrderedPair(finding: Finding, fingerprint: (location: Location) => string | undefined): Finding {
  const { location, target } = finding;
  if (target === undefined || location <= target) return finding;
  const other = fingerprint(target);
  if (other === undefined) return finding;
  // The lines are of the place it was seen from.
  return { ...finding, location: target, target: location, lines: [], fingerprint: other };
}
