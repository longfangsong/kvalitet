import type { Votes } from "./finding.ts";

export const NOMINATIONS = 6;
export const VOTES = 5;
export const VOTES_NEEDED = 4;

export type Verdict = "accepted" | "rejected" | "undecided";

/** Decided as soon as no outstanding vote could change it; a vote that failed counts for neither side. */
export function verdictOn(votes: readonly boolean[]): Verdict {
  const { for: approvals, of: cast } = tally(votes);
  if (cast - approvals > VOTES - VOTES_NEEDED) return "rejected";
  return approvals >= VOTES_NEEDED ? "accepted" : "undecided";
}

export function tally(votes: readonly boolean[]): Votes {
  return { for: votes.filter(Boolean).length, of: votes.length };
}
