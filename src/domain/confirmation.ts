/** How a Rule decides whether a Candidate becomes a Finding. */

export type ConfirmationSpec =
  | { kind: "single" }
  | { kind: "nominate-vote"; nominations: number; votes: number; needed: number };

export const DEFAULT_NOMINATIONS = 6;
export const DEFAULT_VOTES = 5;
export const DEFAULT_VOTES_NEEDED = 4;

export const DEFAULT_NOMINATE_VOTE: ConfirmationSpec = {
  kind: "nominate-vote",
  nominations: DEFAULT_NOMINATIONS,
  votes: DEFAULT_VOTES,
  needed: DEFAULT_VOTES_NEEDED,
};
