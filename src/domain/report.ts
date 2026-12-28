import type { Location } from "./codebase.ts";
import { identityOf, type Finding } from "./finding.ts";
import type { RuleId } from "./rule.ts";

/** A part of the codebase or a Rule that was not checked, and why. It does not mean there is no problem there. */
export type Gap = {
  rule?: RuleId | undefined;
  scope: Location;
  reason: string;
  mayRetry?: boolean | undefined;
};

export type Reported = Finding & { status: "new" | "still" };

export type GoneBecause = "code-changed" | "judgement-changed";

export type Gone = { finding: Finding; because: GoneBecause };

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
  /** Reported last time and not evaluated this time, so still unknown. */
  unchecked: Finding[];
  rootCauses: RootCause[];
  exempted: number;
  gaps: Gap[];
  notices: string[];
};

/** Whether running again, with what is already done kept, could tell more. */
export function isUnfinished(report: Report): boolean {
  return report.gaps.some(({ mayRetry }) => mayRetry === true);
}

/** What the last report still held true or unknown: the findings the next one is compared with. */
export function openFindings(report: Report): Finding[] {
  return [...report.findings.map(({ status: _status, ...finding }) => finding), ...report.unchecked];
}

/** Compares with last time. `fingerprint` tells what is at a location now; `wasChecked` whether we looked. */
export function compareWithPrevious(
  current: readonly Finding[],
  previous: readonly Finding[],
  look: { fingerprint: (location: string) => string | undefined; wasChecked: (finding: Finding) => boolean },
): Pick<Report, "findings" | "gone" | "unchecked"> {
  const before = new Set(previous.map(identityOf));
  const now = new Set(current.map(identityOf));
  const missing = previous.filter((finding) => !now.has(identityOf(finding)));
  const codeIsSame = (finding: Finding): boolean => look.fingerprint(finding.location) === finding.fingerprint;
  const isUnknown = (finding: Finding): boolean =>
    look.fingerprint(finding.location) !== undefined && !look.wasChecked(finding);

  return {
    findings: current.map((finding) => ({ ...finding, status: before.has(identityOf(finding)) ? "still" : "new" })),
    gone: missing
      .filter((finding) => !isUnknown(finding))
      .map((finding) => ({ finding, because: codeIsSame(finding) ? "judgement-changed" : "code-changed" })),
    unchecked: missing.filter(isUnknown),
  };
}
