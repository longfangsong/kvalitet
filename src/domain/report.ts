import { bySeverity, identityOf, type Finding } from "./finding.ts";
import type { Topic } from "./rule.ts";

/** Something that was not evaluated. Never to be mistaken for "nothing found". */
export type Gap = {
  topic?: Topic | undefined;
  scope: string;
  reason: string;
  /** Whether running again may close it, because a service failed rather than something being missing. */
  mayRetry?: boolean | undefined;
};

export type Reported = Finding & { status: "new" | "persisting" };

export type GoneBecause =
  | "code-changed"
  /** Nobody touched the code; only the judgement on it is different now. */
  | "judgement-changed";

/** Findings that share a cause and are best fixed together. */
export type RootCause = { summary: string; findings: string[] };

export type Report = {
  version: 1;
  kind: "inventory" | "change-review";
  commit: string;
  base?: string | undefined;
  model: string;
  finishedAt: string;
  findings: Reported[];
  gone: { finding: Finding; because: GoneBecause }[];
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
    findings: [...current]
      .sort(bySeverity)
      .map((finding) => ({ ...finding, status: before.has(identityOf(finding)) ? "persisting" : "new" })),
    gone: missing
      .filter((finding) => !isUnknown(finding))
      .map((finding) => ({ finding, because: codeIsSame(finding) ? "judgement-changed" : "code-changed" })),
    unchecked: missing.filter(isUnknown),
  };
}
