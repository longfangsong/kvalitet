import type { Location } from "./codebase.ts";
import type { RuleId } from "./rule.ts";

/** A decision that one Finding need not be fixed, with its reason, kept in the evaluated repository. */
export type Exemption = {
  rule: RuleId;
  location: Location;
  target?: string | undefined;
  reason: string;
  /** Of the code at the location when the exemption was written. */
  fingerprint: string;
};
