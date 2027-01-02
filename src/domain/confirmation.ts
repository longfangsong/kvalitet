import type { Votes } from "./finding.ts";

export const DEFAULT_NOMINATIONS = 4;
export const DEFAULT_VOTES = 3;
export const DEFAULT_VOTES_NEEDED = 2;

/** How a Rule decides whether a Candidate becomes a Finding. */
export type ConfirmationSpec =
  | { kind: "single" }
  | NominateVote;

export type NominateVote = { kind: "nominate-vote"; nominations: number; votes: number; needed: number };

export const DEFAULT_NOMINATE_VOTE: NominateVote = {
  kind: "nominate-vote",
  nominations: DEFAULT_NOMINATIONS,
  votes: DEFAULT_VOTES,
  needed: DEFAULT_VOTES_NEEDED,
};

/** For Rules whose problems a single nomination hardly ever misses, as measured with planted defects. The second one is there to be safe. */
export const FEW_NOMINATIONS: NominateVote = { ...DEFAULT_NOMINATE_VOTE, nominations: 2 };

/**
 * For Rules where more votes did not pick better candidates: on a real repository, one vote
 * and two out of three let through as many problems that a check by hand upheld, in the same proportion.
 */
export const ONE_VOTE: NominateVote = { ...DEFAULT_NOMINATE_VOTE, votes: 1, needed: 1 };

export const FEW_NOMINATIONS_ONE_VOTE: NominateVote = { ...ONE_VOTE, nominations: 2 };

export type Verdict = "accepted" | "rejected" | "undecided";

/** Decided as soon as no outstanding vote could change it; a vote that failed counts for neither side. */
export function verdictOn(votes: readonly boolean[], total: number, needed: number): Verdict {
  const { for: approvals, of: cast } = tally(votes);
  if (cast - approvals > total - needed) return "rejected";
  return approvals >= needed ? "accepted" : "undecided";
}

export function tally(votes: readonly boolean[]): Votes {
  return { for: votes.filter(Boolean).length, of: votes.length };
}
