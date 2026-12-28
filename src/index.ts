/** kvalitet as a library. The host says where things are and keeps what comes back. */

export { readChange } from "./application/change.ts";
export { lint, lintCodebase, type LintInput, type Progress } from "./application/lint.ts";
export { renderReport } from "./application/render-report.ts";
export type { Change, ChangedLines } from "./domain/change.ts";
export type { Codebase, CodeSymbol, Document, Location, Reference, SourceFile, SymbolKind } from "./domain/codebase.ts";
export { fileOf, isDirectory, linesOf, parentOf } from "./domain/codebase.ts";
export type { ConfirmationSpec } from "./domain/confirmation.ts";
export { DEFAULT_NOMINATE_VOTE, tally, verdictOn } from "./domain/confirmation.ts";
export { ACCURACY_NEEDED, STABILITY_NEEDED, accuracyByCategory, isLabelled, stabilityOf, type Accuracy, type Label } from "./domain/evaluation.ts";
export { isExempt, type Exemption } from "./domain/exemption.ts";
export type { Candidate, ConfirmationInfo, Finding, Votes } from "./domain/finding.ts";
export { identityOf, mergeCandidates } from "./domain/finding.ts";
export { digest, fingerprintOf } from "./domain/fingerprint.ts";
export type { Gap, Gone, Report, Reported, RootCause } from "./domain/report.ts";
export { compareWithPrevious, isUnfinished, openFindings } from "./domain/report.ts";
export type { Category, RuleId, RuleMeta, Severity } from "./domain/rule.ts";
export { parseRuleFile } from "./domain/rule-file.ts";
export { withinScope } from "./domain/scope.ts";
export { readConfig, type Config, type RuleConfig } from "./infra/files/config.ts";
export { readExemptions, readLabels, readReport, writeExemptions, writeLabels, writeReport } from "./infra/files/formats.ts";
export { RULES, ruleById } from "./rules/registry.ts";
export type { Check, CheckCandidate, CheckContext, InputRef, LlmCheck, ProgramCheck, RuleModule, Target } from "./rules/types.ts";
