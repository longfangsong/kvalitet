import { identityOf, type Candidate } from "./finding.ts";
import type { RuleId } from "./rule.ts";

/** The decision that a finding need not be fixed. It holds until the code changes in substance. */
export type Exemption = {
  rule: RuleId;
  location: string;
  target?: string | undefined;
  reason: string;
  fingerprint: string;
};

export function isExempt(
  exemptions: readonly Exemption[],
  candidate: Pick<Candidate, "rule" | "location" | "target">,
  fingerprint: string,
): boolean {
  return exemptions.some(
    (exemption) => identityOf(exemption) === identityOf(candidate) && exemption.fingerprint === fingerprint,
  );
}
