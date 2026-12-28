import type { Location } from "./codebase.ts";
import type { Finding } from "./finding.ts";
import type { RuleId } from "./rule.ts";

/** A part of the codebase or a Rule that was not checked, and why. It does not mean there is no problem there. */
export type Gap = {
  rule?: RuleId | undefined;
  scope: Location;
  reason: string;
  mayRetry?: boolean | undefined;
};

export type Reported = Finding & { status: "new" | "still" };

export type Gone = { finding: Finding; because: "code-changed" | "judgement-changed" };

/** Findings that share one cause, grouped for reading only. */
export type RootCause = { summary: string; findings: string[] };

export type Report = {
  version: 1;
  kind: "full" | "change";
  commit: string;
  base?: string | undefined;
  model: string;
  finishedAt: string;
  findings: Reported[];
  gone: Gone[];
  rootCauses: RootCause[];
  exempted: number;
  gaps: Gap[];
  notices: string[];
};
